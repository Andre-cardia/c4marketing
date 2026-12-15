import { supabase } from './supabase';
import { CURRENT_CONTRACT_BODY_VERSION } from './contractTerms';
import { commercialServices, type CommercialProposal, type ContractTemplate, type ReviewedContract } from './commercialTerms';

export async function loadContractTemplates(proposal: CommercialProposal): Promise<ContractTemplate[]> {
    const ids = commercialServices(proposal).map(item => item.id);
    if (!ids.length) return [];
    const { data, error } = await supabase.from('contract_templates').select('*').in('service_id', ids);
    if (error) throw error;
    return data || [];
}

export function acceptedContract(snapshot?: { body_version?: number; commercial_contract?: ReviewedContract } | null) {
    if (snapshot?.body_version !== CURRENT_CONTRACT_BODY_VERSION) return null;
    if (!snapshot.commercial_contract) throw new Error('Condições aceitas indisponíveis.');
    return snapshot.commercial_contract;
}
