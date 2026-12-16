import { getProposalServiceLabel } from '../../lib/proposalPaymentTerms';
import { supabase } from '../../lib/supabase';

export const servicesList = [
    { id: 'traffic_management', path:'traffic', billingType: 'recurring', short:'Tráfego' },
    { id: 'hosting', path:'hosting', billingType: 'recurring' },
    { id: 'landing_page', path:'lp', billingType: 'one_time' },
    { id: 'website', path:'website', billingType: 'one_time', short:'Website' },
    { id: 'ecommerce', path:'ecommerce', billingType: 'one_time' },
    { id: 'consulting', path:'consulting', billingType: 'one_time', short:'Consultoria' },
    { id: 'ai_agents', path:'ai-agents', billingType: 'hybrid' },
].map(service => ({ ...service, label:getProposalServiceLabel(service.id) }));

export function serviceLabel(id: string) {
    const service = servicesList.find(s => s.id === id);
    return service?.short ?? service?.label ?? 'Serviço adicional';
}

export function serviceRoute(id: string, project: number, delivery?: string) {
    const service = servicesList.find(s => s.id === id);
    return service ? '/projects/' + project + '/' + service.path +
        (delivery ? '?delivery=' + encodeURIComponent(delivery) : '') : null;
}

export const stages = { planned:'Em preparação', working:'Em andamento', waiting:'Aguardando retorno', done:'Concluído' };
export interface Progress {
    id: string;
    acceptance_id: number;
    item_number: number;
    service_id: string;
    company_name: string;
    company_alias: string | null;
    name: string;
    description: string | null;
    contract_owner_name: string | null;
    owner_name: string;
    owner_id: string | null;
    stage: keyof typeof stages;
    next_action: string | null;
    changed_at: string | null;
    version: number;
    provisioned: boolean;
    survey_status: string | null;
    account_setup_status: string | null;
    briefing_status: string | null;
    has_survey: boolean;
    has_access: boolean;
}

export async function deliveryProgress(contract: string, service: string, id: string | null): Promise<Progress | null> {
    const {data: project,error: unavailable} = await supabase.from('operational_projects').select('id')
        .eq('id',contract).eq('archived',false).maybeSingle();
    if (unavailable) throw unavailable;
    if (!project) return null;
    const query = supabase.from('delivery_progress').select('*')
        .eq('acceptance_id',contract).eq('service_id',service);
    const {data,error} = await (id !== null ? query.eq('id',id) : query.order('item_number').limit(1)).maybeSingle();
    if (error) throw error;
    if (!data || String(data.acceptance_id) !== contract || data.service_id !== service || (id !== null && data.id !== id)) return null;
    return data;
}

export async function publishProgress(p: Progress, owner: string, stage: Progress['stage'], next: string) {
    const {data,error} = await supabase.rpc('publish_delivery_progress', {
        p_id:p.id,p_acceptance:p.acceptance_id,p_owner:owner,p_stage:stage,p_next:next.trim(),p_version:p.version,
    });
    if (error || data?.id !== p.id || data.acceptance_id !== p.acceptance_id || data.version !== p.version + 1 ||
        data.owner_id !== owner || data.stage !== stage || data.next_action !== next.trim() || !data.changed_at) {
        throw new Error(error?.code === '40001' ? 'A ficha mudou. Consulte a versão atual.' :
            'Atualização sem confirmação. Confira o responsável e tente novamente.');
    }
    return data;
}
