import { isSupabaseConfigured, supabase } from './supabase';

export interface MonthlyMetrics {
    month: string;
    monthLabel: string;
    mrr: number;
    closingMrr: number;
    closingContracts: number;
    arr: number;
    newContracts: number;
    churnedContracts: number;
    totalProposals: number;
    acceptedProposals: number;
    conversionRate: number;
    setupRevenue: number;
    totalRevenue: number;
    activeClients: number;
    activeContracts: number;
    isForecast: boolean;
    partial: boolean;
    source: string;
}

export interface CommercialContext {
    year: number;
    months: MonthlyMetrics[];
    comparisonMonths?: MonthlyMetrics[];
    comparisonYear?: number;
    referenceMonth: string;
    currentMRR: number;
    accumulatedRevenue: number;
    actualARR: number; // Run rate, separate from the calendar-year projection.
    predictedARR: number;
    annualRecurring: number;
    annualSetup: number;
    currentActiveClients: number;
    averageChurnRate: number;
    averageConversionRate: number;
    mrrGrowth?: number;
    hasPendingReviews: boolean;
    notices: string[];
    cases?: { month: string; reason: string; warning: string; ids: number[] }[];
}

export interface ChatMessage {
    role: 'user' | 'assistant' | 'system';
    content: string;
}

const monthLabels = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const sourceLabels = {
    review: 'Ajuste financeiro',
    snapshot: 'Contrato',
    proposal: 'Proposta',
    installments: 'Parcelas',
    legacy: 'Avulso legado',
};

const formatCurrency = (val: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val);

const monthKeys = (year: number) => monthLabels.map((_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
const roundRate = (val: number) => Math.round(val * 10) / 10;
const commercialClock = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit',
});
export const commercialMonth = (today = new Date()) => commercialClock.format(today);

export class FinancialReadError extends Error {}

function requireData(valid: unknown): asserts valid {
    if (!valid) throw new FinancialReadError('A agenda financeira retornou dados incompletos. Projeção indisponível.');
}

const validCount = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

function readNotices(quality: Record<string, number>) {
    const { pending_reviews, missing_starts, missing_ends, missing_prices, incomplete_schedules,
        blocked_contracts, blocked_cents } = quality;
    requireData([pending_reviews, missing_starts, missing_ends, missing_prices, incomplete_schedules,
        blocked_contracts, blocked_cents].every(validCount));
    const notices: string[] = [];
    requireData([quality.inferred_starts, quality.invalid_periods].every(validCount));
    const count = (n: number, singular: string, plural: string) => n + ' ' + (n === 1 ? singular : plural);
    if (quality.inferred_starts) notices.push(count(quality.inferred_starts, 'início estimado', 'inícios estimados') + ' pelo histórico. Confirme a data de cobrança.');
    if (quality.invalid_periods) notices.push(count(quality.invalid_periods, 'vigência invertida', 'vigências invertidas') + ' fora do cálculo recorrente.');
    if (pending_reviews) notices.push(count(pending_reviews, 'revisão financeira pendente.', 'revisões financeiras pendentes.'));
    if (missing_starts) notices.push(count(missing_starts, 'contrato', 'contratos') + ' sem início de cobrança confirmado.');
    if (missing_ends) notices.push(count(missing_ends, 'encerramento', 'encerramentos') + ' sem data fora do cálculo recorrente.');
    if (missing_prices) notices.push(count(missing_prices, 'contrato', 'contratos') + ' sem mensalidade identificada.');
    if (incomplete_schedules) notices.push(count(incomplete_schedules, 'cronograma avulso divergente.', 'cronogramas avulsos divergentes.'));
    if (blocked_contracts) notices.push(`${formatCurrency(blocked_cents / 100)} em avulsos fora da projeção.`);
    return notices;
}

// Only the SQL schedule applies contract rules. A valid, empty portfolio still
// returns one explicit zero row for every requested month.
export async function fetchCommercialContext(
    year: number,
    comparisonYear?: number,
    today = new Date(),
): Promise<CommercialContext> {
    const keys = monthKeys(year);
    const comparisonKeys = comparisonYear ? monthKeys(comparisonYear) : undefined;
    const precedingDecember = `${year - 1}-12`;
    const requested = new Set([...keys, precedingDecember, ...(comparisonKeys ?? [])]);
    if (!isSupabaseConfigured) throw new FinancialReadError('A conexão com a agenda financeira não está configurada.');
    const { data, error } = await supabase.rpc('query_financial_schedule', {
        p_dates: [...requested].map(month => month + '-01'),
    });
    if (error) {
        throw new FinancialReadError(error.code === '42501'
            ? 'Acesso negado à agenda financeira.'
            : 'Não foi possível consultar a agenda financeira.');
    }
    requireData(Array.isArray(data) && data.length === requested.size);

    const currentKey = commercialMonth(today);
    const byMonth = new Map<string, MonthlyMetrics>();
    const noticeMonths = new Map<string, string[]>();
    const cases: NonNullable<CommercialContext['cases']> = [];
    let hasPendingReviews = false;
    let recurringCents = 0;
    let setupCents = 0;
    let accumulatedCents = 0;
    for (const row of data) {
        requireData(row && requested.has(row.month) && !byMonth.has(row.month) && row.totals && row.quality);
        const { month, totals, sources } = row;
        const { mrr_cents, scheduled_setup_cents, active_clients, active_contracts, accepted, churned, proposals, converted } = totals;
        requireData([totals.closing_mrr_cents, totals.closing_contracts, mrr_cents, scheduled_setup_cents, active_clients, active_contracts,
            accepted, churned, proposals, converted, mrr_cents * 12, mrr_cents + scheduled_setup_cents].every(validCount));
        requireData(converted <= proposals && totals.closing_contracts <= active_contracts && totals.closing_mrr_cents <= mrr_cents);
        requireData(totals.mrr === mrr_cents / 100 && totals.arr === mrr_cents * 12 / 100);
        requireData(Array.isArray(sources) && sources.every((source: string) => Object.hasOwn(sourceLabels, source)));
        const warnings = readNotices(row.quality);
        requireData(row.partial === (warnings.length > 0));
        if (keys.includes(month)) {
            hasPendingReviews ||= row.quality.pending_reviews > 0;
            const reasons = ['inferred_starts', 'invalid_periods', 'pending_reviews', 'missing_starts',
                'missing_ends', 'missing_prices', 'incomplete_schedules', 'blocked_contracts'].filter(key => row.quality[key]);
            for (const [index, warning] of warnings.entries()) {
                const reason = reasons[index];
                const ids = row.quality.cases?.[reason];
                if (Array.isArray(ids) && ids.length === row.quality[reason] && ids.every(Number.isSafeInteger)) {
                    cases.push({ month, reason, warning, ids });
                }
                noticeMonths.set(warning, [...(noticeMonths.get(warning) ?? []), month]);
            }
            recurringCents += mrr_cents;
            setupCents += scheduled_setup_cents;
            if (month <= currentKey) accumulatedCents += mrr_cents + scheduled_setup_cents;
        }
        byMonth.set(month, {
            month,
            monthLabel: monthLabels[Number(month.slice(-2)) - 1],
            mrr: totals.mrr,
            closingMrr: totals.closing_mrr_cents / 100,
            closingContracts: totals.closing_contracts,
            arr: totals.arr,
            setupRevenue: scheduled_setup_cents / 100,
            totalRevenue: (mrr_cents + scheduled_setup_cents) / 100,
            source: sources.map((source: keyof typeof sourceLabels) => sourceLabels[source]).join(' · ') || 'Sem lançamentos',
            activeClients: active_clients,
            activeContracts: active_contracts,
            newContracts: accepted,
            churnedContracts: churned,
            totalProposals: proposals,
            acceptedProposals: converted,
            conversionRate: proposals > 0 ? roundRate(converted / proposals * 100) : 0,
            partial: row.partial,
            isForecast: month > currentKey,
        });
    }
    // Report a repeated warning once, without summing the same blocked amount across months.
    const notices = [...noticeMonths].map(([warning, affected]) => affected.length === keys.length
        ? warning : `${affected.map(key => byMonth.get(key)!.monthLabel).join(', ')} — ${warning}`);
    requireData(validCount(recurringCents + setupCents));
    const months = keys.map(key => byMonth.get(key)!);
    const currentIndex = keys.includes(currentKey) ? keys.indexOf(currentKey) : 11;
    const current = months[currentIndex];
    const previous = byMonth.get(keys[currentIndex - 1] ?? precedingDecember)!;
    const avgChurn = months.reduce((sum, m) =>
        sum + (m.activeContracts > 0 ? m.churnedContracts / m.activeContracts * 100 : 0), 0) / months.length;
    return {
        year,
        months,
        comparisonYear,
        comparisonMonths: comparisonKeys?.map(key => byMonth.get(key)!),
        referenceMonth: current.month,
        currentMRR: current.mrr,
        currentActiveClients: current.activeClients,
        actualARR: current.arr,
        accumulatedRevenue: accumulatedCents / 100,
        predictedARR: (recurringCents + setupCents) / 100,
        annualRecurring: recurringCents / 100,
        annualSetup: setupCents / 100,
        averageConversionRate: roundRate(months.reduce((sum, m) => sum + m.conversionRate, 0) / months.length),
        averageChurnRate: roundRate(avgChurn),
        mrrGrowth: previous.mrr > 0 ? roundRate((current.mrr - previous.mrr) / previous.mrr * 100) : undefined,
        hasPendingReviews, notices, cases,
    };
}

export function commercialReport(context: CommercialContext): string {
    const describe = (months: MonthlyMetrics[]) => months.map(m =>
        `${m.month} — MRR previsto ${formatCurrency(m.mrr)}, fechamento no último dia ${formatCurrency(m.closingMrr)} (${m.closingContracts} contratos), avulsos ${formatCurrency(m.setupRevenue)}, total previsto ${formatCurrency(m.totalRevenue)} (${m.source}). Novos ${m.newContracts}, churn ${m.churnedContracts}, propostas ${m.totalProposals}, conversão ${m.conversionRate}%, clientes ativos ${m.activeClients}.`
    ).join('\n');
    return [
        `Agenda financeira de ${context.year}. Valores previstos por competência, sem comprovação de recebimento.`,
        'A última revisão disponível se aplica desde o início da cobrança. O histórico de ajustes anteriores não está disponível.',
        context.notices.length ? 'Projeção parcial. ' + context.notices.join(' ') : '',
        `MRR de ${context.referenceMonth} previsto em ${formatCurrency(context.currentMRR)}. ARR anualizado em ${formatCurrency(context.actualARR)}.`,
        `Projeção acumulada de ${formatCurrency(context.accumulatedRevenue)} e anual de ${formatCurrency(context.predictedARR)}.`,
        `Clientes ativos ${context.currentActiveClients}. Conversão média ${context.averageConversionRate}%. Churn médio ${context.averageChurnRate}%.`,
        context.mrrGrowth === undefined ? '' : `Variação do MRR em relação ao mês anterior de ${context.mrrGrowth}%.`,
        describe(context.months),
        context.comparisonMonths ? describe(context.comparisonMonths) : '',
    ].filter(Boolean).join('\n');
}

export async function chatWithDirector(messages: ChatMessage[], context: CommercialContext): Promise<string> {
    const { data, error } = await supabase.functions.invoke('ai-proxy', {
        body: { action: 'chat_director', messages, contextSummary: commercialReport(context) },
    });
    if (error) throw new Error(error.message || 'Erro ao comunicar com a IA.');
    return data.reply;
}
