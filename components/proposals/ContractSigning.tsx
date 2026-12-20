import { ProjectDialog } from '../projects/ProjectDialog';
import { CommercialFields } from './CommercialFields';
import { businessDate, COMMERCIAL_EMAIL, emptyConditions, readConditions, highlightClause, type CommercialConditions, type PartyDetails } from '../../lib/commercialConditions';
import { addressFields, formatContractAddress, parseContractAddress, STATES, type ContractAddress } from '../../lib/contractAddress';
import PaymentDates from './PaymentDates';
import { getProposalServiceLabel } from '../../lib/proposalPaymentTerms';
import type { ProposalService } from '../../lib/proposalPricing';
import { dateError } from '../../lib/paymentDates';
import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { isValidCNPJ, isValidCPF, maskCNPJ, maskCPF } from '../../lib/utils';
import type { ReviewedContract } from '../../lib/commercialTerms';
import { ContractPrices } from './ContractSections';

type Identity = { address?: ContractAddress; name: string; email: string; cpf: string; companyName: string; cnpj: string };
type Signing = {
    state: 'new' | 'approved' | 'pending' | 'client_signed';
    methods?: { govbr: boolean; icp: boolean };
    client?: Identity;
    agency?: string;
    details?: PartyDetails;
    reference?: string;
    pdf?: string;
    hash?: string;
    report?: string;
    consent?: string;
    revision?: string;
    session?: string;
    contract?: ReviewedContract;
    sent?: boolean;
    accepted?: boolean;
    account?: boolean;
    invitation?: { id: number; state: 'failed' | 'uncertain' | 'sent' };
    id?: number;
};
async function call(action: string, body: Record<string, unknown>): Promise<Signing> {
    const { data, error } = await supabase.functions.invoke('contract-signing', { body: { action, ...body } });
    if (error || !data || data.error) throw new Error(data?.error || 'Serviço indisponível. Tente novamente.');
    return data;
}
const primary = 'w-full bg-slate-900 text-white font-bold rounded-xl px-4 py-3 disabled:opacity-40';
const field = 'block w-full mt-1 px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900';
function download(pdf: string, name: string) {
    const bytes = Uint8Array.from(atob(pdf), (c) => c.charCodeAt(0));
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    a.download = name + '.pdf';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
async function file(form: FormData, key: string) {
    const pdf = form.get(key) as File;
    if (!pdf?.size || pdf.size > 5 * 1024 * 1024) throw new Error('Selecione um PDF de até 5 MB.');
    return new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.onerror = () => reject(new Error('Não foi possível ler o PDF.'));
        reader.readAsDataURL(pdf);
    });
}

export function SignedFiles({ id }: { id: number }) {
    const [busy, setBusy] = useState(false);
    async function get(report: boolean) {
        setBusy(true);
        try {
            const data = await call('archive', { acceptanceId: id });
            download(report ? data.report! : data.pdf!, (report ? 'Relatorio-ITI-' : 'Contrato-assinado-') + id);
        } catch (e) {
            alert((e as Error).message);
        } finally {
            setBusy(false);
        }
    }
    return (
        <div className='flex flex-wrap gap-3'>
            <button
                className='rounded-lg px-4 py-3 text-white bg-slate-900 font-bold'
                disabled={busy}
                onClick={() => get(false)}
            >
                Baixar PDF assinado
            </button>
            <button className='font-bold underline' disabled={busy} onClick={() => get(true)}>
                Relatório do ITI
            </button>
        </div>
    );
}

export function ContractSigning({ proposal, staff = false, close }: {
    proposal: {
        slug: string;
        company_name: string;
        responsible_name: string;
        monthly_fee?: number;
        services?: (ProposalService | string)[];
        contract_duration: number;
        payment_dates?: string[];
        commercial_conditions?: CommercialConditions | null;
    };
    staff?: boolean;
    close: () => void;
}) {
    const { slug } = proposal;
    const [info, setInfo] = useState<Signing | null>(null);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');
    const [conditions, setConditions] = useState(() => proposal.commercial_conditions ?? emptyConditions());
    const [mediaConfirmed, setMediaConfirmed] = useState(false);
    const [checked, setChecked] = useState(false);
    const [downloaded, setDownloaded] = useState(false);
    const [editingAddress, setEditingAddress] = useState(false);
    const [renewals, setRenewals] = useState<Record<number, string>>({});
    const discounted = (proposal.services ?? []).flatMap((service, index) =>
        typeof service !== 'string' && service?.introductoryRate
            ? [{ service, item: index + 1 }] : []
    );
    const [dates, setDates] = useState(proposal.payment_dates ?? []);
    const [code, setCode] = useState('');
    useEffect(() => {
        if (staff) call('inspect', { slug }).then(setInfo).catch((e) => setError(e.message));
    }, [slug, staff]);

    async function run(action: string, form?: FormData) {
        setBusy(true);
        setError('');
        setMessage('');
        try {
            const payload: Record<string, unknown> = { slug };
            if (action === 'approve') {
                const cpf = String(form!.get('cpf')), cnpj = String(form!.get('cnpj'));
                if (!isValidCPF(cpf) || !isValidCNPJ(cnpj)) throw new Error('Confira CPF e CNPJ.');
                const issue = proposal.monthly_fee > 0 && dateError(dates, proposal.contract_duration);
                if (issue) throw new Error(issue);
                if (proposal.monthly_fee > 0 && dates[0] < businessDate()) throw new Error('Atualize o primeiro vencimento.');
                payload.conditions = readConditions(conditions, proposal.services ?? []);
                Object.assign(payload, Object.fromEntries(form!), { authority: checked, dates, renewals });
            }
            if (action === 'consent') payload.mediaConfirmed = mediaConfirmed;
            if (action === 'verify') payload.code = code.trim();
            if (action === 'address') payload.address = parseContractAddress(Object.fromEntries(form!));
            if (action === 'address' || action === 'consent' || action === 'upload') {
                Object.assign(payload, { session: info.session, revision: info.revision, consent: checked });
            }
            if (action === 'upload' || action === 'review') payload.pdf = await file(form!, 'pdf');
            if (action === 'review') {
                Object.assign(payload, {
                    confirmed: checked,
                    report: await file(form!, 'report'),
                    signedAt: new Date(String(form!.get('signedAt'))).toISOString(),
                });
            }
            const result = await call(action, payload);
            if (action === 'address') {
                setDownloaded(false);
                setMediaConfirmed(false);
                setChecked(false);
                setEditingAddress(false);
                setMessage('Endereço registrado. Baixe e confira a nova versão do contrato.');
            }
            if (result.sent) {
                setMessage('Código enviado ao representante. Compartilhe o link da proposta com ele.');
                setInfo(await call('inspect', { slug }));
            } else if (result.accepted) {
                if (!Number.isSafeInteger(result.id) || result.id < 1) {
                    throw new Error('Registro sem confirmação. Confira a proposta antes de repetir a assinatura.');
                }
                if (!result.account) {
                    const status = result.invitation?.id === result.id ? result.invitation.state : undefined;
                    const message = status === 'failed' ? 'O convite falhou. Retome o envio em Projetos.'
                        : status === 'uncertain' ? 'Envio do convite incerto. Confira a entrega com o provedor.'
                        : 'Confira a situação do convite em Projetos.';
                    alert('Contrato ' + result.id + ' registrado. ' + message);
                }
                window.location.assign('/contracts/' + result.id);
            } else setInfo((prev) => ({ ...prev, ...result }));
            setChecked(false);
            setCode('');
        } catch (e) {
            setError((e as Error).message);
        } finally {
            setBusy(false);
        }
    }
    const submit = (action: string) => (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (!busy) void run(action, new FormData(e.currentTarget));
    };
    const agreement = (text: string) => (
        <label className='flex gap-3 items-start p-4 rounded-xl bg-slate-100'>
            <input
                required
                type='checkbox'
                checked={checked}
                onChange={(e) => setChecked(e.target.checked)}
                className='mt-1 shrink-0'
            />
            {text}
        </label>
    );
    const client = info?.client;
    const showSetup = staff && ['new', 'approved'].includes(info?.state);
    return (
        <ProjectDialog label="Assinatura eletrônica" close={() => { if (!busy) close(); }}
            className="w-[calc(100%-2rem)] max-w-xl max-h-[92dvh] overflow-y-auto bg-white print:hidden">
            <div className="text-slate-800 p-5 sm:p-8 space-y-4 text-sm">
                <div className='flex items-center justify-between gap-4'>
                    <h2 className='text-xl font-bold'>Assinatura eletrônica</h2>
                    <button onClick={close} disabled={busy} className='font-bold underline'>Fechar</button>
                </div>
                <p className='break-words'>{proposal.company_name}</p>
                {message && <p role='status' className='p-3 bg-green-50 text-green-900 rounded-lg'>{message}</p>}
                {staff && !info && !error && <p>Carregando…</p>}
                {staff && (info?.state === 'approved' || info?.state === 'pending') && (
                    <>
                        <p>
                            {info.state === 'pending'
                                ? 'Aguardando o PDF assinado pelo cliente.'
                                : 'Aguardando a confirmação do representante.'}
                        </p>
                        <button
                            className='underline'
                            disabled={busy}
                            onClick={() => run('reissue')}
                        >
                            Enviar novo código e invalidar o anterior
                        </button>
                    </>
                )}
                {showSetup && (
                    <form className='space-y-3' onSubmit={submit('approve')}>
                        <p>Confira os documentos das duas empresas e o canal de contato antes de enviar o código. O cliente informará o endereço para gerar o PDF. O código de acesso dura 24 horas, sem prorrogar a validade da proposta.</p>
                        {([
                            ['companyName', 'Razão social', client?.companyName ?? proposal.company_name],
                            ['cnpj', 'CNPJ da contratante', client?.cnpj],
                            ['name', 'Representante do cliente', client?.name ?? proposal.responsible_name],
                            ['cpf', 'CPF do representante', client?.cpf],
                            ['email', 'E-mail conferido', client?.email],
                            ['agency', 'Representante da C4', info.agency],
                            ['agencyAddress', 'Endereço completo da C4 com CEP', info.details?.agencyAddress],
                            ['agencyRole', 'Cargo ou qualidade do representante da C4', info.details?.agencyRole],
                            ['clientRole', 'Cargo ou qualidade do representante do cliente', info.details?.clientRole],
                            ['agencyEmail', 'E-mail formal da C4', info.details?.agencyEmail ?? COMMERCIAL_EMAIL],
                            ['reference', 'Referência dos atos societários ou procurações', info.reference],
                        ] as const).map(([name, label, value]) => (
                            <label key={name} className='block'>
                                {label}
                                <input
                                    required
                                    name={name}
                                    type={name === 'email' || name === 'agencyEmail' ? 'email' : 'text'}
                                    defaultValue={value}
                                    onChange={(e) => {
                                        if (name === 'cpf') e.target.value = maskCPF(e.target.value);
                                        if (name === 'cnpj') {
                                            e.target.value = maskCNPJ(e.target.value);
                                        }
                                    }}
                                    className={field}
                                />
                            </label>
                        ))}
                        <p>Os contatos abaixo e as instruções de dados ficam na via privada. Em branco, os aprovadores serão o representante do cliente.</p>
                        {([['creativeApprover','E-mail para aprovar entregas'], ['spendingApprover','E-mail para autorizar gastos']] as const).map(([key,label]) =>
                            <label key={key} className='block'>{label}
                                <input type='email' className={field} name={key} defaultValue={info.details?.[key]} />
                            </label>)}
                        <label className='block'>Instruções de dados e sistemas autorizados
                            <textarea name='dataPlan' className={field} rows={4} required maxLength={800}
                                defaultValue={info.details?.dataPlan} placeholder='Finalidades, bases legais, dados, sistemas, retenção, transferências e responsáveis. Não inclua senhas.' />
                        </label>
                        <CommercialFields services={proposal.services ?? []} value={conditions} onChange={setConditions} />
                        {discounted.map(({ service, item }) => (
                            <label className='block' key={item}>
                                Desconto na renovação de {getProposalServiceLabel(service.id)} · Item {item}
                                <select
                                    className={field}
                                    required
                                    value={renewals[item] ?? service.introductoryRate?.renewal ?? ''}
                                    onChange={(e) => setRenewals({ ...renewals, [item]: e.target.value })}
                                >
                                    <option value=''>Escolha como renovar</option>
                                    <option value='regular'>Somente no contrato inicial</option>
                                    <option value='repeat'>
                                        Repetir nas primeiras mensalidades de cada renovação
                                    </option>
                                </select>
                            </label>
                        ))}
                        {proposal.monthly_fee > 0 && (
                            <PaymentDates dates={dates} onChange={setDates} months={proposal.contract_duration} />
                        )}
                        <p>Se forem exigidas assinaturas conjuntas, não libere o contrato por este fluxo.</p>
                        {agreement(
                            'Conferi o e-mail e os poderes dos dois representantes para assinatura individual.',
                        )}
                        <button disabled={busy || !checked} className={primary}>
                            Liberar contrato e enviar código
                        </button>
                    </form>
                )}
                {!staff && !info && (
                    <form onSubmit={submit('verify')} className='space-y-4'>
                        <p>
                            Use o código enviado pela C4 ao e-mail do representante autorizado. Se ainda não
                            recebeu, solicite a liberação à equipe comercial.
                        </p>
                        <label className='block'>
                            Código de uso único<input data-initial-focus
                                required
                                value={code}
                                onChange={(e) => setCode(e.target.value)}
                                autoComplete='one-time-code'
                                className={field}
                            />
                        </label>
                        <a className="block text-blue-800 underline py-2"
                            href={`mailto:${COMMERCIAL_EMAIL}?subject=${encodeURIComponent('Ajuda com o código de assinatura')}`}>
                            Pedir ajuda por e-mail à equipe comercial
                        </a>
                        <button disabled={busy || !code.trim()} className={primary}>Confirmar e-mail</button>
                    </form>
                )}
                {!staff && info?.state === 'approved' && (!info.pdf || editingAddress) && (
                    <form onSubmit={submit('address')} className='space-y-3'>
                        <h3 className='font-bold'>Endereço completo da contratante</h3>
                        <p>Informe o endereço da sede de {client.companyName}. Ele constará na identificação da empresa no contrato.</p>
                        <div className='grid grid-cols-1 sm:grid-cols-2 gap-3'>
                            {addressFields.map(([key, label, limit]) => (
                                <label key={key} className={key === 'street' ? 'sm:col-span-2' : ''}>
                                    {label}
                                    {key === 'state' ? (
                                        <select name={key} className={field} required defaultValue={client.address?.state ?? ''}>
                                            <option value=''>Selecione</option>
                                            {STATES.map(uf => <option key={uf}>{uf}</option>)}
                                        </select>
                                    ) : (
                                        <input name={key} className={field} required={key !== 'complement'}
                                            defaultValue={client.address?.[key]} maxLength={limit}
                                            inputMode={key === 'cep' ? 'numeric' : 'text'}
                                            placeholder={key === 'cep' ? '00000-000' : key === 'number' ? 'Número ou S/N' : undefined} />
                                    )}
                                </label>
                            ))}
                        </div>
                        <button className={primary} disabled={busy}>Gerar contrato para conferência</button>
                    </form>
                )}
                {info?.pdf && !editingAddress && (staff || info.state !== 'client_signed') && (
                    <>
                        <p className='break-words'>
                            {client.companyName} · {client.cnpj}
                            <br />
                            {client.name} · {client.email}
                            {client.address && <><br />{formatContractAddress(client.address)}</>}
                        </p>
                        {!staff && info.state === 'approved' && (
                            <button className='font-bold underline' disabled={busy} onClick={() => {
                                setMediaConfirmed(false);
                                setChecked(false);
                                setDownloaded(false);
                                setMessage('');
                                setError('');
                                setEditingAddress(true);
                            }}>Corrigir endereço</button>
                        )}
                        {info.contract && (
                            <>
                                <ContractPrices prices={info.contract.prices} />
                                {info.contract.terms.deliveryStart && (
                                    <p className='rounded-lg bg-slate-100 p-3'>{info.contract.terms.deliveryStart}</p>
                                )}
                                <div className='space-y-2'>
                                    {info.contract.terms.campaignResults && <p>{info.contract.terms.campaignResults}</p>}
                                    {[...(info.contract.terms.summary ?? []), ...info.contract.terms.payments, ...info.contract.terms.duration].map(
                                        (t) => <p key={t} className={highlightClause(t) ? 'font-bold' : ''}>{t}</p>,
                                    )}
                                </div>
                            </>
                        )}
                        <button
                            className='underline text-left font-bold'
                            onClick={() => {
                                download(
                                    info.pdf,
                                    staff && info.state === 'client_signed'
                                        ? 'Contrato-assinado-pelo-cliente'
                                        : 'Contrato-para-assinar',
                                );
                                setDownloaded(true);
                            }}
                        >
                            {staff && info.state === 'client_signed'
                                ? 'Baixar PDF assinado pelo cliente'
                                : 'Baixar contrato para conferência e assinatura'}
                        </button>
                        <p className='text-xs break-all'>SHA-256 · {info.hash || info.revision}</p>
                    </>
                )}
                {!staff && info?.state === 'approved' && info.pdf && !editingAddress && (
                    <form onSubmit={submit('consent')} className='space-y-4'>
                        <p>
                            Baixe e confira o PDF integral antes de prosseguir. O contrato será concluído após as
                            duas assinaturas e a conferência da C4.
                        </p>
                        {info.contract?.terms.mediaApproval && <label className='block font-semibold'>
                            <input type='checkbox' checked={mediaConfirmed} onChange={e => setMediaConfirmed(e.target.checked)} required />
                            {' '}Confirmo os tetos mensais de mídia por plataforma desta versão. A ativação depende das duas assinaturas e da identificação escrita das contas.
                        </label>}
                        {agreement(info.consent)}
                        <button className={primary} disabled={busy || !checked || !downloaded || (info.contract?.terms.mediaApproval && !mediaConfirmed)}>
                            Prosseguir para assinatura
                        </button>
                    </form>
                )}
                {((!staff && info?.state === 'pending') || (staff && info?.state === 'client_signed')) &&
                    (
                        <form className='space-y-4' onSubmit={submit(staff ? 'review' : 'upload')}>
                            {info.methods?.govbr && (
                                <div className='space-y-3 rounded-xl bg-blue-50 p-4 text-blue-950'>
                                    <h3 className='font-bold'>Assinatura gratuita pelo GOV.BR</h3>
                                    {staff && <p>Antes de assinar, confira no VALIDAR se o primeiro titular é o representante da contratante indicado nesta via. Em caso de divergência, interrompa o processo.</p>}
                                    <ol className='list-decimal pl-5 space-y-2'>
                                        <li>Entre no portal com sua conta prata ou ouro.</li>
                                        <li>
                                            {staff
                                                ? 'Selecione o PDF já assinado pelo cliente. Preserve a primeira assinatura.'
                                                : 'Selecione o PDF que você baixou aqui.'}
                                            {' '}Escolha um espaço livre na última página e assine.
                                        </li>
                                        <li>Baixe o arquivo assinado e volte a esta tela para anexá-lo. Não use “Imprimir”.</li>
                                    </ol>
                                    <a
                                        className='inline-block rounded-lg bg-blue-800 px-4 py-3 font-bold text-white'
                                        href='https://assinador.iti.br/'
                                        target='_blank'
                                        rel='noopener noreferrer'
                                    >
                                        Abrir assinador GOV.BR em nova aba
                                    </a>
                                </div>
                            )}
                            {info.methods?.icp && (
                                <p>
                                    {info.methods.govbr ? 'Outra opção é assinar' : 'Assine'} com certificado
                                    ICP-Brasil em modo incremental, preservando as assinaturas existentes.
                                </p>
                            )}
                            <p className='text-xs'>Anexe somente PDFs de até 5 MB. Nunca envie senhas, códigos ou chaves privadas.</p>
                            <label className='block'>
                                {staff ? 'PDF com as duas assinaturas' : 'PDF assinado pelo cliente'}
                                <input required name='pdf' type='file' accept='.pdf' className={field} />
                            </label>
                            {staff && (
                                <>
                                    <p>
                                        Confira o conteúdo e as duas assinaturas no{' '}
                                        <a
                                            className='font-bold underline'
                                            href='https://validar.iti.gov.br/'
                                            target='_blank'
                                            rel='noopener noreferrer'
                                        >
                                            VALIDAR do ITI
                                        </a>. Salve o relatório em PDF.
                                    </p>
                                    <label className='block'>
                                        Relatório do ITI<input
                                            required
                                            name='report'
                                            type='file'
                                            accept='.pdf'
                                            className={field}
                                        />
                                    </label>
                                    <label className='block'>
                                        Última assinatura no horário local<input
                                            required
                                            name='signedAt'
                                            type='datetime-local'
                                            step='1'
                                            className={field}
                                        />
                                    </label>
                                    {agreement(
                                        'Conferi a versão final, os poderes e as identidades. A primeira assinatura corresponde à contratante e a segunda à C4. O relatório do ITI corresponde a este PDF e confirma as duas assinaturas sem ressalvas.',
                                    )}
                                </>
                            )}
                            <button className={primary} disabled={busy || (staff && !checked)}>
                                {staff ? 'Registrar aceite verificado' : 'Enviar PDF assinado'}
                            </button>
                        </form>
                    )}
                {!staff && info?.state === 'client_signed' && (
                    <p role='status'>
                        PDF recebido. A assinatura da C4 e a conferência ainda estão pendentes. Após a conclusão,
                        acesse a cópia assinada na área do cliente.
                    </p>
                )}
                {busy && <p role='status'>Processando…</p>}
                {error && <p role='alert' className='text-red-800 p-3 bg-red-50 rounded-lg'>{error}</p>}
            </div>
        </ProjectDialog>
    );
}

export function useClientContracts(enabled: boolean) {
    const [contracts, setContracts] = useState<{ acceptance_id: number; proposal_id: number }[]>([]);
    const [unavailable, setUnavailable] = useState(false);
    const [pending, setPending] = useState(enabled);
    const [revision, setRevision] = useState(0);
    useEffect(() => {
        if (!enabled) return;
        let active = true;
        setUnavailable(false);
        setPending(true);
        setContracts([]);
        supabase.functions.invoke('contract-signing', { body: { action: 'mine' } })
            .then(({ data, error }) => {
                if (!active) return;
                if (error || data?.error || !Array.isArray(data?.contracts)) setUnavailable(true);
                else setContracts(data.contracts);
            }).catch(() => { if (active) setUnavailable(true); })
            .finally(() => { if (active) setPending(false); });
        return () => { active = false; };
    }, [revision, enabled]);
    return { contracts, unavailable, pending: enabled && pending, refresh: () => setRevision(value => value + 1) };
}

export function ClientContracts({ contracts, unavailable, pending, refresh }: ReturnType<typeof useClientContracts>) {
    if (pending) return <p role="status" className="p-3 text-sm">Consultando contratos…</p>;
    if (unavailable) return <p role="alert" className="p-3 text-sm">
        Contratos indisponíveis. <button className="underline" onClick={refresh}>
            Atualizar contratos
        </button>
    </p>;
    return (
        <>
            {contracts.map((c) => (
                <details key={c.acceptance_id} className='p-3 mb-3 text-sm rounded-lg bg-white text-slate-800'>
                    <summary className='cursor-pointer font-bold mb-2'>
                        Contrato #{c.acceptance_id} · Proposta #{c.proposal_id}
                    </summary>
                    <SignedFiles id={c.acceptance_id} />
                </details>
            ))}
        </>
    );
}
