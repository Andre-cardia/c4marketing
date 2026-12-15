import { codeMail, meetingMail } from './mail.ts';
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { connect, consent, exchange, googleReady, type GoogleConfig } from './google.ts';
import { slots, today, minute, day, validSchedule, type Host } from './slots.ts';

interface Config {
    db: SupabaseClient;
    site: string;
    google: GoogleConfig;
    mail: (to: string, subject: string, text: string, html: string) => Promise<void>;
}
const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Cache-Control': 'no-store',
};
const reply = (data: object) => Response.json(data, { headers });
class UserError extends Error {}
function check(value: unknown, message = 'Solicitação inválida.'): asserts value {
    if (!value) throw new UserError(message);
}
const clean = (value: unknown) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '');
const iso = (n = Date.now()) => new Date(n).toISOString();
const staff = ['admin', 'gestor', 'operacional', 'comercial'];
const uuid = (s: unknown) => typeof s === 'string' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(s);
const hash = async (value: string) => {
    const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
    return Array.from(new Uint8Array(h), (n) => n.toString(16).padStart(2, '0')).join('');
};
const publicProfile = (h: Host) => ({ label: h.label, slug: h.slug, duration: h.duration });
const fields =
    'id,owner_id,guest_name,guest_email,subject,start_at,end_at,cancelled,meet_url,sync_pending,notice_pending,project_id,lead_id,version';
const conflict = 'Esse horário não está mais disponível. Escolha outro.';

async function roleOf(db: SupabaseClient, owner: string) {
    const { data, error } = await db.rpc('commercial_profile_role', { p_user_id: owner });
    if (error) throw error;
    return data as string;
}

async function available(config: Config, host: Host, date: string, exclude?: string) {
    const from = Date.parse(date + 'T00:00:00-03:00');
    check(
        Number.isFinite(from) && today(from) === date && date >= today() && date <= today(Date.now() + 60 * day),
        'Escolha uma data nos próximos 60 dias.',
    );
    const { data, error } = await config.db
        .from('agenda_bookings')
        .select('id,start_at,reserved_until')
        .eq('owner_id', host.owner_id)
        .eq('cancelled', false)
        .lt('start_at', iso(from + day + host.gap * minute))
        .gt('reserved_until', iso(from));
    if (error) throw error;
    const busy = data.filter((b) => b.id !== exclude).map((b) => ({ start: b.start_at, end: b.reserved_until }));
    if (host.google_token) {
        try {
            const google = await connect(config.google, host);
            busy.push(...(await google.busy(from, from + day)));
        } catch {
            throw new UserError(
                'Não foi possível conferir a agenda Google do responsável. Tente novamente mais tarde.',
            );
        }
    }
    return slots(host, date, busy);
}

function googleConfirms(b: {
    version: number;
    cancelled: boolean;
    google_event: string | null;
    meet_url: string | null;
    sync_pending: boolean;
}) {
    return (
        b.version === 1 &&
        !b.cancelled &&
        !!b.google_event &&
        !b.sync_pending &&
        /^https:\/\/meet\.google\.com\/[^/\s]+/.test(b.meet_url || '')
    );
}

// Uma tentativa por versão de cada reserva. Em falha, o agendador retoma após a concessão expirar.
async function dispatch(config: Config, id: string) {
    const { db, mail, site } = config;
    const { data: b, error } = await db
        .from('agenda_bookings')
        .update({ retry_at: iso(Date.now() + 3 * minute) })
        .eq('id', id)
        .gt('end_at', iso())
        .lte('retry_at', iso())
        .select('*')
        .maybeSingle();
    if (error || !b) return;
    const { data: host } = await db.from('agenda_hosts').select('*').eq('owner_id', b.owner_id).single();
    if (!host || !staff.includes(await roleOf(db, b.owner_id))) return;
    const save = async (patch: object) => {
        const r = await db
            .from('agenda_bookings')
            .update(patch)
            .eq('id', id)
            .eq('version', b.version)
            .select('id')
            .single();
        if (r.error) throw r.error;
    };
    if (b.sync_pending && host.google_token) {
        try {
            const creating = !b.google_event && b.version === 1 && !b.cancelled;
            const result = await (await connect(config.google, host)).sync(b);
            await save(result);
            Object.assign(b, result);
            // O Google pode criar o evento antes de gerar o Meet. Aguarde só mais um ciclo.
            if (creating && result.sync_pending && b.notice_pending) return;
        } catch {
            /* A reserva na C4 permanece válida. O próximo ciclo tentará sincronizar. */
        }
    }
    const remaining = Date.parse(b.start_at) - Date.now();
    const reminder = !b.cancelled && !b.reminded && remaining > 0 && remaining <= 60 * minute;
    if (!b.notice_pending && !reminder) return;
    const current = await db.from('agenda_bookings').select('version').eq('id', id).single();
    if (current.data?.version !== b.version) return;
    const organizer = await db.auth.admin.getUserById(b.owner_id);
    const recipient = organizer.data.user?.email;
    if (!recipient) throw new Error('Responsável indisponível');
    if (!b.organizer_notified) {
        await mail(recipient, ...meetingMail(b, host, site, 'host'));
        await save({ organizer_notified: true });
    }
    // O convite do Google substitui apenas a confirmação inicial do convidado.
    if (!b.notice_pending || !googleConfirms(b)) {
        await mail(b.guest_email, ...meetingMail(b, host, site, 'guest'));
    }
    await save({
        notice_pending: false,
        organizer_notified: false,
        reminded: b.reminded || reminder || b.cancelled,
        retry_at: iso(Date.now() + 3 * minute),
    });
}

export async function serveAgenda(req: Request, config: Config): Promise<Response> {
    if (req.method === 'OPTIONS') return new Response(null, { headers });
    const { db, google, mail, site } = config;
    const hostTable = () => db.from('agenda_hosts');
    const bookings = () => db.from('agenda_bookings');
    const proof = async (key: string, owner: string) => {
        const { error } = await db
            .from('agenda_proofs')
            .insert({ digest: await hash(key), owner_id: owner, expires_at: iso(Date.now() + 10 * minute) });
        if (error) throw error;
    };
    const consume = async (key: string) => {
        const { data } = await db
            .from('agenda_proofs')
            .delete()
            .eq('digest', await hash(key))
            .gt('expires_at', iso())
            .select('owner_id')
            .maybeSingle();
        return data?.owner_id;
    };
    if (req.method === 'GET') {
        const params = new URL(req.url).searchParams;
        let success = false;
        try {
            const owner = await consume('oauth:' + params.get('state'));
            const code = params.get('code');
            if (owner && code && staff.includes(await roleOf(db, owner))) {
                const credentials = await exchange(google, owner, code);
                const { data: current } = await hostTable().select('google_email').eq('owner_id', owner).single();
                check(current && (!current.google_email || credentials.google_email === current.google_email));
                const save = hostTable().update(credentials).eq('owner_id', owner);
                const { error } = await (
                    current.google_email
                        ? save.eq('google_email', current.google_email)
                        : save.is('google_token', null)
                )
                    .select('owner_id')
                    .single();
                success = !error;
            }
        } catch {
            /* Não expor a resposta do provedor no navegador. */
        }
        return Response.redirect(site + '/account?agenda=' + (success ? 'conectada' : 'erro'), 303);
    }
    try {
        check(req.method === 'POST' && Number(req.headers.get('content-length') || 0) <= 16000);
        const raw = await req.text();
        check(raw.length < 16000);
        const body = JSON.parse(raw);
        const action = body.action;
        if (action === 'tick') {
            const key = req.headers.get('x-agenda-worker');
            check(uuid(key));
            const worker = await db.from('agenda_worker').select('singleton').eq('secret', key).maybeSingle();
            check(worker.data);
            const due = await bookings()
                .select('id')
                .gt('end_at', iso())
                .lte('retry_at', iso())
                .or(
                    `notice_pending.eq.true,sync_pending.eq.true,and(reminded.eq.false,cancelled.eq.false,start_at.gt.${iso()},start_at.lte.${iso(Date.now() + 60 * minute)})`,
                )
                .order('retry_at')
                .limit(8);
            if (due.error) throw due.error;
            await Promise.allSettled(due.data.map((item) => dispatch(config, item.id)));
            return reply({ ok: true });
        }

        const internal = [
            'settings',
            'save',
            'connect',
            'disconnect',
            'list',
            'staffSlots',
            'staffBook',
            'staffCancel',
            'staffMove',
            'associate',
            'brain',
        ].includes(action);
        let actor = '',
            role = '';
        if (internal) {
            const jwt = req.headers.get('authorization')?.replace(/^Bearer /i, '');
            check(jwt, 'Entre no sistema para continuar.');
            const { data } = await db.auth.getUser(jwt);
            check(data.user, 'Entre novamente no sistema.');
            actor = data.user.id;
            role = await roleOf(db, actor);
            check(staff.includes(role), 'Perfil sem acesso à agenda.');
        } else {
            const ip = (req.headers.get('x-forwarded-for') || 'local').split(',')[0].trim();
            const { data } = await db.rpc('agenda_hit', { p_bucket: await hash('ip:' + ip), p_max: 150 });
            check(data, 'Aguarde alguns minutos para tentar novamente.');
        }
        if (action === 'settings') {
            const { data, error } = await hostTable()
                .select('slug,label,duration,gap,weekly,enabled,google_email')
                .eq('owner_id', actor)
                .maybeSingle();
            if (error) throw error;
            return reply({ host: data, googleReady: googleReady(google) });
        }
        if (action === 'save') {
            const h = body.host;
            const profile: Host = {
                owner_id: actor,
                slug: clean(h.slug).toLowerCase(),
                label: clean(h.label),
                enabled: h.enabled === true,
                weekly: h.weekly,
                duration: h.duration,
                gap: h.gap,
            };
            check(validSchedule(profile), 'Confira o nome, link, horários, duração e intervalo.');
            const worker = await db
                .from('agenda_worker')
                .update({ endpoint: google.redirect })
                .eq('singleton', true);
            if (worker.error) throw worker.error;
            const { error } = await hostTable().upsert(
                { ...profile, updated_at: iso() },
                { onConflict: 'owner_id' },
            );
            if (error?.code === '23505') throw new UserError('Esse endereço já está em uso.');
            if (error) throw error;
            return reply({ ok: true });
        }
        if (action === 'connect' || action === 'disconnect') {
            const { data: profile } = await hostTable()
                .select('owner_id,google_email')
                .eq('owner_id', actor)
                .single();
            check(profile, 'Salve sua disponibilidade primeiro.');
            if (action === 'connect') {
                check(googleReady(google), 'Conexão indisponível.');
                const state = crypto.randomUUID();
                await proof('oauth:' + state, actor);
                return reply({ url: consent(google, state) });
            }
            const linked = await bookings()
                .select('id')
                .eq('owner_id', actor)
                .gt('end_at', iso())
                .or('sync_pending.eq.true,and(cancelled.eq.false,google_event.not.is.null)')
                .limit(1);
            check(
                !linked.error && !linked.data?.length,
                'Há reuniões Google futuras ou pendentes. Regularize-as antes de desconectar.',
            );
            const { error } = await hostTable()
                .update({ google_email: null, google_token: null })
                .eq('owner_id', actor);
            if (error) throw error;
            return reply({ ok: true });
        }
        if (action === 'list' || action === 'brain') {
            if (action === 'brain') check(role === 'gestor', 'Perfil sem acesso ao Segundo Cérebro.');
            const team = role === 'gestor' && body.team === true;
            const columns = action === 'brain' ? 'owner_id,subject,start_at,end_at' : fields;
            let query = bookings().select(columns + ',agenda_hosts(label,slug)');
            if (action === 'brain' && body.day) {
                check([today(), today(Date.now() + day)].includes(body.day));
                const from = Date.parse(body.day + 'T00:00:00-03:00');
                query = query.gte('start_at', iso(from)).lt('start_at', iso(from + day));
            }
            if (!team) query = query.eq('owner_id', actor);
            if (body.projectId) {
                check(role !== 'comercial');
                query = query.eq('project_id', body.projectId);
            }
            if (body.leadId) {
                check(role !== 'operacional');
                query = query.eq('lead_id', body.leadId);
            }
            const past = action === 'list' && !!body.history;
            if (!past) query = query.eq('cancelled', false).gt('end_at', iso());
            else query = query.or(`cancelled.eq.true,end_at.lte.${iso()}`);
            const { data, error } = await query.order('start_at', { ascending: !past }).limit(200);
            if (error) throw error;
            return reply({
                bookings: (data as unknown as { owner_id: string; [key: string]: unknown }[]).map(
                    ({ owner_id, ...row }) => {
                        if (role === 'comercial') delete row.project_id;
                        if (role === 'operacional') delete row.lead_id;
                        return { ...row, mine: owner_id === actor };
                    },
                ),
            });
        }
        let booking;
        if (
            ['manage', 'cancel', 'move', 'staffMove', 'staffCancel', 'associate'].includes(action) ||
            (action === 'slots' && body.token) ||
            (action === 'staffSlots' && body.id)
        ) {
            let query = bookings().select('*');
            if (internal) {
                check(uuid(body.id));
                query = query.eq('id', body.id);
                if (role !== 'gestor') query = query.eq('owner_id', actor);
            } else {
                check(uuid(body.token));
                query = query.eq('manage_token', body.token);
            }
            const result = await query.maybeSingle();
            booking = result.data;
            check(booking, 'Reserva indisponível.');
            if (action !== 'manage' && action !== 'associate')
                check(
                    !booking.cancelled && Date.parse(booking.start_at) > Date.now(),
                    'Esta reunião não pode mais ser alterada.',
                );
        }
        const links = async () => {
            const project_id = body.projectId || null,
                lead_id = body.leadId || null;
            if (project_id) {
                check(role !== 'comercial' && Number.isSafeInteger(project_id));
                const r = await db
                    .from('acceptances')
                    .select('id')
                    .eq('id', project_id)
                    .eq('status', 'Ativo')
                    .maybeSingle();
                check(r.data, 'Projeto indisponível.');
            }
            if (lead_id) {
                check(role !== 'operacional' && uuid(lead_id));
                const r = await db
                    .from('crm_leads')
                    .select('id')
                    .eq('id', lead_id)
                    .is('archived_at', null)
                    .maybeSingle();
                check(r.data, 'Oportunidade indisponível.');
            }
            return { ...('projectId' in body ? { project_id } : {}), ...('leadId' in body ? { lead_id } : {}) };
        };
        if (action === 'associate') {
            check(booking.owner_id === actor || role === 'gestor');
            check(role !== 'comercial' || !('projectId' in body));
            check(role !== 'operacional' || !('leadId' in body));
            const { error } = await bookings()
                .update(await links())
                .eq('id', booking.id);
            if (error) throw error;
            return reply({ ok: true });
        }
        const hostQuery = hostTable().select('*');
        const { data: host } = await (
            booking
                ? hostQuery.eq('owner_id', booking.owner_id)
                : internal
                  ? hostQuery.eq('owner_id', actor)
                  : hostQuery.eq('slug', clean(body.slug))
        ).maybeSingle();
        if (internal && !host) throw new UserError('Salve sua disponibilidade em Minha Conta antes de agendar.');
        check(host && (booking || host.enabled || internal), 'Agenda não publicada ou link indisponível.');
        check(staff.includes(await roleOf(db, host.owner_id)), 'Agenda indisponível.');
        if (action === 'manage') {
            return reply({
                host: publicProfile(host),
                booking: {
                    subject: booking.subject,
                    start_at: booking.start_at,
                    end_at: booking.end_at,
                    cancelled: booking.cancelled,
                    meet_url: booking.meet_url,
                    version: booking.version,
                },
            });
        }
        if (action === 'slots' || action === 'staffSlots') {
            const date = clean(body.date);
            return reply({ host: publicProfile(host), slots: await available(config, host, date, booking?.id) });
        }
        const email = clean(body.email).toLowerCase();
        if (['code', 'book', 'staffBook'].includes(action)) {
            check(
                /^[a-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email) && email.length <= 254,
                'Informe um e-mail válido.',
            );
        }
        if (action === 'code') {
            const limit = await db.rpc('agenda_hit', { p_bucket: await hash('mail:' + email), p_max: 3 });
            check(limit.data, 'Você já solicitou códigos recentemente. Confira o e-mail.');
            const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');
            const nonce = crypto.randomUUID();
            await proof([host.owner_id, email, nonce, code].join(':'), host.owner_id);
            await mail(email, ...codeMail(code));
            return reply({ nonce });
        }
        if (booking)
            check(booking.version === body.version, 'A reserva mudou. Atualize a página e tente novamente.');
        let mutation;
        const reset = {
            sync_pending:
                !!host.google_token &&
                (!booking ||
                    !!booking.google_event ||
                    booking.sync_pending ||
                    action === 'move' ||
                    action === 'staffMove'),
            notice_pending: true,
            organizer_notified: false,
            reminded: false,
            retry_at: iso(),
        };
        if (action === 'cancel' || action === 'staffCancel') {
            mutation = bookings()
                .update({ ...reset, cancelled: true, version: booking.version + 1 })
                .eq('id', booking.id)
                .eq('version', body.version);
        } else {
            check(['book', 'staffBook', 'move', 'staffMove'].includes(action));
            const start = Date.parse(body.start);
            check(Number.isFinite(start));
            const possible = await available(config, host, today(start), booking?.id);
            check(possible.includes(iso(start)), conflict);
            const dates = {
                start_at: iso(start),
                end_at: iso(start + host.duration * minute),
                reserved_until: iso(start + (host.duration + host.gap) * minute),
            };
            if (booking) {
                mutation = bookings()
                    .update({ ...reset, ...dates, version: booking.version + 1 })
                    .eq('id', booking.id)
                    .eq('version', body.version);
            } else {
                const guest_name = clean(body.name),
                    subject = clean(body.subject) || 'Reunião com ' + host.label;
                check(
                    !/https?:|www\./i.test(guest_name + ' ' + subject) &&
                        guest_name.length >= 2 &&
                        guest_name.length <= 100 &&
                        subject.length >= 2 &&
                        subject.length <= 120,
                    'Confira o nome e o assunto.',
                );
                if (!internal) {
                    check(uuid(body.nonce) && /^\d{6}$/.test(body.code), 'Informe o código enviado.');
                    const tries = await db.rpc('agenda_hit', {
                        p_bucket: await hash('code:' + body.nonce),
                        p_max: 6,
                    });
                    check(
                        tries.data &&
                            (await consume([host.owner_id, email, body.nonce, body.code].join(':'))) ===
                                host.owner_id,
                        'Código inválido ou expirado.',
                    );
                }
                mutation = bookings().insert({
                    ...dates,
                    owner_id: host.owner_id,
                    guest_name,
                    guest_email: email,
                    subject,
                    ...reset,
                    ...(internal ? await links() : {}),
                });
            }
        }
        const receipt = 'start_at,end_at,meet_url,notice_pending,cancelled,sync_pending';
        const saved = await mutation.select('id,' + receipt).maybeSingle();
        if (saved.error?.code === '23P01' || (!saved.error && !saved.data)) throw new UserError(conflict);
        if (saved.error || !saved.data) throw saved.error;
        // Se a releitura falhar após gravar, devolver o comprovante da própria mutação.
        const { id, ...initial } = saved.data as unknown as { id: string; [key: string]: unknown };
        await dispatch(config, id).catch(() => {});
        // Só quem acabou de validar o código da reserva pública pode receber o link privado aqui.
        const detail = `${receipt},version,google_event` as const;
        const { data } =
            action === 'book'
                ? await bookings().select(`${detail},manage_token`).eq('id', id).single()
                : await bookings().select(detail).eq('id', id).single();
        if (!data) return reply({ ok: true, booking: initial });
        const { start_at, end_at, meet_url, notice_pending, cancelled, sync_pending } = data;
        const showLink = action === 'book' && data.google_event && 'manage_token' in data;
        return reply({
            ok: true,
            booking: {
                start_at,
                end_at,
                meet_url,
                notice_pending,
                cancelled,
                sync_pending,
                google_invite: googleConfirms(data),
                ...(showLink ? { manage_token: data.manage_token } : {}),
            },
        });
    } catch (e) {
        return reply({
            error: e instanceof UserError ? e.message : 'Não foi possível concluir a operação. Tente novamente.',
        });
    }
}
