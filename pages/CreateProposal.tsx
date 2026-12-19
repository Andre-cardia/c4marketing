import { servicesList } from '../modules/operacao/public';
import PageHeading from '../components/PageHeading';
import { CommercialFields } from '../components/proposals/CommercialFields';
import { businessDate, emptyConditions, readConditions } from '../lib/commercialConditions';
import PaymentDates from '../components/proposals/PaymentDates';
import { dateError, monthlyDates } from '../lib/paymentDates';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useUserRole } from '../lib/UserRoleContext';
import type { CRMLead } from '../lib/crm';
import { createProposal, crmLeadPath, findProposal, linkProposal, readActiveLead } from '../modules/comercial/public';
import {
    clearComposition, compositionKey, initialProposal, readComposition, saveComposition, type PendingCreation,
} from '../lib/commercialSession';
import { ArrowLeft, Check, DollarSign, Calendar, Target } from 'lucide-react';

import { isRecurringContractService as isRecurringService } from '../lib/contractTerms';
import { getRecurringAmount, getSetupAmount, negotiatedServices, pricingError, renewalError, proposalSchedule, type ProposalService } from '../lib/proposalPricing';
import ProposalSchedule from '../components/proposals/ProposalSchedule';

const isHybridService = (serviceId: string) => serviceId === 'ai_agents';

const getDisplayLabel = (serviceLabel: string, context: 'recurring' | 'setup') => {
    if (serviceLabel !== 'Agentes de IA') return serviceLabel;
    return context === 'recurring' ? 'Agentes de IA (Recorrência)' : 'Agentes de IA (Setup)';
};

const CreateProposal: React.FC = () => {
    const { profileId } = useUserRole();
    const [params] = useSearchParams();
    const ids = params.getAll('lead_id');
    const leadId = ids.length ? ids[0] : null;
    const [origin, setOrigin] = useState<CRMLead | null>();
    const [revision, setRevision] = useState(0);
    const invalid = ids.length > 1 || leadId === '';
    useEffect(() => {
        if (!leadId || invalid) return;
        let active = true;
        setOrigin(undefined);
        readActiveLead(leadId)
            .then(row => { if (active) setOrigin(row?.updated_at ? row : null); })
            .catch(() => { if (active) setOrigin(null); });
        return () => { active = false; };
    }, [leadId, invalid, revision]);
    if (!profileId || invalid || (leadId && origin === null)) return (
        <div className="c4-panel space-y-4 p-5">
            <p role="alert">Não foi possível confirmar uma única oportunidade ativa.</p>
            {!invalid && <button className="c4-secondary" onClick={() => setRevision(r => r+1)}>Tentar novamente</button>}
            <Link className="c4-secondary" to="/crm">Escolher oportunidade</Link>
        </div>
    );
    if (leadId && origin?.id !== leadId) return <p role="status">Conferindo oportunidade…</p>;
    const storageKey = compositionKey(profileId, leadId);
    return <Composition key={storageKey} storageKey={storageKey} profileId={profileId} lead={leadId ? origin : null} />;
};

function Composition({ storageKey, profileId, lead }: { storageKey: string; profileId: string; lead: CRMLead | null }) {
    const navigate = useNavigate();
    const { state } = useLocation();
    const returnPath = lead ? crmLeadPath(lead.id) : '/proposals';
    const [saved] = useState(() => readComposition(storageKey));
    const [loading, setLoading] = useState(false);
    const [notice, setNotice] = useState('');
    const [pending, setPending] = useState<PendingCreation | undefined>(saved.pending);
    const [retrySlug, setRetrySlug] = useState(saved.draft?.retrySlug);
    const [stored, setStored] = useState(true);
    const [newProposal, setNewProposal] = useState(() => saved.draft?.proposal ?? initialProposal(lead));
    const [conditions, setConditions] = useState(() => saved.draft?.conditions ?? emptyConditions());
    const [dates, setDates] = useState<string[]>(() => saved.draft?.dates ?? []);
    const active = useRef(false);
    useLayoutEffect(() => {
        active.current = true;
        return () => { active.current = false; };
    }, []);
    const dirty = dates.length > 0 || JSON.stringify(newProposal) !== JSON.stringify(initialProposal(lead))
        || JSON.stringify(conditions) !== JSON.stringify(emptyConditions());

    // Salvar na própria aba também cobre o menu lateral e a navegação pelo histórico.
    useLayoutEffect(() => {
        if (pending) return;
        if (dirty) setStored(saveComposition(storageKey, { proposal: newProposal, conditions, dates, retrySlug }));
        else clearComposition(storageKey);
    }, [dirty, storageKey, newProposal, conditions, dates, pending, retrySlug]);
    useEffect(() => {
        if (stored || !(dirty || pending)) return;
        const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [stored, dirty, pending]);

    const discard = () => {
        if (!window.confirm('Descartar o rascunho desta proposta? Cancele para continuar editando.')) return;
        clearComposition(storageKey);
        setRetrySlug(undefined);
        setNewProposal(initialProposal(lead));
        setConditions(emptyConditions());
        setDates([]);
        setNotice('');
    };

    const updateService = (index: number, changes: Partial<ProposalService>) => {
        setNewProposal(prev => ({
            ...prev,
            services: prev.services.map((service,i) => i === index ? { ...service, ...changes } : service)
        }));
    };
    const addItem = (id:string) => setNewProposal(previous => ({
        ...previous,
        services:[...previous.services,{id,price:0,details:'',...(isHybridService(id) ? {recurringPrice:0,setupPrice:0} : {})}],
    }));
    // A posição na lista completa é preservada até a criação do UUID no aceite.
    const offers = servicesList.flatMap(service => {
        const positions = newProposal.services.flatMap((item,i) => item.id === service.id ? [i] : []);
        return (positions.length ? positions : [-1]).map((index,n) => ({
            service, index, last:n===positions.length-1,
            label: service.label + (positions.length>1 ? ' · Item '+(index+1) : ''),
        }));
    });
    const special = negotiatedServices(newProposal.services);

    const { regular: monthlyTotal, setup: oneTimeTotal } = proposalSchedule(newProposal.services, newProposal.contractDuration);

    const error = pricingError(newProposal.services,newProposal.contractDuration) || renewalError(newProposal.services)
        || (monthlyTotal>0 && dates.length ? dateError(dates,newProposal.contractDuration) : null);
    const formatCurrency = (val: number) => val.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

    const finish = () => {
        clearComposition(storageKey);
        navigate(returnPath, { replace: true, state });
    };

    // Persistir a referência antes de cada gravação. Uma saída ou resposta perdida não
    // transforma a próxima tentativa de vínculo em outra criação.
    const remember = (receipt: PendingCreation) => {
        setStored(saveComposition(storageKey, receipt.id ? null : { proposal: newProposal, conditions, dates }, receipt));
        setPending(receipt);
    };

    const checkPending = async () => {
        if (!pending || loading) return;
        setLoading(true);
        setNotice('');
        try {
            const found = await findProposal(pending.slug);
            if (!active.current) return;
            if (!found && !pending.id) {
                // Uma leitura vazia pode anteceder o commit do INSERT. Reutilizar o
                // slug único bloqueia duplicação mesmo nesse intervalo.
                setRetrySlug(pending.slug);
                setPending(undefined);
                setNotice('A consulta não encontrou a proposta. Confira os dados antes de tentar criar novamente.');
                return;
            }
            if (!found || (pending.id && pending.id !== found.id)) throw new Error('Proposta indisponível. Confira a lista de propostas.');
            if (lead && !pending.id) {
                remember({ ...pending, id: found.id });
                setNotice('Criação confirmada. Confira a oportunidade antes de vincular.');
                return;
            }
            if (lead) {
                const current = await readActiveLead(lead.id);
                if (!active.current) return;
                const original = pending.lead;
                if (!current || (current.proposal_id !== found.id && (!original || original.id !== current.id ||
                    original.updated_at !== current.updated_at || original.stage_id !== current.stage_id))) {
                    throw new Error('A oportunidade mudou. Confira os vínculos no CRM.');
                }
                await linkProposal(current, found.id, profileId);
            }
            if (active.current) finish();
        } catch (err) {
            if (active.current) setNotice(err instanceof Error ? err.message : 'Não foi possível confirmar a operação.');
        } finally {
            if (active.current) setLoading(false);
        }
    };

    const handleCreateProposal = async (e: React.FormEvent) => {
        e.preventDefault();
        if (error || !newProposal.services.length || loading || pending) return;
        setLoading(true);
        setNotice('');
        try {
            const commercial = readConditions(conditions, newProposal.services);
            if (monthlyTotal > 0 && dates[0] < businessDate()) throw new Error('Confira o primeiro vencimento.');
            if (lead) {
                const latest = await readActiveLead(lead.id);
                if (!active.current) return;
                if (!latest || latest.updated_at !== lead.updated_at || latest.stage_id !== lead.stage_id
                    || latest.proposal_id != null || latest.acceptance_id != null) {
                    throw new Error('A oportunidade mudou. Confira no CRM e retome o rascunho.');
                }
            }
            const name = newProposal.companyName.toLowerCase().normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
            const slug = retrySlug ?? (name + '-' + crypto.randomUUID());
            const receipt: PendingCreation = { slug, lead: lead
                ? { id: lead.id, stage_id: lead.stage_id, updated_at: lead.updated_at } : undefined };
            remember(receipt);
            const id = await createProposal({
                commercial_conditions: commercial,
                company_name: newProposal.companyName,
                responsible_name: newProposal.responsibleName,
                monthly_fee: monthlyTotal,
                payment_dates: monthlyTotal > 0 ? dates : [],
                setup_fee: oneTimeTotal,
                media_limit: !commercial.media && newProposal.services.some(s => s.id === 'traffic_management') ? newProposal.mediaLimit : 0,
                contract_duration: newProposal.contractDuration,
                services: newProposal.services,
                slug,
            });
            if (!active.current) return;
            if (lead) {
                remember({ ...receipt, id });
                await linkProposal(lead, id, profileId);
            }
            if (active.current) finish();
        } catch (err) {
            if (active.current) setNotice(err instanceof Error ? err.message : 'Não foi possível confirmar a operação.');
        } finally {
            if (active.current) setLoading(false);
        }
    };

    const heading = <PageHeading section={<Link to={returnPath} state={state}><ArrowLeft size={15} />
        {lead ? 'Voltar à oportunidade' : 'Propostas'}</Link>} title="Nova Proposta" />;
    const context = lead && <p className="mb-4 break-words">
        Oportunidade de <strong>{lead.company_name}</strong> · {lead.name} · <span className="font-mono text-xs">{lead.id}</span>
    </p>;
    const warning = !stored && <p role="alert">Armazenamento indisponível. Evite recarregar ou fechar esta aba.</p>;

    if (pending) return <div>
        {heading}{context}
        <div className="c4-panel p-5 space-y-4">
            {warning}
            {loading ? <p role="status">Aguardando confirmação…</p> : <>
                <p role="status">{pending.id
                    ? 'Proposta #' + pending.id + ' criada. Vínculo com a oportunidade pendente.'
                    : 'Criação ainda sem confirmação.'}</p>
                {notice && <p role="alert">{notice}</p>}
                <button className="c4-primary" onClick={checkPending}>
                    {pending.id ? 'Tentar vincular novamente' : 'Conferir criação'}
                </button>
                <Link className="c4-secondary" to="/proposals">Consultar propostas</Link>
                <button className="block underline" onClick={() => {
                    if (window.confirm('Encerrar a pendência apenas nesta aba? A proposta não será excluída. Confira o vínculo no CRM.')) finish();
                }}>Encerrar pendência local</button>
            </>}
        </div>
    </div>;

    return (
        <div className="c4-proposal">
            {heading}{context}
            {dirty && <div className="c4-panel mb-5 p-4 flex flex-wrap items-center justify-between gap-3 text-sm">
                <div role="status">{stored ? 'Rascunho salvo nesta aba. Você pode sair e continuar depois.' : warning}</div>
                <button disabled={loading} className="c4-secondary" onClick={discard}>Descartar rascunho</button>
            </div>}
            {lead && (lead.proposal_id || lead.acceptance_id) && <p role="alert">A oportunidade já possui vínculo. Confira no CRM.</p>}
                <div className="grid lg:grid-cols-3 gap-8">
                    {/* Left Column - Form */}
                    <div className="lg:col-span-2 space-y-8">
                        <form inert={loading} id="create-proposal-form" onSubmit={handleCreateProposal} className="space-y-8">

                            {/* Section 1: Basic Info */}
                            <div className="c4-panel p-5 sm:p-8">
                                <h2 className="text-xl mb-6 flex items-center gap-2">
                                    <div className="w-8 h-8 bg-brand-coral/10 text-brand-coral rounded-lg flex items-center justify-center text-sm">1</div>
                                    Dados do Cliente
                                </h2>
                                <div className="grid md:grid-cols-2 gap-6">
                                    <div>
                                        <label className="block text-sm font-medium mb-2">
                                            Nome da Empresa <span className="text-red-500">*</span>
                                        </label>
                                        <input
                                            type="text"
                                            required
                                            value={newProposal.companyName}
                                            onChange={e => setNewProposal({ ...newProposal, companyName: e.target.value })}
                                            className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:border-brand-coral outline-none transition-all text-slate-900 bg-white"
                                            placeholder="Ex: Tech Solutions"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-sm font-medium mb-2">
                                            Responsável <span className="text-red-500">*</span>
                                        </label>
                                        <input
                                            type="text"
                                            required
                                            value={newProposal.responsibleName}
                                            onChange={e => setNewProposal({ ...newProposal, responsibleName: e.target.value })}
                                            className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:border-brand-coral outline-none transition-all text-slate-900 bg-white"
                                            placeholder="Ex: Maria Silva"
                                        />
                                    </div>
                                </div>
                            </div>

                            {/* Section 2: Services */}
                            <div className="c4-panel p-5 sm:p-8">
                                <h2 className="text-xl mb-6 flex items-center gap-2">
                                    <div className="w-8 h-8 bg-brand-coral/10 text-brand-coral rounded-lg flex items-center justify-center text-sm">2</div>
                                    Seleção de Serviços
                                </h2>

                                <div className="space-y-3">
                                    {offers.map(({service,index,label,last}) => {
                                        const serviceData = newProposal.services[index];
                                        const isSelected = !!serviceData;
                                        const intro = serviceData?.introductoryRate;

                                        return (
                                            <div key={service.id + ':' + index} className={`p-4 rounded-xl border transition-all duration-200 ${isSelected ? 'bg-slate-50 dark:bg-neutral-800 border-brand-coral' : 'border-slate-200 dark:border-neutral-700 hover:bg-slate-50 dark:hover:bg-neutral-800'}`}>
                                                <div className="flex flex-wrap items-center gap-4">
                                                    <input
                                                        type="checkbox"
                                                        checked={isSelected}
                                                        onChange={e => {
                                                            if (e.target.checked) addItem(service.id);
                                                            else setNewProposal(prev => ({...prev,services:prev.services.filter((_,i) => i!==index)}));
                                                        }}
                                                        id={'offer-'+service.id+'-'+index}
                                                        aria-label={label}
                                                        className="w-6 h-6 rounded border-slate-300 text-brand-coral focus:ring-brand-coral cursor-pointer"
                                                    />
                                                    <div className="flex-1 min-w-[100px]">
                                                        <label htmlFor={'offer-'+service.id+'-'+index} className="font-semibold block cursor-pointer">{label}</label>
                                                        <span className="text-xs text-slate-500 uppercase tracking-wider">
                                                            {service.billingType === 'hybrid'
                                                                ? 'Setup + Recorrente'
                                                                : service.billingType === 'recurring'
                                                                    ? 'Mensalidade regular'
                                                                    : 'Projeto Único'}
                                                        </span>
                                                    </div>

                                                    {isSelected && !isHybridService(service.id) && (
                                                        <div className="w-32 animate-in slide-in-from-right-4 duration-300">
                                                            <input
                                                                type="number"
                                                                min="0" step="0.01" placeholder="R$ 0,00"
                                                                aria-label={isRecurringService(service.id) ? 'Mensalidade regular de ' + label : 'Preço de ' + label}
                                                                disabled={serviceData?.complimentary}
                                                                value={serviceData?.complimentary ? '0' : serviceData?.price || ''}
                                                                onChange={e => {
                                                                    const price = parseFloat(e.target.value) || 0;
                                                                    setNewProposal(prev => ({
                                                                        ...prev,
                                                                        services: prev.services.map((s,i) => i === index ? { ...s, price } : s)
                                                                    }));
                                                                }}
                                                                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-right font-medium focus:border-brand-coral outline-none text-slate-900 bg-white"
                                                                autoFocus
                                                            />
                                                        </div>
                                                    )}

                                                    {isSelected && isHybridService(service.id) && (
                                                        <div className="w-full sm:w-80 animate-in slide-in-from-right-4 duration-300">
                                                            <div className="grid grid-cols-2 gap-2">
                                                                <div>
                                                                    <label className="block text-sm font-medium mb-1">Recorrência</label>
                                                                    <input
                                                                        type="number"
                                                                        min="0" step="0.01" placeholder="R$ 0,00"
                                                                        aria-label="Mensalidade regular de Agentes de IA"
                                                                        value={serviceData?.recurringPrice || ''}
                                                                        onChange={e => {
                                                                            const recurringPrice = parseFloat(e.target.value) || 0;
                                                                            setNewProposal(prev => ({
                                                                                ...prev,
                                                                                services: prev.services.map((s,i) => i === index ? { ...s, recurringPrice } : s)
                                                                            }));
                                                                        }}
                                                                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-right font-medium focus:border-brand-coral outline-none text-slate-900 bg-white"
                                                                    />
                                                                </div>
                                                                <div>
                                                                    <label className="block text-sm font-medium mb-1">Setup</label>
                                                                    <input
                                                                        type="number"
                                                                        min="0" step="0.01" placeholder="R$ 0,00"
                                                                        value={serviceData?.setupPrice || ''}
                                                                        onChange={e => {
                                                                            const setupPrice = parseFloat(e.target.value) || 0;
                                                                            setNewProposal(prev => ({
                                                                                ...prev,
                                                                                services: prev.services.map((s,i) => i === index ? { ...s, setupPrice } : s)
                                                                            }));
                                                                        }}
                                                                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-right font-medium focus:border-brand-coral outline-none text-slate-900 bg-white"
                                                                    />
                                                                </div>
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>

                                                {isSelected && (
                                                    <div className="mt-4 sm:pl-10 space-y-4 animate-in fade-in slide-in-from-top-2 duration-300">
                                                        {isRecurringService(service.id) && (
                                                            <div className="space-y-3 text-sm">
                                                                <label className="flex items-center gap-2 font-medium cursor-pointer">
                                                                    <input type="checkbox" checked={!!intro}
                                                                        onChange={e => updateService(index, {
                                                                            introductoryRate: e.target.checked ? { months: 1, price: NaN } : undefined
                                                                        })} />
                                                                    Desconto nas primeiras mensalidades
                                                                </label>
                                                                {intro && (
                                                                    <div className="grid sm:grid-cols-2 gap-3">
                                                                        <label>Mensalidade inicial (R$)
                                                                            <input required type="number" min="0" step="0.01"
                                                                                className="mt-1 w-full p-2 border rounded-lg bg-white"
                                                                                value={Number.isNaN(intro.price) ? '' : intro.price}
                                                                                onChange={e => updateService(index, {
                                                                                    introductoryRate: { ...intro, price: e.target.valueAsNumber }
                                                                                })} />
                                                                        </label>
                                                                        <label>Meses com desconto
                                                                            <input required type="number" min="1" max={newProposal.contractDuration || undefined}
                                                                                className="mt-1 w-full p-2 border rounded-lg bg-white"
                                                                                value={Number.isNaN(intro.months) ? '' : intro.months}
                                                                                onChange={e => updateService(index, {
                                                                                    introductoryRate: { ...intro, months: e.target.valueAsNumber }
                                                                                })} />
                                                                        </label>
                                                                        <label className="sm:col-span-2">Desconto na renovação de {label}
                                                                            <select required value={intro.renewal ?? ''} className="mt-1 w-full p-2 border rounded-lg bg-white"
                                                                                onChange={e => updateService(index, {
                                                                                    introductoryRate: { ...intro, renewal: e.target.value as 'regular' | 'repeat' }
                                                                                })}>
                                                                                <option value="">Escolha como renovar</option>
                                                                                <option value="regular">Somente no contrato inicial</option>
                                                                                <option value="repeat">Repetir nas primeiras mensalidades de cada renovação</option>
                                                                            </select>
                                                                        </label>
                                                                        <p className="sm:col-span-2 text-slate-600 dark:text-neutral-300">
                                                                            {Number.isFinite(intro.price) && getRecurringAmount(serviceData) > intro.price &&
                                                                                <>Desconto de {formatCurrency(getRecurringAmount(serviceData) - intro.price)} por mês. </>}
                                                                            Mensalidade regular de {formatCurrency(getRecurringAmount(serviceData))}.
                                                                            O desconto não altera a implantação.
                                                                        </p>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        )}
                                                        {service.billingType === 'one_time' && (
                                                            <label className="flex items-center gap-2 text-sm font-medium cursor-pointer">
                                                                <input type="checkbox" checked={!!serviceData?.complimentary}
                                                                    onChange={e => updateService(index, {
                                                                        complimentary: e.target.checked || undefined,
                                                                        price: 0, paymentTerms: undefined
                                                                    })} />
                                                                Cortesia sem custo adicional
                                                            </label>
                                                        )}
                                                        <div>
                                                            <label className="block text-sm font-medium mb-1">Detalhamento do Serviço (Opcional)</label>
                                                            <textarea
                                                                placeholder="Descreva aqui os detalhes específicos deste serviço para o contrato..."
                                                                value={serviceData?.details || ''}
                                                                onChange={e => {
                                                                    const details = e.target.value;
                                                                    setNewProposal(prev => ({
                                                                        ...prev,
                                                                        services: prev.services.map((s,i) => i === index ? { ...s, details } : s)
                                                                    }));
                                                                }}
                                                                className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:border-brand-coral outline-none text-sm resize-none text-slate-900 bg-white"
                                                                rows={2}
                                                            />
                                                        </div>
                                                        {service.billingType === 'one_time' && (
                                                            <>
                                                                <div>
                                                                    <label className="block text-sm font-medium mb-1">Prazo Estimado de Entrega (Opcional)</label>
                                                                    <input
                                                                        type="text"
                                                                        placeholder="Ex: 30 dias úteis após aprovação"
                                                                        value={serviceData?.deliveryTimeline || ''}
                                                                        onChange={e => {
                                                                            const deliveryTimeline = e.target.value;
                                                                            setNewProposal(prev => ({
                                                                                ...prev,
                                                                                services: prev.services.map((s,i) => i === index ? { ...s, deliveryTimeline } : s)
                                                                            }));
                                                                        }}
                                                                        className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:border-brand-coral outline-none text-sm text-slate-900 bg-white"
                                                                    />
                                                                </div>
                                                                {!serviceData?.complimentary && (
                                                                    <div>
                                                                        <label className="block text-sm font-medium mb-1">Condições de Pagamento (Opcional)</label>
                                                                        <textarea
                                                                            placeholder="Ex: 50% na assinatura + 50% na entrega"
                                                                            value={serviceData?.paymentTerms || ''}
                                                                            onChange={e => {
                                                                                const paymentTerms = e.target.value;
                                                                                setNewProposal(prev => ({
                                                                                    ...prev,
                                                                                    services: prev.services.map((s,i) => i === index ? { ...s, paymentTerms } : s)
                                                                                }));
                                                                            }}
                                                                            className="w-full px-3 py-2 rounded-lg border border-slate-200 focus:border-brand-coral outline-none text-sm resize-none text-slate-900 bg-white"
                                                                            rows={2}
                                                                        />
                                                                    </div>
                                                                )}
                                                            </>
                                                        )}
                                                        {last && <button type="button" className="c4-secondary" onClick={() => addItem(service.id)}>
                                                            Adicionar outro item de {service.label}
                                                        </button>}
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Section 3: Traffic Details (Conditional) */}
                            {newProposal.services.some(s => isRecurringService(s.id)) && (
                                <div className="c4-panel p-5 sm:p-8 animate-in slide-in-from-bottom-4 duration-500">
                                    <h2 className="text-xl mb-6 flex items-center gap-2">
                                        <div className="w-8 h-8 bg-brand-coral/10 text-brand-coral rounded-lg flex items-center justify-center text-sm">3</div>
                                        Detalhes de Contrato Recorrente
                                    </h2>
                                    <div className="grid md:grid-cols-2 gap-6">
                                        {!conditions.media && newProposal.services.some(s => s.id === 'traffic_management') && (
                                            <div>
                                                <label className="block text-sm font-medium mb-2">
                                                    Estimativa mensal de mídia (opcional)
                                                </label>
                                                <div className="relative">
                                                    <Target className="absolute left-4 top-3.5 w-5 h-5 text-slate-400" />
                                                    <input
                                                        type="number"
                                                        min="0" step="0.01"
                                                        value={newProposal.mediaLimit || ''}
                                                        onChange={e => setNewProposal({ ...newProposal, mediaLimit: parseFloat(e.target.value) || 0 })}
                                                        className="w-full pl-12 pr-4 py-3 bg-white rounded-xl border border-slate-200 focus:border-brand-coral outline-none transition-all"
                                                    />
                                                </div>
                                                <p className="text-xs text-slate-400 mt-2">A estimativa não autoriza gastos.</p>
                                            </div>
                                        )}
                                        <div>
                                            <label className="block text-sm font-medium mb-2">
                                                Tempo de Contrato (Meses) <span className="text-red-500">*</span>
                                            </label>
                                            <div className="relative">
                                                <Calendar className="absolute left-4 top-3.5 w-5 h-5 text-slate-400" />
                                                <input
                                                    type="number"
                                                    required
                                                    min="1"
                                                    aria-label="Tempo de contrato (meses)"
                                                    value={newProposal.contractDuration || ''}
                                                    onChange={e => {
                                                        setNewProposal({ ...newProposal, contractDuration: e.target.valueAsNumber });
                                                        if (dates.length) setDates(monthlyDates(dates[0],e.target.valueAsNumber));
                                                    }}
                                                    className="w-full pl-12 pr-4 py-3 bg-white rounded-xl border border-slate-200 focus:border-brand-coral outline-none transition-all"
                                                />
                                            </div>
                                            <p className="text-xs text-slate-400 mt-2">Meses de fidelidade contratual.</p>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {monthlyTotal>0 && <PaymentDates dates={dates} onChange={setDates} months={newProposal.contractDuration}/>}
                            <div className="bg-white rounded-2xl p-6 border border-slate-200">
                                <CommercialFields services={newProposal.services} value={conditions} onChange={setConditions} />
                            </div>
                        </form>
                    </div>

                    {/* Right Column - Validation & Summary */}
                    <div className="lg:col-span-1">
                        <div className="sticky top-8 space-y-6">
                            <div className="bg-slate-900 text-white p-5 xl:p-7 rounded-2xl relative overflow-hidden">

                                <h3 className="text-lg font-bold mb-6 flex items-center gap-2">
                                    <DollarSign className="w-5 h-5 text-brand-coral" />
                                    Resumo Financeiro
                                </h3>

                                {!special && <div className="space-y-6">
                                    <div>
                                        <p className="text-xs text-slate-300 uppercase tracking-widest mb-1">Mensalidade total</p>
                                        <p className="text-3xl font-semibold break-words">{formatCurrency(monthlyTotal)}</p>
                                        <div className="mt-2 space-y-1">
                                            {newProposal.services.filter(s => isRecurringService(s.id)).map((s,i) => (
                                                <div key={s.id+i} className="flex justify-between text-xs text-slate-400">
                                                    <span>{getDisplayLabel(servicesList.find(i => i.id === s.id)?.label || s.id, 'recurring')}</span>
                                                    <span>{formatCurrency(getRecurringAmount(s))}</span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>

                                    <div className="pt-6 border-t border-slate-700">
                                        <p className="text-xs text-slate-300 uppercase tracking-widest mb-1">Investimento Pontual</p>
                                        <p className="text-2xl font-bold font-montserrat">{formatCurrency(oneTimeTotal)}</p>
                                        <div className="mt-2 space-y-1">
                                            {newProposal.services.filter(s => !isRecurringService(s.id) || isHybridService(s.id)).map((s,i) => (
                                                <div key={s.id+i} className="flex justify-between text-xs text-slate-400">
                                                    <span>{getDisplayLabel(servicesList.find(i => i.id === s.id)?.label || s.id, 'setup')}</span>
                                                    <span>{formatCurrency(getSetupAmount(s))}</span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                </div>}

                                {error ? (
                                    <p role="alert" className="mt-5 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">{error}</p>
                                ) : special && (
                                    <div className="mt-6 border-t border-slate-700 pt-4">
                                        <ProposalSchedule services={special} duration={newProposal.contractDuration} />
                                    </div>
                                )}

                                {lead && <p className="mt-4 break-words text-sm">Vincular a {lead.company_name} · {lead.name}</p>}
                                {notice && <p role="alert" className="mt-4 text-sm">{notice}</p>}
                                <button
                                    form="create-proposal-form"
                                    type="submit"
                                    disabled={loading || !!error || !newProposal.services.length || !!lead?.proposal_id || !!lead?.acceptance_id}
                                    className="c4-primary w-full mt-8"
                                >
                                    {loading ? (
                                        <span className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin"></span>
                                    ) : (
                                        <>
                                            <Check className="w-5 h-5" />
                                            {lead ? 'Criar e vincular proposta' : 'Criar Proposta'}
                                        </>
                                    )}
                                </button>
                            </div>

                            <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-sm">
                                <h4 className="font-bold mb-3 text-sm">Próximos Passos</h4>
                                <ul className="space-y-3">
                                    <li className="flex gap-3 text-sm text-slate-600 dark:text-neutral-300">
                                        <div className="w-1.5 h-1.5 rounded-full bg-slate-300 mt-2 flex-shrink-0"></div>
                                        Preencha os dados da empresa
                                    </li>
                                    <li className="flex gap-3 text-sm text-slate-600 dark:text-neutral-300">
                                        <div className="w-1.5 h-1.5 rounded-full bg-slate-300 mt-2 flex-shrink-0"></div>
                                        Selecione os serviços desejados
                                    </li>
                                    <li className="flex gap-3 text-sm text-slate-600 dark:text-neutral-300">
                                        <div className="w-1.5 h-1.5 rounded-full bg-slate-300 mt-2 flex-shrink-0"></div>
                                        Defina os valores de investimento
                                    </li>
                                </ul>
                            </div>
                        </div>
                    </div>
                </div>
        </div>
    );
};

export default CreateProposal;
