import { supabase } from '../../lib/supabase';

export const representationReasons = {
    internal: 'O endereço pertence à equipe. Confirme outro representante externo.',
    account: 'Ainda não há conta de cliente elegível para este contrato.',
    items: 'Confira a lista de serviços no instrumento original.',
    linked: 'O contrato já possui vínculo. Atualize a lista de projetos.',
    eligible: 'Há uma conta elegível. Confira a representação por uma fonte independente.',
};
export type Representation = {
    id: number;
    reason: keyof typeof representationReasons;
    organization: boolean;
    version: number;
    fingerprint: string;
    decision: 'verified' | 'hold' | 'outdated' | null;
};

export async function reviewRepresentation(id: number, form?: {
    previous: Representation; proof: string; organization: string; decision: 'verified' | 'hold';
}): Promise<Representation> {
    const {data, error} = form
        ? await supabase.rpc('record_contract_representation', {
            p_id: id, p_version: form.previous.version, p_fingerprint: form.previous.fingerprint,
            p_decision: form.decision, p_proof: form.proof, p_organization_proof: form.organization || null,
        })
        : await supabase.rpc('contract_representation', {p_id: id});
    if (error || data?.id !== id || !Object.hasOwn(representationReasons, data.reason)
        || !Number.isInteger(data.version) || typeof data.organization !== 'boolean'
        || !/^[0-9a-f]{64}$/.test(data.fingerprint)
        || (form && (data.version < 1 || data.decision !== form.decision || data.fingerprint !== form.previous.fingerprint))) {
        throw new Error('Conferência não confirmada. Consulte novamente antes de repetir.');
    }
    return data;
}
