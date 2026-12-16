import { supabase } from '../../lib/supabase';

type Installment = {
    id: number;
    label: string | null;
    amount: number;
    expected_date: string;
};

export interface FinancialAcceptance {
    id: number;
    proposal_id?: number | null;
    contract_projects?: { acceptance_id: number } | null;
    name: string;
    email?: string | null;
    company_name: string;
    company_alias?: string | null;
    cnpj?: string | null;
    timestamp: string;
    status?: string | null;
    expiration_date?: string | null;
    billing_start_date: string | null;
    financial_review_status: 'pending' | 'completed';
    financial_review_mode: string | null;
    financial_reviewed_at: string | null;
    contract_snapshot?: any;
    proposal?: { monthly_fee?: number | null; setup_fee?: number | null } | null;
    acceptance_financial_installments: Installment[];
}

export async function readFinancialAcceptances(): Promise<FinancialAcceptance[]> {
    const { data, error } = await supabase.from('acceptances')
        .select(`*, contract_projects(acceptance_id), proposal:proposals!acceptances_proposal_id_fkey(id,monthly_fee,setup_fee),
                 acceptance_financial_installments(id,label,amount,expected_date)`)
        .order('timestamp', { ascending: false });
    // A plain acceptances query cannot establish that the installment list is empty.
    if (error || !Array.isArray(data) || data.some(row => !Number.isSafeInteger(row?.id)
        || !['pending', 'completed'].includes(row.financial_review_status))) {
        throw new Error('Não foi possível consultar os contratos e as revisões financeiras.');
    }
    return data.map(row => ({
        ...row,
        acceptance_financial_installments: row.acceptance_financial_installments?.sort(
            (a: Installment, b: Installment) => a.expected_date.localeCompare(b.expected_date)),
    })) as FinancialAcceptance[];
}

type Review = {
    mode: 'no_non_recurring' | 'single_payment' | 'installments';
    installments: Array<{ label: string; amount: string; expected_date: string }>;
    billingStartDate: string;
    monthlyFee: number;
    nonRecurringTotal: number;
};

export class ReviewConflict extends Error {}

export async function saveFinancialReview(original: FinancialAcceptance, review: Review) {
    const { mode, billingStartDate, monthlyFee, installments } = review;
    if (!Array.isArray(original.acceptance_financial_installments)
        || original.billing_start_date === undefined || original.financial_reviewed_at === undefined) {
        throw new ReviewConflict('Dados incompletos. Atualize os contratos antes de revisar.');
    }
    if (original.expiration_date && billingStartDate > original.expiration_date) {
        throw new Error('O início da cobrança é posterior à data final do contrato. Confira a vigência.');
    }
    const nonRecurringTotal = mode === 'no_non_recurring' ? 0 : review.nonRecurringTotal;
    const { data, error } = await supabase.rpc('confirm_financial_review', {
        p_acceptance_id: original.id,
        p_expected_reviewed_at: original.financial_reviewed_at,
        p_expected_billing_start_date: original.billing_start_date,
        p_expected_installments: [...original.acceptance_financial_installments].sort((a, b) => a.id - b.id),
        p_mode: mode,
        p_billing_start_date: billingStartDate || null,
        p_monthly_fee: monthlyFee,
        p_non_recurring_total: nonRecurringTotal,
        p_installments: installments.map(({ label, amount, expected_date }) => ({
            label: label.trim(), amount: Number(amount), expected_date,
        })),
    });

    if (error?.code === '40001') {
        throw new ReviewConflict('O contrato ou as parcelas mudaram. Confira a revisão atual antes de salvar novamente.');
    }
    if (error?.code === '42501') throw new Error('Apenas gestores e administradores podem revisar o financeiro.');
    if (error?.code === '22023') throw new Error('Confira a data de início, os valores e a soma exata das parcelas.');
    if (error || data?.acceptance_id !== original.id || data.financial_review_status !== 'completed'
        || data.financial_review_mode !== mode || data.installments_saved !== installments.length
        || data.monthly_fee !== monthlyFee || data.non_recurring_total !== nonRecurringTotal
        || data.billing_start_date !== (billingStartDate || null)
        || !Number.isFinite(Date.parse(data.financial_reviewed_at))
        || data.financial_reviewed_at === original.financial_reviewed_at) {
        throw new Error('Gravação não confirmada. Atualize os contratos antes de tentar novamente.');
    }
    return { id: original.id, reviewedAt: data.financial_reviewed_at as string };
}

export async function saveContractPeriod(original: FinancialAcceptance, status: string, end: string) {
    const { data, error } = await supabase.rpc('save_contract_period', {
        p_id: original.id, p_before: original.status, p_end: original.expiration_date ?? null,
        p_start: original.billing_start_date, p_status: status, p_expiration: end || null,
    });
    if (error?.code === '40001') throw new ReviewConflict('O contrato mudou. Recarregue os dados antes de editar.');
    if (error || data?.id !== original.id || data.status !== status || data.expiration_date !== (end || null)) {
        throw new Error('Vigência não confirmada. Confira o início da cobrança e a data final.');
    }
}

// Compare os dois campos originais na mesma escrita. O documento assinado fica fora da atualização.
export async function saveContractRegistration(original: FinancialAcceptance, changes: { email?: string; cnpj?: string }) {
    if (original.contract_snapshot?.signature) throw new Error('O contrato assinado está em leitura.');
    if (!changes.email && !changes.cnpj) throw new Error('Nenhuma alteração de cadastro.');
    let query = supabase.from('acceptances').update(changes).eq('id', original.id)
        .is('contract_snapshot->signature', null);
    for (const field of ['email', 'cnpj'] as const) {
        const value = original[field];
        if (value === undefined) throw new Error('Cadastro incompleto. Atualize os contratos.');
        query = value === null ? query.is(field, null) : query.eq(field, value);
    }
    const { data, error } = await query.select('id,email,cnpj').maybeSingle();
    if (error?.code === '42501') throw new Error('Sem permissão para editar este cadastro.');
    if (error || data?.id !== original.id || data.email !== (changes.email ?? original.email) || data.cnpj !== (changes.cnpj ?? original.cnpj)) {
        throw new Error('Gravação não confirmada. O cadastro pode ter mudado. Confira os dados antes de tentar novamente.');
    }
    return changes;
}
