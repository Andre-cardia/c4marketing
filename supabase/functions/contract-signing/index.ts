import {
    businessDate, CONDITIONS_REVISION, partyLines, readConditions, readPartyDetails,
} from '../../../lib/commercialConditions.ts';
import { dateError } from '../../../lib/paymentDates.ts';
import { parseContractAddress } from '../../../lib/contractAddress.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { randomBytes } from 'node:crypto';
import nodemailer from 'npm:nodemailer@10.6.7';
import { isValidCNPJ, isValidCPF, maskCNPJ, maskCPF } from '../../../lib/utils.ts';
import { buildContract, commercialServices } from '../../../lib/commercialTerms.ts';
import { pricingError, renewalError } from '../../../lib/proposalPricing.ts';
import { CURRENT_CONTRACT_BODY_VERSION } from '../../../lib/contractTerms.ts';
import { legacyIcpConsent, signingConsent } from '../../../lib/signingConsent.ts';
import { contractPdf } from './pdf.ts';
import { digest, readPdf, signatureMethods, trustedRoots, verifyRevision } from './signatures.ts';

const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Cache-Control': 'no-store',
};
const url = Deno.env.get('SUPABASE_URL')!;
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const reply = (data: object) => Response.json(data, { headers });
const fail = (error: string) => reply({ error });
const clean = (s: unknown) => typeof s === 'string' ? s.trim().replace(/\s+/g, ' ') : '';
const after = (hours: number) => new Date(Date.now() + hours * 3600_000).toISOString();
const denied = () => fail('Acesso não autorizado ou expirado. Solicite um novo código à C4.');

async function mail(email: string, code: string, proposal: number) {
    const host = Deno.env.get('C4_SMTP_HOST'),
        user = Deno.env.get('C4_SMTP_USER'),
        pass = Deno.env.get('C4_SMTP_PASSWORD');
    if (!host || !user || !pass) throw new Error('SMTP ausente');
    const port = Number(Deno.env.get('C4_SMTP_PORT') || 465);
    const transport = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        requireTLS: true,
        auth: { user, pass },
        connectionTimeout: 8000,
        socketTimeout: 15000,
    });
    await transport.sendMail({
        from: user,
        to: email,
        subject: 'C4 Marketing • Confirmação da proposta ' + proposal,
        text: 'Na proposta ' + proposal + ', clique em Aceitar Proposta e informe o código de uso único ' + code +
            '. Válido por 24 horas, sem prorrogar a validade da proposta. Não encaminhe o código. Esta mensagem não conclui a contratação. Se não reconhecer a proposta, avise a C4.',
    });
}

export async function handle(req: Request, deliver = mail): Promise<Response> {
    if (req.method === 'OPTIONS') return new Response('ok', { headers });
    if (req.method !== 'POST' || Number(req.headers.get('content-length')) > 14_100_000) return denied();
    try {
        const body = await req.json();
        const { action, slug } = body;
        const internal = ['inspect', 'approve', 'reissue', 'review', 'archive', 'party', 'mine'].includes(action);
        let staff = false, userId = '', userEmail = '';
        if (internal) {
            const token = req.headers.get('authorization')?.replace(/^Bearer /, '');
            if (!token) return denied();
            const { data: { user }, error } = await db.auth.getUser(token);
            if (error || !user?.email || !user.email_confirmed_at) return denied();
            const { data: role, error: profileError } = await db.rpc('commercial_profile_role', {
                p_user_id: user.id,
            });
            if (profileError || !role) return denied();
            userEmail = user.email.toLowerCase();
            userId = user.id;
            staff = ['admin', 'gestor'].includes(role);
            if (!staff && action !== 'archive' && action !== 'party' && action !== 'mine') return denied();
        }
        if (action === 'mine') {
            const { data, error } = await db.from('contract_signings').select(
                'acceptance_id,signed_at,proposal_id',
            )
                .eq('state', 'signed').eq('client->>email', userEmail).order('signed_at', { ascending: false });
            if (error) throw error;
            return reply({ contracts: data });
        }
        if (action === 'party') {
            const { data: record } = await db.from('contract_signings').select('client,agency')
                .eq('acceptance_id', Number(body.acceptanceId)).eq('state', 'signed').single();
            if (!record || (!staff && userEmail !== record.client.email)) return denied();
            return reply({
                address: record.client.address ?? null,
                contacts: record.agency.details ? partyLines(record.agency.details, record.client.email) : [],
            });
        }
        if (action === 'archive') {
            const { data: r } = await db.from('contract_signings').select(
                'client,signed_pdf,signed_hash,report_pdf,evidence',
            )
                .eq('acceptance_id', Number(body.acceptanceId)).eq('state', 'signed').single();
            if (
                !r || (!staff && userEmail !== r.client.email) || digest(readPdf(r.signed_pdf)) !== r.signed_hash
            ) return denied();
            return reply({ pdf: r.signed_pdf, hash: r.signed_hash, report: r.report_pdf });
        }
        if (!slug || typeof slug !== 'string') return denied();
        const { data: proposal } = await db.from('proposals').select('*').eq('slug', slug).eq('status', 'active')
            .single();
        if (!proposal) return fail('Proposta encerrada ou indisponível. Atualize a página.');
        const table = () => db.from('contract_signings');
        const { data: r, error: lookup } = await table().select('*').eq('proposal_id', proposal.id).maybeSingle();
        if (lookup) throw lookup;
        // The permitted methods follow the exact version released to the client.
        const allowGov = r?.snapshot?.consent === signingConsent;
        if (action === 'inspect') {
            return reply({
                methods: signatureMethods(!r || allowGov),
                state: r?.state ?? 'new',
                client: r?.client,
                reference: r?.authority_reference,
                agency: r?.agency.name,
                details: r?.agency.details,
                pdf: r?.client_pdf ?? r?.source_pdf,
                hash: r?.client_pdf ? digest(readPdf(r.client_pdf)) : r?.source_hash,
            });
        }
        if (r?.state === 'approved' && ['verify', 'address', 'consent', 'reissue'].includes(action)) {
            const offer = r.snapshot.proposal;
            if (r.snapshot.terms_revision !== CONDITIONS_REVISION || !offer?.commercial_conditions ||
                offer.commercial_conditions.validUntil < businessDate() || offer.payment_dates?.[0] < businessDate()) {
                return fail('Solicite à C4 a revisão dos prazos e uma nova liberação das condições comerciais.');
            }
        }
        if (action === 'approve' || action === 'reissue') {
            if (action === 'reissue' && (!r || r.state === 'client_signed')) return denied();
            if (action === 'approve' && r && r.state !== 'approved') return denied();
            if (r?.code_expires && Date.parse(r.code_expires) > Date.now() + 86400000 - 60000) {
                return fail('Aguarde um minuto para reenviar o código.');
            }
            const code = randomBytes(16).toString('hex');
            const access = {
                code_hash: digest(code),
                code_expires: after(24),
                session_hash: null,
                session_expires: null,
            };
            let email = r?.client.email;
            if (action === 'approve') {
                if (body.authority !== true) return denied();
                try {
                    trustedRoots(true);
                } catch {
                    return fail('Confira os certificados de confiança configurados no servidor.');
                }
                const client = {
                    name: clean(body.name),
                    email: clean(body.email).toLowerCase(),
                    companyName: clean(body.companyName),
                    cnpj: maskCNPJ(clean(body.cnpj)),
                    cpf: maskCPF(clean(body.cpf)),
                };
                let details, conditions;
                try {
                    details = readPartyDetails(body, client.email);
                    conditions = readConditions(body.conditions, proposal.services ?? []);
                } catch (e) {
                    return fail(e instanceof Error ? e.message : 'Confira as condições comerciais.');
                }
                const agency = { name: clean(body.agency), details };
                const ref = clean(body.reference);
                if (
                    !isValidCPF(client.cpf) || !isValidCNPJ(client.cnpj) ||
                    !/^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/.test(client.email) ||
                    [client.name, client.companyName, agency.name].some((t) => t.length < 3 || t.length > 180) ||
                    ref.length < 5 || ref.length > 200
                ) {
                    return fail('Revise os dados de identificação e a referência dos poderes.');
                }
                const services = commercialServices(proposal);
                const updated = services.map((service) => {
                    const renewal = body.renewals?.[service.id];
                    return service.introductoryRate && renewal
                        ? { ...service, introductoryRate: { ...service.introductoryRate, renewal } }
                        : service;
                });
                const problem = pricingError(updated, proposal.contract_duration) || renewalError(updated);
                if (problem || !services.length) return fail(problem || 'Informe os serviços.');
                const changes: Record<string, unknown> = { commercial_conditions: conditions };
                if (conditions.media) changes.media_limit = 0;
                if (JSON.stringify(updated) !== JSON.stringify(services)) {
                    if (proposal.services.some((s: unknown) => typeof s === 'string')) {
                        return fail('Confira o formato dos serviços.');
                    }
                    changes.services = updated;
                }
                if (proposal.monthly_fee > 0) {
                    const issue = dateError(body.dates, proposal.contract_duration);
                    if (issue) return fail(issue);
                    if (body.dates[0] < businessDate()) return fail('Atualize o primeiro vencimento.');
                    if (JSON.stringify(proposal.payment_dates) !== JSON.stringify(body.dates)) {
                        changes.payment_dates = body.dates;
                    }
                }
                if (Object.keys(changes).length) {
                    const update = db.from('proposals').update(changes)
                        .eq('id', proposal.id).eq('status', 'active')
                        .eq('services', JSON.stringify(proposal.services)).eq(
                            'payment_dates',
                            JSON.stringify(proposal.payment_dates),
                        );
                    const saved = await (proposal.commercial_conditions == null
                        ? update.is('commercial_conditions', null)
                        : update.eq('commercial_conditions', JSON.stringify(proposal.commercial_conditions)))
                        .select().single();
                    if (saved.error) throw saved.error;
                    Object.assign(proposal, saved.data);
                }
                const { data: templates, error } = await db.from('contract_templates').select('*').in(
                    'service_id',
                    services.map((s) => s.id),
                );
                if (error) throw error;
                const contract = buildContract(proposal, templates);
                // No signable PDF until the verified client supplies the address.
                const revision = randomBytes(32).toString('hex');
                const snapshot = {
                    terms_revision: CONDITIONS_REVISION,
                    body_version: CURRENT_CONTRACT_BODY_VERSION,
                    requires_address: true,
                    proposal,
                    templates,
                    commercial_contract: contract,
                    generated_at: after(0),
                    consent: signingConsent,
                };
                const values = {
                    ...access,
                    proposal_id: proposal.id,
                    approved_by: userId,
                    approved_at: after(0),
                    authority_reference: ref,
                    client,
                    agency,
                    snapshot,
                    revision,
                    source_pdf: null,
                    source_hash: null,
                    verified_at: null,
                };
                const write = r
                    ? table().update(values).eq('id', r.id).eq('state', 'approved').eq('revision', r.revision)
                    : table().insert(values);
                const saved = await write.select('id').single();
                if (saved.error) throw saved.error;
                email = client.email;
            } else {
                const saved = await table().update(access).eq('id', r.id).eq('state', r.state).eq(
                    'revision',
                    r.revision,
                ).select('id').single();
                if (saved.error) throw saved.error;
            }
            try {
                await deliver(email, code, proposal.id);
            } catch {
                return fail('Código não enviado. Confira o SMTP da C4 e reenvie pelo painel.');
            }
            return reply({ sent: true });
        }
        if (!r) return denied();
        if (action === 'verify') {
            if (r.state === 'approved' && !r.snapshot.requires_address) {
                return fail('Solicite à C4 uma nova liberação para incluir o endereço da contratante.');
            }
            const session = randomBytes(32).toString('hex');
            const { data: verified } = await table().update({
                verified_at: after(0),
                code_hash: null,
                session_hash: digest(session),
                session_expires: after(2),
            })
                .eq('id', r.id).eq('revision', r.revision).eq('code_hash', digest(clean(body.code))).gt(
                    'code_expires',
                    after(0),
                )
                .in('state', ['approved', 'pending']).select('state').single();
            if (!verified) return denied();
            return reply({
                session,
                state: verified.state,
                revision: r.revision,
                client: r.client,
                contract: r.snapshot.commercial_contract,
                pdf: r.source_pdf,
                consent: r.snapshot.consent,
                methods: signatureMethods(allowGov),
            });
        }
        if (action === 'address' || action === 'consent' || action === 'upload') {
            if (
                !body.session || digest(body.session) !== r.session_hash ||
                Date.parse(r.session_expires) <= Date.now() || r.revision !== body.revision
            ) return denied();
            if (action === 'address') {
                if (r.state !== 'approved' || !r.snapshot.requires_address) return denied();
                let address;
                try {
                    address = parseContractAddress(body.address);
                } catch (e) {
                    return fail(e instanceof Error ? e.message : 'Confira o endereço.');
                }
                const client = { ...r.client, address };
                const pdf = contractPdf(
                    proposal.id, client, r.agency.name, r.snapshot.commercial_contract,
                    partyLines(r.agency.details, client.email),
                );
                const revision = digest(readPdf(pdf));
                const { error } = await table().update({
                    client, source_pdf: pdf, source_hash: revision, revision,
                    snapshot: { ...r.snapshot, generated_at: after(0) },
                }).eq('id', r.id).eq('state', 'approved').eq('session_hash', r.session_hash)
                    .eq('revision', r.revision).gt('session_expires', after(0)).select('id').single();
                if (error) return denied();
                return reply({ client, pdf, revision });
            }
            if (action === 'consent') {
                if (!r.client.address || !r.source_pdf || r.source_hash !== r.revision ||
                    digest(readPdf(r.source_pdf)) !== r.revision) {
                    return fail('Informe o endereço completo e confira o PDF antes de prosseguir.');
                }
                if (body.consent !== true || (!allowGov && r.snapshot.consent !== legacyIcpConsent)) return denied();
                if (r.state !== 'approved') return denied();
                if (r.snapshot.proposal.commercial_conditions.media && body.mediaConfirmed !== true) {
                    return fail('Confirme os tetos mensais de mídia de cada plataforma.');
                }
                const { data: ok, error } = await db.rpc('confirm_commercial_conditions', {
                    p_media_confirmed: body.mediaConfirmed === true,
                    p_id: r.id,
                    p_session: r.session_hash,
                    p_revision: r.revision,
                });
                return ok && !error
                    ? reply({ state: 'pending' })
                    : fail('A proposta mudou. Solicite nova conferência à C4.');
            }
            if (r.state !== 'pending') return denied();
            try {
                await verifyRevision(r.source_pdf, body.pdf, allowGov);
            } catch {
                return fail(allowGov
                    ? 'Assinatura inválida. Envie o PDF baixado do assinador, sem imprimir, editar ou converter o arquivo.'
                    : 'Assinatura inválida. Esta versão exige o PDF original assinado com certificado ICP-Brasil.');
            }
            const { error } = await table().update({
                client_pdf: body.pdf,
                state: 'client_signed',
                session_hash: null,
                session_expires: null,
            })
                .eq('id', r.id).eq('session_hash', r.session_hash).eq('state', 'pending').gt(
                    'session_expires',
                    after(0),
                ).select('id').single();
            return error ? denied() : reply({ state: 'client_signed' });
        }
        if (action !== 'review' || r.state !== 'client_signed' || body.confirmed !== true) return denied();
        let evidence;
        try {
            const reportHash = digest(readPdf(body.report));
            evidence = [
                await verifyRevision(r.source_pdf, r.client_pdf, allowGov),
                await verifyRevision(r.client_pdf, body.pdf, allowGov),
            ];
            if (
                evidence[0].certificate === evidence[1].certificate || reportHash === r.source_hash ||
                evidence.some((signature) => signature.sha256 === reportHash)
            ) {
                return fail('Use certificados distintos e inclua o relatório do ITI.');
            }
        } catch {
            return fail('Revise a segunda assinatura, a integridade dos arquivos e o relatório do ITI.');
        }
        const when = Date.parse(body.signedAt);
        if (!Number.isFinite(when) || when > Date.now() + 60_000 || when < Date.parse(r.requested_at) - 60_000) {
            return fail('Confira a data da última assinatura no relatório do ITI.');
        }
        const { data: done, error } = await db.rpc('finish_contract_signing', {
            p_id: r.id,
            p_signed_pdf: body.pdf,
            p_signed_hash: evidence[1].sha256,
            p_evidence: evidence,
            p_signed_at: new Date(when).toISOString(),
            p_report: body.report,
            p_reviewer: userId,
        });
        if (error) throw error;
        let account = false;
        if (done.created) {
            try {
                const response = await fetch(url + '/functions/v1/create-client-user', {
                    method: 'POST',
                    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
                    body: JSON.stringify({ name: r.client.name, email: r.client.email }),
                });
                account = response.ok && (await response.json()).email_sent === true;
            } catch { /* The signed archive is independent of e-mail delivery. */ }
        }
        return reply({ accepted: true, id: done.id, account });
    } catch (err) {
        console.error('contract-signing', err instanceof Error ? err.name : 'database');
        return fail(
            'Não foi possível concluir. Confira os dados, a configuração do servidor e o estado da proposta.',
        );
    }
}
if (import.meta.main) Deno.serve((req) => handle(req));
