import { fetchCommercialContext } from '../lib/commercial-ai-agent';
import { ContractRegistration } from '../components/proposals/ContractRegistration';
import { ContractPeriod, periodWarnings } from '../components/proposals/ContractPeriod';
import PageHeading from '../components/PageHeading';
import { canAccess } from '../lib/navigation';
import { businessDate, CONDITIONS_REVISION, type CommercialConditions } from '../lib/commercialConditions';
import { ContractSigning } from '../components/proposals/ContractSigning';
import React, { useEffect, useState, useMemo, useRef } from 'react';
import { supabase } from '../lib/supabase';
import {
    readFinancialAcceptances, saveFinancialReview, ReviewConflict, type FinancialAcceptance as Acceptance,
} from '../modules/comercial/public';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Users, Building, Calendar, Link as LinkIcon, ExternalLink, Trash2, Plus, Search, ArrowUpDown, ArrowUp, ArrowDown } from 'lucide-react';
import { useUserRole } from '../lib/UserRoleContext';
import { getCompanyDisplayName } from '../lib/utils';
import FinancialReviewModal, {
    FinancialReviewAcceptanceSummary,
    FinancialReviewInstallmentInput,
    FinancialReviewMode,
} from '../components/proposals/FinancialReviewModal';

interface Proposal {
    id: number;
    slug: string;
    company_name: string;
    responsible_name: string;
    created_at: string;
    contract_duration: number;
    monthly_fee?: number;
    payment_dates?: string[];
    commercial_conditions?: CommercialConditions | null;
    services?: { id: string; price: number }[];
}

type SortKeyProposal = 'created_at' | 'company_name' | 'responsible_name';
type SortKeyAcceptance = 'timestamp' | 'name' | 'company_name' | 'status' | 'expiration_date';
type SortDirection = 'asc' | 'desc';

interface SortConfigProposal {
    key: SortKeyProposal;
    direction: SortDirection;
}

interface SortConfigAcceptance {
    key: SortKeyAcceptance;
    direction: SortDirection;
}

const formatCurrency = (value: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0);

const getFinancialReviewSnapshot = (acceptance: Acceptance) => {
    const reviewSnapshot = acceptance.contract_snapshot?.financial_review;
    return reviewSnapshot && typeof reviewSnapshot === 'object' && !Array.isArray(reviewSnapshot)
        ? reviewSnapshot
        : null;
};

const readAmount = (...values: unknown[]): number | null => {
    const raw = values.find(v => v != null && String(v).trim() !== '');
    if (typeof raw !== 'string' && typeof raw !== 'number') return null;
    const amount = Number(raw);
    return Number.isFinite(amount) && amount >= 0 ? amount : null;
};
const getAcceptanceMonthlyFee = (a: Acceptance) => readAmount(
    getFinancialReviewSnapshot(a)?.monthly_fee, a.contract_snapshot?.proposal?.monthly_fee,
    a.contract_snapshot?.proposal?.value, a.contract_snapshot?.monthly_fee, a.proposal?.monthly_fee);
const getAcceptanceNonRecurringTotal = (a: Acceptance) => readAmount(
    getFinancialReviewSnapshot(a)?.non_recurring_total, a.contract_snapshot?.proposal?.setup_fee,
    a.contract_snapshot?.setup_fee, a.proposal?.setup_fee);

const isFinancialReviewPending = (acceptance: Acceptance) => acceptance.financial_review_status === 'pending';

// Mesmo recorte mensal de financial_schedule. A fila mostra cada pendência uma única vez.
function pendingInYear(row: Acceptance, year: string) {
    const snapshot = row.contract_snapshot;
    const accepted = row.timestamp ? businessDate(new Date(row.timestamp)) : null;
    const legacy = snapshot?.financial_review?.billing_start_date || snapshot?.billing_start_date ||
        snapshot?.proposal?.billing_start_date;
    const signed = snapshot?.terms_revision === CONDITIONS_REVISION && Object.hasOwn(snapshot, 'signature');
    const start = row.billing_start_date || (!signed && /^\d{4}-\d{2}-\d{2}$/.test(legacy)
        && Number.isFinite(Date.parse(legacy)) && new Date(legacy).toISOString().startsWith(legacy) ? legacy : null);
    const end = row.expiration_date;
    for (let month = 1; month <= 12; month++) {
        const period = year + '-' + String(month).padStart(2, '0');
        if (accepted && accepted.slice(0, 7) > period) continue;
        if ((!start || start.slice(0, 7) <= period) && (!end || end.slice(0, 7) >= period)) return true;
        if (end && start && end < start) return true;
        if (row.acceptance_financial_installments?.some(item => item.expected_date?.startsWith(period))) return true;
    }
    return false;
}

const mapAcceptanceToReviewSummary = (acceptance: Acceptance): FinancialReviewAcceptanceSummary => ({
    id: acceptance.id,
    companyDisplayName: getCompanyDisplayName(acceptance.company_name, acceptance.company_alias),
    acceptedAt: acceptance.timestamp,
    earliestBillingDate: acceptance.contract_snapshot?.terms_revision === CONDITIONS_REVISION
        && acceptance.contract_snapshot?.signature?.signed_at
        ? businessDate(new Date(acceptance.contract_snapshot.signature.signed_at)) : undefined,
    signedSchedule: acceptance.contract_snapshot?.commercial_contract?.terms?.payments?.filter((line:string)=>/^\d+ª parcela em /.test(line)),
    billingStartDate: acceptance.billing_start_date || '',
    monthlyFee: getAcceptanceMonthlyFee(acceptance),
    nonRecurringTotal: getAcceptanceNonRecurringTotal(acceptance),
    financialReviewMode: acceptance.financial_review_mode,
    installments: Array.isArray(acceptance.acceptance_financial_installments)
        ? acceptance.acceptance_financial_installments
        : [],
});

const ProposalList = ({ contracts }: { contracts: boolean }) => {
    const [params, setParams] = useSearchParams();
    const [registration, setRegistration] = useState<Acceptance | null>(null);
    const [proposalError, setProposalError] = useState(false);
    const onlyPending = params.get('pending') === '1';
    const year = params.get('year') || '';
    const rawMonth = params.get('month') || '';
    const month = params.get('from') === 'finance' && /^\d{4}-(0[1-9]|1[0-2])$/.test(rawMonth)
        && rawMonth.slice(0, 4) === year ? rawMonth : '';
    const pendingYear = onlyPending && params.get('from') === 'finance' && /^\d{4}$/.test(year) ? year : '';
    const onlyDates = !onlyPending && params.get('dates') === '1';
    const reason = !onlyDates && !onlyPending ? params.get('issue') : null;
    const [scope, setScope] = useState<{key: string; warning: string; ids: number[]}>();
    const scopeKey = month + '/' + reason;
    const activeScope = scope?.key === scopeKey ? scope : undefined;
    const searchTerm = params.get('q') || '';
    const filter = (search: string, pending = onlyPending, dates = onlyDates, clearIssue = false) => {
        const next = new URLSearchParams(params);
        next.delete('pending');
        next.delete('dates');
        next.delete('q');
        if (pending || dates || clearIssue) next.delete('issue');
        if (pending) next.set('pending', '1');
        if (dates) next.set('dates', '1');
        if (search) next.set('q', search);
        setParams(next, { replace: true });
    };
    const returnPeriod = new URLSearchParams({ year: params.get('year') || '', compare: params.get('compare') || '' });
    if (month) returnPeriod.set('month', month);
    if (month && reason) returnPeriod.set('issue', reason);
    const navigate = useNavigate();
    const { userRole } = useUserRole();
    const canCreate = canAccess(userRole, '/proposals/new');
    const canPreview = canAccess(userRole, '/client/preview/:acceptanceId');
    const canManageFinancialReview = userRole === 'gestor' || userRole === 'admin';

    const [signing, setSigning] = useState<Proposal | null>(null);
    const [proposals, setProposals] = useState<Proposal[]>([]);
    const [loading, setLoading] = useState(true);
    const [acceptances, setAcceptances] = useState<Acceptance[]>([]);
    const [acceptanceState, setAcceptanceState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
    const [lastRead, setLastRead] = useState<Date | null>(null);
    const [reviewReceipt, setReviewReceipt] = useState<string | null>(null);
    const acceptanceRequest = useRef(0);
    const [financialReviewAcceptance, setFinancialReviewAcceptance] = useState<Acceptance | null>(null);
    const reviewSummary = useMemo(() => financialReviewAcceptance
        ? mapAcceptanceToReviewSummary(financialReviewAcceptance) : null, [financialReviewAcceptance]);
    const [isSavingFinancialReview, setIsSavingFinancialReview] = useState(false);


    // Filter & Sort State

    const [sortProposals, setSortProposals] = useState<SortConfigProposal>({ key: 'created_at', direction: 'desc' });
    const [sortAcceptances, setSortAcceptances] = useState<SortConfigAcceptance>({ key: 'timestamp', direction: 'desc' });

    useEffect(() => {
        if (contracts) void fetchAcceptances();
        else void fetchData();
        return () => { acceptanceRequest.current++; };
    }, [contracts, scopeKey]);

    const fetchData = async () => {
        setLoading(true);
        setProposalError(false);
        const request = ++acceptanceRequest.current;
        try {
            // Excluir também aceites históricos que não atualizaram o status da proposta.
            const [offers, links] = await Promise.all([
                supabase.from('proposals').select('*').order('created_at', { ascending: false }),
                supabase.from('acceptances').select('proposal_id'),
            ]);
            if (request !== acceptanceRequest.current) return;
            if (offers.error || links.error || !Array.isArray(offers.data) || !Array.isArray(links.data)) {
                throw new Error('Consulta incompleta.');
            }
            const accepted = new Set(links.data.map(row => row.proposal_id));
            setProposals(offers.data.filter(row => row.status !== 'accepted' && !accepted.has(row.id)));
            setAcceptanceState('ready');
        } catch {
            if (request === acceptanceRequest.current) setProposalError(true);
        } finally {
            if (request === acceptanceRequest.current) setLoading(false);
        }
    };

    const fetchAcceptances = async () => {
        const request = ++acceptanceRequest.current;
        setAcceptanceState('loading');
        try {
            const [rows, context] = await Promise.all([
                readFinancialAcceptances(),
                reason && month ? fetchCommercialContext(Number(year)) : undefined,
            ]);
            const match = context?.cases?.find(item => item.month === month && item.reason === reason);
            if (request !== acceptanceRequest.current) return;
            setScope(reason ? {
                key: scopeKey,
                warning: match?.warning ?? 'Aviso indisponível ou já resolvido. Volte ao Financeiro para atualizar.',
                ids: match?.ids ?? [],
            } : undefined);
            setAcceptances(rows);
            setLastRead(new Date());
            setAcceptanceState('ready');
        } catch {
            if (request === acceptanceRequest.current) setAcceptanceState('unavailable');
        }
    };

    const handleDeleteProposal = async ({ id, company_name }: Proposal) => {
        if (!window.confirm(`Excluir a proposta #${id} de ${company_name}? Esta ação não pode ser desfeita.`)) {
            return;
        }

        try {
            const { error, count } = await supabase
                .from('proposals')
                .delete({ count: 'exact' })
                .eq('id', id).eq('status', 'active');

            if (error) throw error;

            if (count !== 1) {
                alert('Não foi possível excluir a proposta. Verifique suas permissões ou se o registro ainda existe.');
                return;
            }

            setProposals(prev => prev.filter(prop => prop.id !== id));
            alert('Proposta excluída com sucesso.');
        } catch (error) {
            console.error('Error deleting proposal:', error);
            alert('Erro ao excluir proposta.');
        }
    };

    const handleDeleteAcceptance = async ({ id, company_name }: Acceptance) => {
        if (!window.confirm(`Excluir o contrato #${id} de ${company_name}? Esta ação não pode ser desfeita.`)) {
            return;
        }

        try {
            const { error, count } = await supabase
                .from('acceptances')
                .delete({ count: 'exact' })
                .eq('id', id).is('proposal_id', null).is('contract_snapshot', null);

            if (error) throw error;

            if (count !== 1) {
                alert('Não foi possível excluir o aceite. Verifique suas permissões.');
                return;
            }

            setAcceptances(prev => prev.filter(acc => acc.id !== id));
            alert('Registro excluído com sucesso.');
        } catch (error) {
            console.error('Error deleting acceptance:', error);
            alert('Erro ao excluir. Verifique se você tem permissão de administrador.');
        }
    };

    const openFinancialReview = (acceptance: Acceptance) => {
        if (!canManageFinancialReview || acceptanceState !== 'ready') return;
        setReviewReceipt(null);
        setFinancialReviewAcceptance(acceptance);
    };

    const handleSaveFinancialReview = async (
        mode: FinancialReviewMode,
        installments: FinancialReviewInstallmentInput[],
        billingStartDate: string,
        monthlyFee: number,
        nonRecurringTotal: number
    ) => {
        if (!financialReviewAcceptance || !canManageFinancialReview || isSavingFinancialReview) return;
        const request = acceptanceRequest.current;
        setIsSavingFinancialReview(true);
        try {
            const receipt = await saveFinancialReview(financialReviewAcceptance, {
                mode, installments, billingStartDate, monthlyFee, nonRecurringTotal,
            });
            if (request !== acceptanceRequest.current) return;
            setReviewReceipt(`Revisão do contrato #${receipt.id} confirmada em ${new Date(receipt.reviewedAt).toLocaleString('pt-BR')}.`);
            setFinancialReviewAcceptance(null);
            await fetchAcceptances();
        } catch (error) {
            if (request !== acceptanceRequest.current) return;
            if (error instanceof ReviewConflict) {
                setFinancialReviewAcceptance(null);
                await fetchAcceptances();
            }
            alert(error instanceof Error ? error.message : 'Gravação da revisão não confirmada.');
        } finally {
            setIsSavingFinancialReview(false);
        }
    };

    const getFinancialReviewPresentation = (acceptance: Acceptance) => {
        const nonRecurringTotal = getAcceptanceNonRecurringTotal(acceptance) ?? 0;
        const installments = Array.isArray(acceptance.acceptance_financial_installments)
            ? acceptance.acceptance_financial_installments
            : [];

        if (isFinancialReviewPending(acceptance)) {
            return {
                label: 'Revisão pendente',
                detail: nonRecurringTotal > 0
                    ? `${formatCurrency(nonRecurringTotal)} bloqueados fora do MRR`
                    : acceptance.billing_start_date
                        ? `Recorrência a partir de ${new Date(`${acceptance.billing_start_date}T00:00:00`).toLocaleDateString('pt-BR')}`
                        : 'Confira a data de início da cobrança.',
                tone: 'bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-900/20 dark:text-amber-300 dark:border-amber-800',
            };
        }

        if (acceptance.financial_review_mode === 'installments') {
            return {
                label: 'Parcelado',
                detail: `${installments.length} parcela${installments.length === 1 ? '' : 's'} • ${formatCurrency(nonRecurringTotal)}`,
                tone: 'bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-900/20 dark:text-blue-300 dark:border-blue-800',
            };
        }

        if (acceptance.financial_review_mode === 'single_payment') {
            return {
                label: 'Pagamento único',
                detail: `1 parcela • ${formatCurrency(nonRecurringTotal)}`,
                tone: 'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-900/20 dark:text-emerald-300 dark:border-emerald-800',
            };
        }

        return {
            label: 'Sem avulsos',
            detail: acceptance.billing_start_date
                ? `MRR inicia em ${new Date(`${acceptance.billing_start_date}T00:00:00`).toLocaleDateString('pt-BR')}`
                : 'Nada a lançar fora do MRR',
            tone: 'bg-neutral-100 text-neutral-600 border-neutral-200 dark:bg-neutral-800/50 dark:text-neutral-300 dark:border-neutral-700',
        };
    };

    const copyLink = (slug: string) => {
        const url = `${window.location.origin}/p/${slug}`;
        navigator.clipboard.writeText(url);
        alert('Link copiado para a área de transferência!');
    };

    const handleSortProposals = (key: SortKeyProposal) => {
        setSortProposals(current => ({
            key,
            direction: current.key === key && current.direction === 'asc' ? 'desc' : 'asc'
        }));
    };

    const handleSortAcceptances = (key: SortKeyAcceptance) => {
        setSortAcceptances(current => ({
            key,
            direction: current.key === key && current.direction === 'asc' ? 'desc' : 'asc'
        }));
    };

    const filteredProposals = useMemo(() => {
        let sorted = [...proposals];

        if (searchTerm) {
            const lowerTerm = searchTerm.toLowerCase();
            sorted = sorted.filter(p =>
                p.company_name.toLowerCase().includes(lowerTerm) ||
                p.responsible_name.toLowerCase().includes(lowerTerm)
            );
        }

        sorted.sort((a, b) => {
            if (sortProposals.key === 'company_name') {
                return sortProposals.direction === 'asc'
                    ? a.company_name.localeCompare(b.company_name)
                    : b.company_name.localeCompare(a.company_name);
            } else if (sortProposals.key === 'responsible_name') {
                return sortProposals.direction === 'asc'
                    ? a.responsible_name.localeCompare(b.responsible_name)
                    : b.responsible_name.localeCompare(a.responsible_name);
            } else {
                return sortProposals.direction === 'asc'
                    ? new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
                    : new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
            }
        });

        return sorted;
    }, [proposals, sortProposals, searchTerm]);

    const pendingRows = useMemo(() => acceptances.filter(row =>
        isFinancialReviewPending(row) && (!pendingYear || pendingInYear(row, pendingYear))), [acceptances, pendingYear]);
    const filteredAcceptances = useMemo(() => {
        let sorted = [...(onlyPending ? pendingRows : acceptances)];
        if (reason) sorted = sorted.filter(row => activeScope?.ids.includes(Number(row.id)));
        if (onlyDates) sorted = sorted.filter(row => periodWarnings(row).length);

        if (searchTerm) {
            const lowerTerm = searchTerm.toLowerCase();
            sorted = sorted.filter(a =>
                String(a.id) === lowerTerm.replace(/^#/, '') ||
                getCompanyDisplayName(a.company_name, a.company_alias).toLowerCase().includes(lowerTerm) ||
                a.company_name.toLowerCase().includes(lowerTerm) ||
                a.name.toLowerCase().includes(lowerTerm)
            );
        }

        sorted.sort((a, b) => {
            if (sortAcceptances.key === 'company_name') {
                return sortAcceptances.direction === 'asc'
                    ? getCompanyDisplayName(a.company_name, a.company_alias).localeCompare(getCompanyDisplayName(b.company_name, b.company_alias))
                    : getCompanyDisplayName(b.company_name, b.company_alias).localeCompare(getCompanyDisplayName(a.company_name, a.company_alias));
            } else if (sortAcceptances.key === 'name') {
                return sortAcceptances.direction === 'asc'
                    ? a.name.localeCompare(b.name)
                    : b.name.localeCompare(a.name);
            } else if (sortAcceptances.key === 'status') {
                const statusA = a.status || '';
                const statusB = b.status || '';
                return sortAcceptances.direction === 'asc'
                    ? statusA.localeCompare(statusB)
                    : statusB.localeCompare(statusA);
            } else if (sortAcceptances.key === 'expiration_date') {
                const dateA = a.expiration_date ? new Date(a.expiration_date).getTime() : 0;
                const dateB = b.expiration_date ? new Date(b.expiration_date).getTime() : 0;
                return sortAcceptances.direction === 'asc' ? dateA - dateB : dateB - dateA;
            } else {
                return sortAcceptances.direction === 'asc'
                    ? new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
                    : new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
            }
        });

        return sorted;
    }, [acceptances, sortAcceptances, searchTerm, onlyPending, onlyDates, pendingRows, activeScope, reason]);

    const getSortIconProposal = (key: SortKeyProposal) => {
        if (sortProposals.key !== key) return <ArrowUpDown className="w-4 h-4 opacity-30" />;
        return sortProposals.direction === 'asc' ? <ArrowUp className="w-4 h-4 text-brand-coral" /> : <ArrowDown className="w-4 h-4 text-brand-coral" />;
    };

    const getSortIconAcceptance = (key: SortKeyAcceptance) => {
        if (sortAcceptances.key !== key) return <ArrowUpDown className="w-4 h-4 opacity-30" />;
        return sortAcceptances.direction === 'asc' ? <ArrowUp className="w-4 h-4 text-brand-coral" /> : <ArrowDown className="w-4 h-4 text-brand-coral" />;
    };

    const periodCount = acceptances.filter(row => periodWarnings(row).length > 0).length;
    const pendingFinancialReviewCount = pendingRows.length;
    const pendingBlockedFinancialReviewCount = pendingRows.filter(row => (getAcceptanceNonRecurringTotal(row) ?? 0) > 0).length;

    if (!contracts) return (
        <div className="space-y-8">
            {signing && <ContractSigning staff proposal={signing} close={()=>{setSigning(null);void fetchData();}} />}
            <PageHeading section="Comercial" title="Propostas" description={<>Propostas em negociação. <Link className="underline" to="/contracts">Ver contratos aceitos</Link></>}>
                <label className="c4-search">
                    <Search size={17} />
                    <input type="search" aria-label="Buscar propostas" placeholder="Buscar propostas"
                        value={searchTerm} onChange={e => filter(e.target.value)} />
                </label>
                {canCreate && (
                    <button className="c4-primary" onClick={() => navigate('/proposals/new')}>
                        <Plus size={17} />Nova Proposta
                    </button>
                )}
            </PageHeading>

            {!loading && !proposalError && <p className="text-sm">{filteredProposals.length} de {proposals.length} {proposals.length === 1 ? 'proposta' : 'propostas'}
                {searchTerm && <button className="ml-3 underline" onClick={() => filter('')}>Limpar busca</button>}
            </p>}
            <div className="mb-12 bg-white dark:bg-neutral-900 rounded-c4 border border-neutral-200 dark:border-neutral-800 shadow-sm overflow-hidden transition-colors">
                {loading ? (
                    <div className="p-8 text-center text-neutral-400">Carregando propostas...</div>
                ) : proposalError ? (
                    <p className="p-6" role="alert">Não foi possível consultar as propostas.
                        <button className="ml-2 underline" onClick={fetchData}>Tentar novamente</button>
                    </p>
                ) : searchTerm && !filteredProposals.length ? (
                    <p className="p-6">Nenhuma proposta corresponde à busca.</p>
                ) : proposals.length === 0 ? (
                    <div className="p-12 text-center text-neutral-400">
                        {canCreate && <Plus className="w-12 h-12 mb-4 mx-auto opacity-20" />}
                        <p className="mb-4">Nenhuma proposta em negociação.</p>
                        {canCreate && (
                            <button
                                onClick={() => navigate('/proposals/new')}
                                className="text-brand-coral font-bold hover:underline"
                            >
                                Criar minha primeira proposta
                            </button>
                        )}
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="c4-records w-full text-left border-collapse">
                            <thead>
                                <tr className="bg-neutral-50 dark:bg-neutral-950/50 border-b border-neutral-100 dark:border-neutral-800 text-xs text-neutral-400 uppercase tracking-wider">
                                    <th
                                        className="p-5 font-bold cursor-pointer hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors group"
                                    >
                                        <button className="flex items-center gap-2" onClick={() => handleSortProposals('created_at')}>
                                            Data
                                            {getSortIconProposal('created_at')}
                                        </button>
                                    </th>
                                    <th
                                        className="p-5 font-bold cursor-pointer hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors group"
                                    >
                                        <button className="flex items-center gap-2" onClick={() => handleSortProposals('company_name')}>
                                            Empresa
                                            {getSortIconProposal('company_name')}
                                        </button>
                                    </th>
                                    <th
                                        className="p-5 font-bold cursor-pointer hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors group"
                                    >
                                        <button className="flex items-center gap-2" onClick={() => handleSortProposals('responsible_name')}>
                                            Responsável
                                            {getSortIconProposal('responsible_name')}
                                        </button>
                                    </th>
                                    <th className="p-5 font-bold">Ações</th>
                                    {canManageFinancialReview && <th className="p-5 font-bold text-right">Gestão</th>}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800 text-sm text-neutral-600 dark:text-neutral-300">
                                {filteredProposals
                                    .map((proposal) => (
                                        <tr key={proposal.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors">
                                            <td data-label="Data" className="p-5">
                                                <div className="flex items-center gap-2">
                                                    <Calendar className="w-4 h-4 text-neutral-300 dark:text-neutral-600" />
                                                    <span className="font-medium text-neutral-700 dark:text-neutral-200">
                                                        {new Date(proposal.created_at).toLocaleDateString('pt-BR')}
                                                    </span>
                                                </div>
                                            </td>
                                            <td data-label="Empresa" className="p-5">
                                                <div className="flex items-center gap-2">
                                                    <Building className="w-4 h-4 text-neutral-300 dark:text-neutral-600" />
                                                    <span className="font-bold text-neutral-900 dark:text-white">{proposal.company_name}</span>
                                                </div>
                                            </td>
                                            <td data-label="Responsável" className="p-5">
                                                <div className="flex items-center gap-2">
                                                    <Users className="w-4 h-4 text-neutral-300 dark:text-neutral-600" />
                                                    <span>{proposal.responsible_name}</span>
                                                </div>
                                            </td>
                                            <td data-label="Ações" className="p-5">
                                                <div className="flex items-center gap-3">
                                                    {canManageFinancialReview && <button disabled={acceptanceState !== 'ready'} onClick={()=>setSigning(proposal)} className="font-bold hover:underline">Assinatura</button>}
                                                    <button
                                                        onClick={() => copyLink(proposal.slug)}
                                                        className="text-neutral-400 hover:text-brand-coral p-2 rounded-lg hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors"
                                                        title="Copiar Link"
                                                    >
                                                        <LinkIcon className="inline w-4 h-4" /> Copiar link
                                                    </button>
                                                    <a
                                                        href={`/p/${proposal.slug}`}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="text-xs font-bold text-brand-coral flex items-center gap-1 hover:underline"
                                                    >
                                                        Visualizar <ExternalLink className="w-3 h-3" />
                                                    </a>
                                                </div>
                                            </td>
                                            {canManageFinancialReview && <td data-label="Gestão" className="p-5 text-right">
                                                <details className="text-sm">
                                                    <summary className="cursor-pointer py-2">Mais opções</summary>
                                                    <button
                                                    onClick={() => handleDeleteProposal(proposal)}
                                                    disabled={acceptanceState !== 'ready'}
                                                    className="text-neutral-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 p-2 rounded-lg transition-all"
                                                    title="Excluir Proposta"
                                                >
                                                    <Trash2 className="inline w-4 h-4" /> Excluir proposta
                                                </button>
                                                </details>
                                            </td>}
                                        </tr>
                                    ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

        </div>
    );

    return (
        <div className="space-y-4">
            <PageHeading section="Comercial" title="Contratos">
                <label className="c4-search">
                    <Search size={17} />
                    <input type="search" aria-label="Buscar contratos" placeholder="Empresa, cliente ou nº"
                        value={searchTerm} onChange={e => filter(e.target.value)} />
                </label>
                {params.get('from') === 'finance' && <Link className="c4-secondary"
                    to={`/commercial-dashboard?${returnPeriod}`}>Voltar ao Financeiro</Link>}
            </PageHeading>
            {acceptanceState === 'ready' && <div className="flex flex-wrap gap-3 text-sm">
                <span>{filteredAcceptances.length} de {acceptances.length} {acceptances.length === 1 ? 'contrato' : 'contratos'}</span>
                {reason && activeScope && <strong role="status">{month} · {activeScope.warning}</strong>}
                {(reason || searchTerm || onlyDates || onlyPending) &&
                    <button className="font-semibold underline" onClick={() => filter('', false, false, true)}>Limpar filtros</button>}
                <button className="font-semibold underline" onClick={fetchAcceptances}>Atualizar contratos</button>
            </div>}

            {reviewReceipt && <p role="status" className="text-sm font-semibold">{reviewReceipt}</p>}
            {acceptanceState === 'unavailable' && (
                <div role="alert" className="rounded-c4 border border-amber-300 p-4 text-sm">
                    Contratos e revisões financeiras indisponíveis.
                    {lastRead && ` Exibindo a última consulta de ${lastRead.toLocaleString('pt-BR')}.`}
                    <button className="ml-3 font-semibold underline" onClick={fetchAcceptances}>Tentar novamente</button>
                </div>
            )}
            {acceptanceState === 'ready' && (pendingFinancialReviewCount > 0 || onlyPending || periodCount > 0 || onlyDates) && (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-c4 border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/20 dark:text-amber-200">
                    <span className="font-bold">Revisões financeiras pendentes{pendingYear && ` em ${pendingYear}`} · {pendingFinancialReviewCount}</span>
                    <button className="font-semibold underline underline-offset-4" aria-pressed={onlyPending}
                        onClick={() => filter('', !onlyPending, false)}>
                        {onlyPending ? 'Ver todos os contratos' : 'Ver pendências'}
                    </button>
                    <button className="font-semibold underline underline-offset-4" aria-pressed={onlyDates}
                        onClick={() => filter('', false, !onlyDates)}>
                        {onlyDates ? 'Limpar filtro de datas' : `Conferir vigências (${periodCount})`}
                    </button>
                    <p className="w-full">A revisão verifica valores. A vigência verifica datas, inclusive em contratos já revisados.</p>
                    {pendingBlockedFinancialReviewCount > 0 && (
                        <span className="w-full">
                            {pendingBlockedFinancialReviewCount} com receita não recorrente bloqueada na projeção.
                        </span>
                    )}
                </div>
            )}

            <div className="bg-white dark:bg-neutral-900 rounded-c4 border border-neutral-200 dark:border-neutral-800 shadow-sm overflow-hidden transition-colors">
                {acceptanceState === 'loading' ? (
                    <div className="p-8 text-center text-neutral-400">Carregando contratos...</div>
                ) : acceptanceState === 'unavailable' && !filteredAcceptances.length ? null : filteredAcceptances.length === 0 ? (
                    <div className="p-8 text-center text-neutral-400">{reason || onlyPending || onlyDates || searchTerm ? 'Nenhum contrato corresponde aos filtros.' : 'Nenhum aceite registrado ainda.'}</div>
                ) : (
                    <fieldset className="min-w-0 divide-y dark:divide-neutral-700" disabled={acceptanceState !== 'ready'}>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-xs font-semibold">
                            <span className="text-[var(--muted)]">Ordenar por</span>
                            {([['timestamp','Data'],['name','Cliente'],['company_name','Empresa'],
                               ['expiration_date','Validade'],['status','Status']] as const).map(([key, label]) => (
                                <button key={key} className="flex items-center gap-1" onClick={() => handleSortAcceptances(key)}>
                                    {label}{getSortIconAcceptance(key)}
                                </button>
                            ))}
                        </div>
                        {filteredAcceptances.map(acc => {
                            const financial = getFinancialReviewPresentation(acc);
                            const pending = isFinancialReviewPending(acc);
                            const signed = !!acc.contract_snapshot?.signature;
                            const warnings = periodWarnings(acc);
                            return <article key={acc.id} aria-label={`Contrato #${acc.id} · ${acc.company_name}`}
                                className="grid gap-3 p-4 text-sm [overflow-wrap:anywhere]">
                                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 items-start">
                                    <div className="min-w-0">
                                        <p className="font-semibold text-xs">Contrato #{acc.id}</p>
                                        <h2 className="text-lg font-bold">{getCompanyDisplayName(acc.company_name, acc.company_alias)}</h2>
                                        <p>{acc.name}</p>
                                        <p className="text-xs mt-1">{acc.status} · {acc.expiration_date
                                            ? 'Até ' + acc.expiration_date.split('-').reverse().join('/') : 'Sem data final'}</p>
                                    </div>
                                    <div className="grid justify-items-start gap-2">
                                        <span className={`rounded-lg border px-2 py-1 text-xs font-bold ${financial.tone}`}>{warnings.length && !pending ? 'Revisão registrada · conferir datas' : financial.label}</span>
                                        {warnings.length > 0 && <div className="text-sm text-amber-900 dark:text-amber-200">
                                            {warnings.map(w=><p key={w}>{w}</p>)}
                                            <p>Confira a via do contrato antes de editar. Ajuste o início em Revisão financeira e o término em Cadastro e vigência.</p>
                                        </div>}
                                        <span className="text-xs">{financial.detail}</span>
                                        {canManageFinancialReview
                                            ? <button className={pending ? 'c4-primary' : 'c4-secondary'} onClick={() => openFinancialReview(acc)}>
                                                {pending ? 'Revisar financeiro' : 'Editar revisão'}
                                            </button>
                                            : pending && <span>Aguardando gestor ou administrador</span>}
                                    </div>
                                    <div className="flex flex-wrap gap-3 text-sm">
                                        <a href={`/contracts/${acc.id}`} target="_blank" rel="noopener noreferrer"
                                            className="underline">Ver contrato #{acc.id}</a>
                                        {canPreview && <a href={`/client/preview/${acc.id}`} className="underline"
                                            target="_blank" rel="noopener noreferrer">Visualizar como cliente</a>}
                                    </div>
                                </div>
                                <details>
                                    <summary className="cursor-pointer font-semibold">Cadastro e vigência</summary>
                                    <div className="grid sm:grid-cols-2 gap-4 pt-3">
                                        <div className="space-y-2">
                                            <p>Aceite em {new Date(acc.timestamp).toLocaleString('pt-BR')}</p>
                                            <p>{acc.company_name} · {acc.cnpj || 'CNPJ não informado'}</p>
                                            <p>{acc.email || 'E-mail não informado'}</p>
                                            {signed ? <p>Cadastro da via assinada em leitura.</p>
                                                : <button className="c4-secondary" onClick={() => setRegistration(acc)}>Editar cadastro</button>}
                                        </div>
                                        <ContractPeriod key={[acc.id,acc.status,acc.expiration_date,acc.billing_start_date].join('/')}
                                            row={acc} canEdit={canManageFinancialReview} refresh={fetchAcceptances} />
                                    </div>
                                    {canManageFinancialReview && acc.proposal_id === null && acc.contract_snapshot === null && acc.contract_projects === null &&
                                        <button className="mt-4 text-red-700 dark:text-red-300 underline" onClick={() => handleDeleteAcceptance(acc)}>
                                            Excluir contrato #{acc.id}
                                        </button>}
                                </details>
                            </article>;
                        })}
                    </fieldset>
                )}
            </div>
            {registration && <ContractRegistration row={registration} close={() => setRegistration(null)}
                saved={fields => {
                    setAcceptances(rows => rows.map(row => row.id === registration.id ? { ...row, ...fields } : row));
                    setReviewReceipt(`Cadastro do contrato #${registration.id} atualizado.`);
                    setRegistration(null);
                }} />}

            <FinancialReviewModal
                isOpen={!!reviewSummary}
                acceptance={reviewSummary}
                isSaving={isSavingFinancialReview}
                onClose={() => { if (!isSavingFinancialReview) setFinancialReviewAcceptance(null); }}
                onSave={handleSaveFinancialReview}
            />
        </div>
    );
};

export default function Proposals({ contracts = false }: { contracts?: boolean }) {
    const { profileId, userRole } = useUserRole();
    return <ProposalList contracts={contracts} key={`${profileId}:${userRole}:${contracts}`} />;
}
