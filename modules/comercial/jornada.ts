import { supabase } from '../../lib/supabase';
import type { CRMLead, CRMProposalOption } from '../../lib/crm';

export async function readActiveLead(id: string) {
    const { data, error } = await supabase.from('crm_leads').select('*')
        .eq('id', id).is('archived_at', null).single();
    if (error?.code === 'PGRST116' || (!error && (data === null || data?.archived_at))) return null;
    if (error || data?.id !== id) throw new Error('Oportunidade indisponível.');
    return data as CRMLead;
}

export async function findProposal(slug: string) {
    const { data, error } = await supabase.from('proposals').select('id,slug,company_name')
        .eq('slug', slug).maybeSingle();
    if (error || (data && (data.slug !== slug || !Number.isSafeInteger(data.id) || data.id <= 0))) {
        throw new Error('Não foi possível conferir a criação. Consulte as propostas antes de tentar novamente.');
    }
    return data as CRMProposalOption | null;
}

export async function createProposal(payload: { slug: string } & Record<string, unknown>) {
    const { data, error } = await supabase.from('proposals').insert([payload]).select('id,slug').single();
    if (error || !Number.isSafeInteger(data?.id) || data.id <= 0 || data.slug !== payload.slug) {
        throw new Error('Criação sem confirmação. Confira a proposta antes de tentar novamente.');
    }
    return data.id as number;
}

export async function linkProposal(lead: CRMLead, proposalId: number, profileId: string) {
    if (lead.proposal_id === proposalId) return;
    if (!lead.updated_at || lead.proposal_id != null || lead.acceptance_id != null) {
        throw new Error('Confira os vínculos atuais da oportunidade no CRM.');
    }
    const { data, error } = await supabase.from('crm_leads')
        .update({ proposal_id: proposalId, updated_by: profileId })
        .eq('id', lead.id).eq('stage_id', lead.stage_id).eq('updated_at', lead.updated_at)
        .is('archived_at', null).is('proposal_id', null).is('acceptance_id', null)
        .select('id,proposal_id,updated_at').single();
    if (error || data?.id !== lead.id || data.proposal_id !== proposalId || !data.updated_at) {
        throw new Error('Vínculo não confirmado. Confira a oportunidade antes de tentar novamente.');
    }
}
