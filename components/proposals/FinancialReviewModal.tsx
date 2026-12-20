import { ProjectDialog } from '../projects/ProjectDialog';
import { businessDate } from '../../lib/commercialConditions';
import React, { useLayoutEffect, useMemo, useState } from 'react';
import { Calendar, Plus, Trash2, X } from 'lucide-react';

export type FinancialReviewMode = 'no_non_recurring' | 'single_payment' | 'installments';

export interface FinancialReviewInstallment {
    id?: number;
    label?: string | null;
    amount: number;
    expected_date: string;
}

export interface FinancialReviewInstallmentInput {
    label: string;
    amount: string;
    expected_date: string;
}

export interface FinancialReviewAcceptanceSummary {
    id: number;
    companyDisplayName: string;
    acceptedAt: string;
    billingStartDate?: string | null;
    earliestBillingDate?: string;
    signedSchedule?: string[];
    monthlyFee: number | null;
    nonRecurringTotal: number | null;
    financialReviewMode?: string | null;
    installments: FinancialReviewInstallment[];
}

interface FinancialReviewModalProps {
    isOpen: boolean;
    acceptance: FinancialReviewAcceptanceSummary | null;
    isSaving: boolean;
    onClose: () => void;
    onSave: (
        mode: FinancialReviewMode,
        installments: FinancialReviewInstallmentInput[],
        billingStartDate: string,
        monthlyFee: number,
        nonRecurringTotal: number
    ) => Promise<void> | void;
}

const formatCurrency = (value: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value || 0);

function acceptanceDay(value:string) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    return Number.isFinite(Date.parse(value)) ? businessDate(new Date(value)) : '';
}
const amountField = (value:number|null) => value == null ? '' : value.toFixed(2);
const toAmountInputValue = (value: number) => {
    if (!Number.isFinite(value) || value <= 0) return '';
    return value.toFixed(2);
};

const buildDefaultSinglePayment = (total: number): FinancialReviewInstallmentInput[] => [
    {
        label: 'Pagamento único',
        amount: toAmountInputValue(total),
        expected_date: '',
    },
];

const buildDefaultSplitInstallments = (total: number): FinancialReviewInstallmentInput[] => {
    const firstHalf = Math.round((total / 2) * 100) / 100;
    const secondHalf = Math.round((total - firstHalf) * 100) / 100;

    return [
        { label: '', amount: toAmountInputValue(firstHalf), expected_date: '' },
        { label: '', amount: toAmountInputValue(secondHalf), expected_date: '' },
    ];
};

const mapExistingInstallments = (
    installments: FinancialReviewInstallment[]
): FinancialReviewInstallmentInput[] => installments.map((installment) => ({
    label: installment.label || '',
    amount: toAmountInputValue(Number(installment.amount) || 0),
    expected_date: installment.expected_date || '',
}));

const FinancialReviewModal: React.FC<FinancialReviewModalProps> = ({
    isOpen,
    acceptance,
    isSaving,
    onClose,
    onSave,
}) => {
    const [previous, setPrevious] = useState<{
        mode: FinancialReviewMode;
        total: string;
        installments: FinancialReviewInstallmentInput[];
    } | null>(null);
    const [dirty, setDirty] = useState(false);
    const [mode, setMode] = useState<FinancialReviewMode>('no_non_recurring');
    const [installments, setInstallments] = useState<FinancialReviewInstallmentInput[]>([]);
    const [billingStartDate, setBillingStartDate] = useState('');
    const [monthlyFeeInput, setMonthlyFeeInput] = useState('');
    const [nonRecurringTotalInput, setNonRecurringTotalInput] = useState('');

    useLayoutEffect(() => {
        if (!isOpen || !acceptance) return;

        setPrevious(null);
        setDirty(false);
        setMonthlyFeeInput(amountField(acceptance.monthlyFee));
        setNonRecurringTotalInput(amountField(acceptance.nonRecurringTotal));

        const hasNonRecurring = (acceptance.nonRecurringTotal ?? 0) > 0.01;
        const nextMode = hasNonRecurring
            ? ((acceptance.financialReviewMode as FinancialReviewMode | null) || 'single_payment')
            : 'no_non_recurring';

        setMode(nextMode);

        if (nextMode === 'no_non_recurring') {
            setInstallments([]);
            return;
        }

        if (acceptance.installments.length > 0) {
            setInstallments(mapExistingInstallments(acceptance.installments));
            return;
        }

        setInstallments(
            nextMode === 'single_payment'
                ? buildDefaultSinglePayment(acceptance.nonRecurringTotal ?? 0)
                : buildDefaultSplitInstallments(acceptance.nonRecurringTotal ?? 0)
        );
    }, [acceptance, isOpen]);

    useLayoutEffect(() => {
        if (!isOpen || !acceptance) return;
        setBillingStartDate(acceptance.billingStartDate || '');
    }, [acceptance, isOpen]);

    const reviewedMonthlyFee = useMemo(() => Number(monthlyFeeInput) || 0, [monthlyFeeInput]);
    const reviewedNonRecurringTotal = useMemo(() => Number(nonRecurringTotalInput) || 0, [nonRecurringTotalInput]);

    const allocatedTotal = useMemo(() => (
        installments.reduce((sum, installment) => sum + (Number(installment.amount) || 0), 0)
    ), [installments]);
    const singlePaymentAmount = Number(installments[0]?.amount) || 0;
    const singlePaymentRemaining = Math.max(0, reviewedNonRecurringTotal - singlePaymentAmount);

    const validationMessage = useMemo(() => {
        if (!acceptance) return 'Nenhum aceite selecionado.';

        if (!monthlyFeeInput.trim() || !nonRecurringTotalInput.trim())
            return 'Informe os dois valores. Digite 0 apenas se não houver cobrança desse tipo.';
        if ([monthlyFeeInput, nonRecurringTotalInput].some(v => !/^\d+(?:\.\d{1,2})?$/.test(v) || !Number.isFinite(Number(v))))
            return 'Confira os valores. Use até duas casas decimais.';
        if (reviewedNonRecurringTotal === 0.01) return 'A cobrança pontual deve ser zero ou superar um centavo.';
        if (mode === 'no_non_recurring' && reviewedNonRecurringTotal > 0)
            return 'Escolha a forma de pagamento do valor pontual ou informe zero para removê-lo.';
        const hasNonRecurring = reviewedNonRecurringTotal > 0.01;
        const hasRecurringMonthly = reviewedMonthlyFee > 0;

        if (hasRecurringMonthly && acceptance.earliestBillingDate && billingStartDate < acceptance.earliestBillingDate) {
            return 'Confirme por escrito o calendário com o cliente. O início não pode ser anterior à última assinatura.';
        }
        if (hasRecurringMonthly && !billingStartDate) {
            return 'Informe a data de início da cobrança recorrente.';
        }

        if (mode === 'no_non_recurring') {
            return null;
        }

        if (!hasNonRecurring) {
            return 'Para remover a cobrança pontual, escolha Somente mensalidade recorrente.';
        }

        if (mode === 'single_payment' && installments.length !== 1) {
            return 'Pagamento único exige exatamente 1 parcela.';
        }

        if (mode === 'installments' && installments.length < 2) {
            return 'Parcelado exige pelo menos 2 parcelas.';
        }

        if (installments.some((installment) => !installment.expected_date)) {
            return 'Todas as parcelas precisam de data prevista.';
        }

        if (installments.some((installment) => (Number(installment.amount) || 0) <= 0)) {
            return 'Todas as parcelas precisam ter valor maior que zero.';
        }

        if (Math.round(allocatedTotal * 100) !== Math.round(reviewedNonRecurringTotal * 100)) {
            return 'A soma das parcelas deve ser igual ao valor não recorrente.';
        }

        return null;
    }, [acceptance, monthlyFeeInput, nonRecurringTotalInput, allocatedTotal, billingStartDate, installments, mode, reviewedMonthlyFee, reviewedNonRecurringTotal]);

    const canSave = !validationMessage && !isSaving;
    const disableRecurringModes = reviewedNonRecurringTotal <= 0.01;
    const hasDetectedNonRecurring = reviewedNonRecurringTotal > 0.01;

    if (!isOpen || !acceptance) return null;

    function close() {
        if (!isSaving && (!dirty || window.confirm('Descartar as alterações da revisão financeira?'))) onClose();
    }
    const rememberSchedule = () => {
        setPrevious({mode, total: nonRecurringTotalInput, installments});
        setDirty(true);
    };
    const applyMode = (nextMode: FinancialReviewMode) => {
        if (nextMode === mode) return;
        if (installments.length && !window.confirm(nextMode === 'no_non_recurring'
            ? 'Remover o cronograma atual da revisão? O contrato só muda ao salvar.'
            : 'Substituir as parcelas, descrições e datas atuais por um novo cronograma?')) return;
        rememberSchedule();
        setMode(nextMode);
        setInstallments(nextMode === 'no_non_recurring' ? []
            : nextMode === 'single_payment' ? buildDefaultSinglePayment(reviewedNonRecurringTotal)
                : buildDefaultSplitInstallments(reviewedNonRecurringTotal));
    };

    const updateInstallment = (index: number, field: keyof FinancialReviewInstallmentInput, value: string) => {
        setInstallments((current) => current.map((installment, currentIndex) => (
            currentIndex === index
                ? { ...installment, [field]: value }
                : installment
        )));
    };

    const addInstallment = () => {
        rememberSchedule();
        setInstallments((current) => [...current, { label: '', amount: '', expected_date: '' }]);
    };

    const convertSinglePaymentToTwoInstallments = () => {
        const firstInstallment = installments[0];
        const firstAmount = Number(firstInstallment?.amount) || 0;
        const remainingAmount = Math.max(0, reviewedNonRecurringTotal - firstAmount);

        rememberSchedule();
        setMode('installments');
        setInstallments([
            {
                label: firstInstallment?.label || 'Parcela 1',
                amount: toAmountInputValue(firstAmount),
                expected_date: firstInstallment?.expected_date || '',
            },
            {
                label: 'Parcela 2',
                amount: toAmountInputValue(remainingAmount),
                expected_date: '',
            },
        ]);
    };

    const removeInstallment = (index: number) => {
        rememberSchedule();
        setInstallments((current) => current.filter((_, currentIndex) => currentIndex !== index));
    };

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();
        if (!canSave) return;
        const removed = [
            acceptance.monthlyFee !== 0 && reviewedMonthlyFee === 0 ? 'mensalidade' : '',
            acceptance.nonRecurringTotal !== 0 && reviewedNonRecurringTotal === 0 ? 'valor pontual' : '',
        ].filter(Boolean);
        if (removed.length && !window.confirm('Confirmar zero para ' + removed.join(' e ') + '? Confira o contrato antes de salvar.')) return;
        await onSave(mode, installments, billingStartDate, reviewedMonthlyFee, reviewedNonRecurringTotal);
    };

    return (
        <ProjectDialog label="Revisão financeira" close={close}
            className="w-[calc(100%-2rem)] max-w-4xl max-h-[92dvh] overflow-y-auto overscroll-contain bg-white dark:bg-neutral-900">
                <div className="flex items-center justify-between px-6 py-4 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950">
                    <div>
                        <h2 id="financial-review-title" className="text-xl font-bold text-neutral-900 dark:text-white">Revisão financeira</h2>
                        <p className="text-sm text-neutral-600 dark:text-neutral-300">
                            Ajuste os valores, o início da recorrência e o cronograma de cobrança.
                        </p>
                    </div>
                    <button
                        type="button"
                        aria-label="Fechar revisão financeira"
                        data-cancel disabled={isSaving} onClick={close}
                        className="text-neutral-600 dark:text-neutral-300 hover:text-neutral-700 dark:hover:text-neutral-200 transition-colors"
                    >
                        <X size={22} />
                    </button>
                </div>

                <form onSubmit={handleSubmit} onChange={()=>setDirty(true)}>
                    <fieldset disabled={isSaving} className="p-6 space-y-6 min-w-0">
                    <div className="grid gap-4 md:grid-cols-3">
                        <div className="rounded-c4 border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 p-4">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-300">Empresa</span>
                            <p className="mt-2 text-base font-bold text-neutral-900 dark:text-white">{acceptance.companyDisplayName}</p>
                        </div>
                        <div className="rounded-c4 border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 p-4">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-300">Recorrente mensal</span>
                            <p className="mt-2 text-base font-bold text-emerald-800 dark:text-emerald-400">{monthlyFeeInput ? formatCurrency(reviewedMonthlyFee) : 'A informar'}</p>
                        </div>
                        <div className="rounded-c4 border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 p-4">
                            <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-600 dark:text-neutral-300">Valor pontual</span>
                            <p className="mt-2 text-base font-bold text-blue-800 dark:text-blue-400">{nonRecurringTotalInput ? formatCurrency(reviewedNonRecurringTotal) : 'A informar'}</p>
                            <div className="mt-2 flex items-center gap-1 text-[11px] text-neutral-600 dark:text-neutral-300">
                                <Calendar size={12} />
                                <span>Aceite em {acceptanceDay(acceptance.acceptedAt).split('-').reverse().join('/') || 'data a conferir'}</span>
                            </div>
                        </div>
                    </div>

                    <div className="grid gap-4 md:grid-cols-2">
                        <div className="rounded-c4 border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 p-4">
                            <p className="text-sm font-bold text-neutral-900 dark:text-white">Mensalidade recorrente</p>
                            <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-300">
                                Ajuste o valor mensal que deve entrar no MRR.
                            </p>
                            <input
                                type="number"
                                min="0"
                                step="0.01"
                                required aria-label="Mensalidade recorrente" value={monthlyFeeInput}
                                onChange={(event) => setMonthlyFeeInput(event.target.value)}
                                placeholder="0,00"
                                className="mt-3 w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 py-2 text-sm text-neutral-900 dark:text-white outline-none focus:border-brand-coral transition-colors"
                            />
                        </div>
                        <div className="rounded-c4 border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 p-4">
                            <p className="text-sm font-bold text-neutral-900 dark:text-white">Valor pontual total</p>
                            <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-300">
                                Informe o total avulso. Confira o vencimento no acordo antes de preencher a data.
                            </p>
                            <input
                                type="number"
                                min="0"
                                step="0.01"
                                required aria-label="Valor pontual total" value={nonRecurringTotalInput}
                                onChange={(event) => setNonRecurringTotalInput(event.target.value)}
                                placeholder="0,00"
                                className="mt-3 w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 py-2 text-sm text-neutral-900 dark:text-white outline-none focus:border-brand-coral transition-colors"
                            />
                        </div>
                    </div>

                    {!!acceptance.signedSchedule?.length && <div className="p-4 rounded-xl border text-sm">
                        <p className="font-bold mb-2">Vencimentos do contrato assinado</p>
                        {acceptance.earliestBillingDate && !acceptance.billingStartDate &&
                            <p className="font-bold">Calendário a reconfirmar com o cliente. Registre o novo acordo por escrito, sem mora retroativa.</p>}
                        {acceptance.signedSchedule.map(line=><p key={line}>{line}</p>)}
                        <p className="mt-2">A revisão financeira não altera o documento assinado.</p>
                    </div>}
                    {reviewedMonthlyFee > 0 && (
                        <div className="rounded-c4 border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 p-4">
                            <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
                                <div>
                                    <p className="text-sm font-bold text-neutral-900 dark:text-white">Início da cobrança recorrente</p>
                                    <p className="text-xs text-neutral-600 dark:text-neutral-300">
                                        Confira a primeira cobrança no documento assinado ou no acordo registrado. A data de aceite pode ser diferente.
                                    </p>
                                </div>
                                <div className="w-full md:w-64">
                                    <input
                                        type="date"
                                        aria-label="Início da cobrança recorrente" required min={acceptance.earliestBillingDate}
                                        value={billingStartDate}
                                        onChange={(event) => setBillingStartDate(event.target.value)}
                                        className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 py-2 text-sm text-neutral-900 dark:text-white outline-none focus:border-brand-coral transition-colors"
                                    />
                                </div>
                            </div>
                        </div>
                    )}

                    <div className="grid gap-3 md:grid-cols-3">
                        <button
                            type="button"
                            aria-pressed={mode === 'no_non_recurring'} onClick={() => applyMode('no_non_recurring')}
                            className={`rounded-c4 border px-4 py-4 text-left transition-all ${mode === 'no_non_recurring'
                                ? 'border-brand-coral bg-red-50 dark:bg-red-950/20 shadow-sm'
                                : 'border-neutral-200 dark:border-neutral-800 hover:border-brand-coral/50'
                                }`}
                        >
                            <span className="block text-sm font-bold text-neutral-900 dark:text-white">Somente mensalidade recorrente</span>
                            <span className="mt-1 block text-xs text-neutral-600 dark:text-neutral-300">
                                Use quando não houver valor pontual ou quando o setup detectado estiver incorreto.
                            </span>
                        </button>

                        <button
                            type="button"
                            aria-pressed={mode === 'single_payment'} onClick={() => applyMode('single_payment')}
                            disabled={disableRecurringModes}
                            className={`rounded-c4 border px-4 py-4 text-left transition-all disabled:opacity-40 disabled:cursor-not-allowed ${mode === 'single_payment'
                                ? 'border-brand-coral bg-red-50 dark:bg-red-950/20 shadow-sm'
                                : 'border-neutral-200 dark:border-neutral-800 hover:border-brand-coral/50'
                                }`}
                        >
                            <span className="block text-sm font-bold text-neutral-900 dark:text-white">Valor pontual em 1 parcela</span>
                            <span className="mt-1 block text-xs text-neutral-600 dark:text-neutral-300">
                                Lance o valor pontual inteiro em uma data definida pelo gestor.
                            </span>
                        </button>

                        <button
                            type="button"
                            aria-pressed={mode === 'installments'} onClick={() => applyMode('installments')}
                            disabled={disableRecurringModes}
                            className={`rounded-c4 border px-4 py-4 text-left transition-all disabled:opacity-40 disabled:cursor-not-allowed ${mode === 'installments'
                                ? 'border-brand-coral bg-red-50 dark:bg-red-950/20 shadow-sm'
                                : 'border-neutral-200 dark:border-neutral-800 hover:border-brand-coral/50'
                                }`}
                        >
                            <span className="block text-sm font-bold text-neutral-900 dark:text-white">Valor pontual parcelado</span>
                            <span className="mt-1 block text-xs text-neutral-600 dark:text-neutral-300">
                                Cadastre valor e data exata de cada recebimento.
                            </span>
                        </button>
                    </div>

                    {previous && <div className="flex flex-wrap gap-3 items-center text-sm">
                        <span role="status">Cronograma alterado nesta revisão.</span>
                        <button type="button" className="min-h-11 underline font-semibold" onClick={() => {
                            setMode(previous.mode);
                            setNonRecurringTotalInput(previous.total);
                            setInstallments(previous.installments);
                            setPrevious(null);
                        }}>Desfazer alteração do cronograma</button>
                    </div>}

                    {disableRecurringModes && (
                        <div className="rounded-c4 border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 px-4 py-3 text-xs text-neutral-600 dark:text-neutral-300">
                            Informe um valor pontual maior que zero para liberar pagamento único ou parcelado.
                        </div>
                    )}

                    {mode === 'no_non_recurring' && hasDetectedNonRecurring && (
                        <div className="rounded-c4 border border-amber-300/40 bg-amber-50/70 px-4 py-3 text-sm text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/20 dark:text-amber-200">
                            Para manter o valor pontual, selecione pagamento único ou parcelado.
                        </div>
                    )}

                    {mode !== 'no_non_recurring' && (
                        <div className="rounded-c4 border border-neutral-200 dark:border-neutral-800 overflow-hidden">
                            <div className="flex items-center justify-between px-4 py-3 bg-neutral-50 dark:bg-neutral-950 border-b border-neutral-200 dark:border-neutral-800">
                                <div>
                                    <p className="text-sm font-bold text-neutral-900 dark:text-white">
                                        {mode === 'single_payment' ? 'Recebimento único' : 'Cronograma de recebimento'}
                                    </p>
                                    <p className="text-xs text-neutral-600 dark:text-neutral-300">
                                        O total do valor pontual precisa fechar em {formatCurrency(reviewedNonRecurringTotal)}.
                                    </p>
                                </div>
                                {mode === 'installments' && (
                                    <button
                                        type="button"
                                        onClick={addInstallment}
                                        className="inline-flex items-center gap-2 rounded-lg border border-neutral-200 dark:border-neutral-700 px-3 py-2 text-xs font-bold text-neutral-700 dark:text-neutral-200 hover:border-brand-coral hover:text-brand-coral transition-colors"
                                    >
                                        <Plus size={14} />
                                        Adicionar parcela
                                    </button>
                                )}
                            </div>

                            <div className="space-y-3 p-4">
                                {installments.map((installment, index) => (
                                    <div key={`${mode}-${index}`} className="grid gap-3 md:grid-cols-[1.4fr_0.9fr_0.9fr_auto]">
                                        <input
                                            type="text"
                                            aria-label={`Descrição da parcela ${index+1}`} value={installment.label}
                                            onChange={(event) => updateInstallment(index, 'label', event.target.value)}
                                            placeholder={mode === 'single_payment' ? 'Recebimento único' : `Parcela ${index + 1}`}
                                            className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 py-2 text-sm text-neutral-900 dark:text-white outline-none focus:border-brand-coral transition-colors"
                                        />
                                        <input
                                            type="number"
                                            min="0"
                                            step="0.01"
                                            aria-label={`Valor da parcela ${index+1}`} value={installment.amount}
                                            onChange={(event) => updateInstallment(index, 'amount', event.target.value)}
                                            placeholder="0,00"
                                            className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 py-2 text-sm text-neutral-900 dark:text-white outline-none focus:border-brand-coral transition-colors"
                                        />
                                        <input
                                            type="date"
                                            aria-label={`Vencimento da parcela ${index+1}`} value={installment.expected_date}
                                            onChange={(event) => updateInstallment(index, 'expected_date', event.target.value)}
                                            className="w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 py-2 text-sm text-neutral-900 dark:text-white outline-none focus:border-brand-coral transition-colors"
                                        />
                                        {mode === 'installments' ? (
                                            <button
                                                type="button"
                                                onClick={() => removeInstallment(index)}
                                                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:text-red-800 dark:text-red-300 hover:border-red-300 transition-colors"
                                                title="Remover parcela"
                                            >
                                                <Trash2 size={16} />
                                            </button>
                                        ) : (
                                            <div />
                                        )}
                                    </div>
                                ))}

                                {mode === 'single_payment' && singlePaymentAmount > 0.01 && singlePaymentRemaining > 0.01 && (
                                    <div className="flex flex-col gap-3 rounded-xl border border-amber-300/40 bg-amber-50/70 p-3 text-sm dark:border-amber-900/60 dark:bg-amber-950/20">
                                        <p className="text-amber-800 dark:text-amber-200">
                                            Ainda faltam {formatCurrency(singlePaymentRemaining)} para fechar o total. Se o cliente vai pagar em mais de uma vez, transforme este lançamento em parcelas.
                                        </p>
                                        <button
                                            type="button"
                                            onClick={convertSinglePaymentToTwoInstallments}
                                            className="inline-flex items-center justify-center rounded-lg border border-amber-400/40 px-3 py-2 text-xs font-bold text-amber-800 transition-colors hover:border-brand-coral hover:text-brand-coral dark:text-amber-200"
                                        >
                                            Transformar em 2 parcelas
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    <div className="flex flex-col gap-2 rounded-c4 border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 p-4">
                        <div className="flex items-center justify-between text-sm">
                            <span className="font-semibold text-neutral-600 dark:text-neutral-300">Total do cronograma</span>
                            <span className="font-bold text-neutral-900 dark:text-white">{formatCurrency(allocatedTotal)}</span>
                        </div>
                        <div className="flex items-center justify-between text-sm">
                            <span className="font-semibold text-neutral-600 dark:text-neutral-300">Valor pontual considerado</span>
                            <span className="font-bold text-neutral-900 dark:text-white">{formatCurrency(reviewedNonRecurringTotal)}</span>
                        </div>
                        {validationMessage ? (
                            <p className="text-xs font-semibold text-red-800 dark:text-red-300">{validationMessage}</p>
                        ) : (
                            <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-400">
                                Confira a mensalidade de {formatCurrency(reviewedMonthlyFee)} e o total pontual de {formatCurrency(reviewedNonRecurringTotal)} antes de salvar.
                            </p>
                        )}
                    </div>

                    <div className="flex gap-3">
                        <button
                            type="button"
                            data-cancel disabled={isSaving} onClick={close}
                            className="flex-1 rounded-c4 bg-neutral-100 dark:bg-neutral-800 px-4 py-3 font-bold text-neutral-600 dark:text-neutral-200 hover:bg-neutral-200 dark:hover:bg-neutral-700 transition-colors"
                        >
                            Cancelar
                        </button>
                        <button
                            type="submit"
                            disabled={!canSave}
                            className="flex-1 rounded-c4 bg-[#b51e30] px-4 py-3 font-bold text-white shadow-lg shadow-brand-coral/20 hover:bg-[#951929] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                            {isSaving ? 'Salvando...' : 'Salvar revisão'}
                        </button>
                    </div>
                    </fieldset>
                </form>
        </ProjectDialog>
    );
};

export default FinancialReviewModal;
