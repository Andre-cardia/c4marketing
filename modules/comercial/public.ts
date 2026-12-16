import type { CRMActivity, CRMFollowup, CRMLead, CRMStageHistory, CRMProposalOption, CRMStage, CRMUser } from '../../lib/crm';
import { crmDirectory } from '../identidade/public';
import { supabase } from '../../lib/supabase';
import { readActiveLead } from './jornada';

export { createProposal, findProposal, linkProposal, readActiveLead } from './jornada';

export const crmLeadPath = (leadId: string) => '/crm?' + new URLSearchParams({ lead_id: leadId });

export async function crmLeadChoices() {
    const { data, error } = await supabase.from('crm_leads')
        .select('id,name,company_name').is('archived_at', null).order('name');
    if (error || !data) throw new Error('Oportunidades indisponíveis.');
    return data;
}

// A lista do quadro é paginada pelo servidor. Confirmar a seleção por ID mesmo fora da primeira página.
export async function readLeadDetails(id: string, proposals: CRMProposalOption[] = []) {
    const data = await readActiveLead(id);
    if (!data) return null;
    const missing = data.proposal_id && !proposals.some(row => row.id === data.proposal_id);
    const [activities, followups, history, linked] = await Promise.all([
        supabase.from('crm_lead_activities').select('*').eq('lead_id', id).order('created_at', { ascending: false }),
        supabase.from('crm_followups').select('*').eq('lead_id', id).order('due_at', { ascending: true }),
        supabase.from('crm_lead_stage_history').select('*').eq('lead_id', id).order('moved_at', { ascending: false }),
        missing ? supabase.from('proposals').select('id,slug,company_name').eq('id', data.proposal_id).maybeSingle() : null,
    ]);
    for (const result of [activities, followups, history]) {
        if (result.error || !result.data || result.data.some(row => row.lead_id !== id)) {
            throw new Error('Não foi possível confirmar os detalhes da oportunidade.');
        }
    }
    return {
        lead: data as CRMLead,
        linkedProposal: linked && !linked.error && linked.data?.id === data.proposal_id && linked.data.slug
            ? linked.data as CRMProposalOption : null,
        activities: activities.data as CRMActivity[],
        followups: followups.data as CRMFollowup[],
        history: history.data as CRMStageHistory[],
    };
}

export async function readCRMBoard() {
    const [stages, leads, users, proposals] = await Promise.all([
        supabase.from('crm_pipeline_stages').select('*').order('position'),
        supabase.from('crm_leads').select('*').is('archived_at', null).order('opened_at', { ascending: false }),
        crmDirectory(),
        supabase.from('proposals').select('id, slug, company_name').order('created_at', { ascending: false }).limit(200),
    ]);
    for (const result of [stages, leads, users, proposals]) {
        if (result.error || !result.data) throw new Error('Quadro indisponível.');
    }
    return {
        stages: stages.data as CRMStage[],
        leads: leads.data as CRMLead[],
        users: users.data as CRMUser[],
        proposals: proposals.data as CRMProposalOption[],
    };
}

export async function persistLead(original: CRMLead | null, payload: Partial<CRMLead>) {
    if (original && !original.updated_at) throw new Error('Atualize o quadro antes de editar.');
    const leads = supabase.from('crm_leads');
    const write = original
        ? leads.update(payload).eq('id', original.id).eq('updated_at', original.updated_at)
            .eq('stage_id', original.stage_id).is('archived_at', null)
        : leads.insert({ ...payload, created_by: payload.updated_by });
    const { data, error } = await write.select('id, stage_id, updated_at, proposal_id').single();
    if (error || !data?.id || !data.updated_at || (original && data.id !== original.id) || data.stage_id !== payload.stage_id
        || ('proposal_id' in payload && data.proposal_id !== payload.proposal_id)) {
        throw new Error('Gravação não confirmada. Atualize o quadro antes de tentar novamente.');
    }
    return data.id as string;
}

export async function addLeadActivity(payload: Omit<CRMActivity, 'id' | 'created_at'>) {
    const { data, error } = await supabase.from('crm_lead_activities').insert(payload).select('id,lead_id').single();
    if (error || !data?.id || data.lead_id !== payload.lead_id) throw new Error('Atividade não confirmada.');
}

export async function addLeadFollowup(payload: Omit<CRMFollowup, 'id' | 'status' | 'created_at'>) {
    const { data, error } = await supabase.from('crm_followups').insert(payload).select('id,lead_id').single();
    if (error || !data?.id || data.lead_id !== payload.lead_id) throw new Error('Follow-up não confirmado.');
}

export async function completeLeadFollowup(leadId: string, id: string) {
    const { data, error } = await supabase.from('crm_followups')
        .update({ status: 'completed', completed_at: new Date().toISOString() })
        .eq('id', id).eq('lead_id', leadId).eq('status', 'pending').select('id,lead_id,status').single();
    if (error || data?.id !== id || data.lead_id !== leadId || data.status !== 'completed') {
        throw new Error('Conclusão não confirmada.');
    }
}

export { saveContractRegistration, saveContractPeriod, readFinancialAcceptances, saveFinancialReview, ReviewConflict, type FinancialAcceptance } from './revisao';
