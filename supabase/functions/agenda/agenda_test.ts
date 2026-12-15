import { codeMail, meetingMail } from './mail.ts';
import { connect, consent, exchange, googleReady } from './google.ts';
import { slots, today, minute, day, validSchedule, type Host } from './slots.ts';
import { serveAgenda } from './handler.ts';

function check(value: unknown, message = 'Resultado inesperado'): asserts value {
    if (!value) throw new Error(message);
}
async function rejects(run: () => Promise<unknown>) {
    let failed = false;
    try {
        await run();
    } catch {
        failed = true;
    }
    check(failed);
}
const host: Host = {
    owner_id: 'actor',
    slug: 'teste',
    label: 'Teste',
    duration: 30,
    gap: 15,
    enabled: true,
    weekly: Array.from({ length: 7 }, () => [540, 660]),
};
const config = {
    clientId: 'test-id',
    secret: 'mock',
    redirect: 'https://c4.test/agenda',
    encryptionKey: 'a'.repeat(32),
};
const scope = new URL(consent(config, 'abc')).searchParams.get('scope');
const ok = (value: unknown) => Promise.resolve(Response.json(value));
function fake(fn: (url: string, init: RequestInit) => Promise<Response>) {
    return ((url: RequestInfo | URL, init?: RequestInit) => fn(String(url), init || {})) as typeof fetch;
}
const auth = fake((url) =>
    url.endsWith('/token')
        ? ok({ access_token: 'token', refresh_token: 'private', scope })
        : ok({ verified_email: true, email: 'example@c4.test' }),
);

Deno.test('Brasília, antecedência, fim do expediente, intervalo e limite de 60 dias', () => {
    const now = Date.parse('2026-12-15T08:31:00-03:00');
    check(validSchedule(host) && !validSchedule({ ...host, weekly: Array(7).fill([600, 610]) }));
    check(!validSchedule({ ...host, slug: 'a//b' }));
    check(today(Date.parse('2026-12-15T01:10:00Z')) === '2026-12-14');
    const open = slots(host, today(now), [], now);
    check(open.length === 2 && open[0] === '2026-12-15T12:45:00.000Z');
    check(
        slots(host, today(now), [{ start: '2026-12-15T13:16:00Z', end: '2026-12-15T13:30:00Z' }], now).length ===
            1,
    );
    check(slots(host, today(now + 61 * day), [], now).length === 0);
    check(slots(host, today(now + 60 * day), [], now).length === 3);
    check(slots(host, '2026-12-32', [], now).length === 0);
});

Deno.test('OAuth por usuário, permissões obrigatórias e criptografia vinculada ao titular', async () => {
    check(googleReady(config) && !googleReady({ ...config, secret: '' }));
    check(new URL(consent(config, 'abc')).searchParams.get('state') === 'abc');
    const a = await exchange(config, host.owner_id, 'mock', auth);
    const b = await exchange(config, host.owner_id, 'mock', auth);
    check(a.google_token !== b.google_token && !a.google_token.includes('private'));
    await rejects(() => connect(config, { ...host, ...a, owner_id: 'outro' }, auth));
    await rejects(() =>
        exchange(
            config,
            'owner',
            'code',
            fake(() => ok({ access_token: 'token', refresh_token: 'secret', scope: '' })),
        ),
    );
    await rejects(() => connect({ ...config, encryptionKey: 'b'.repeat(32) }, { ...host, ...a }, auth));
});

Deno.test(
    'Google FreeBusy bloqueia conflitos e falha sem oferecer horários se a consulta for incompleta',
    async () => {
        const credentials = await exchange(config, host.owner_id, 'code', auth);
        let broken = false;
        const api = await connect(
            config,
            { ...host, ...credentials },
            fake((url, init) => {
                if (url.endsWith('/token')) return ok({ access_token: 'token' });
                check(url.endsWith('/freeBusy') && JSON.parse(String(init.body)).items[0].id === 'primary');
                return ok({
                    calendars: {
                        primary: {
                            busy: [{ start: '2026-12-15T12:20:00Z', end: '2026-12-15T12:40:00Z' }],
                            errors: broken ? [{}] : [],
                        },
                    },
                });
            }),
        );
        const now = Date.parse('2026-12-15T10:00:00Z');
        const busy = await api.busy(now, now + day);
        check(Date.parse(busy[0].end) === Date.parse('2026-12-15T12:40:00Z') + 15 * minute);
        check(slots(host, today(now), busy, now).length === 1);
        broken = true;
        await rejects(() => api.busy(now, now + day));
    },
);

Deno.test('Criação idempotente, Meet assíncrono, atualização e cancelamento no Google', async () => {
    const credentials = await exchange(config, host.owner_id, 'code', auth);
    const methods: string[] = [];
    const link = 'https://meet.google.com/abc-defg-hij';
    const api = await connect(
        config,
        { ...host, ...credentials },
        fake((url, init) => {
            if (url.endsWith('/token')) return ok({ access_token: 'token' });
            methods.push(init.method!);
            if (init.method === 'GET')
                return ok({ hangoutLink: link, extendedProperties: { private: { c4version: '1' } } });
            check(url.includes('sendUpdates=all'));
            if (init.method === 'DELETE') return Promise.resolve(new Response(null, { status: 410 }));
            const body = JSON.parse(String(init.body));
            check(url.includes('conferenceDataVersion=1') && body.attendees[0].email === 'guest@example.test');
            if (init.method === 'PATCH') return ok({ ...body, hangoutLink: link });
            check(
                body.id === 'c4abcd' &&
                    body.conferenceData.createRequest.conferenceSolutionKey.type === 'hangoutsMeet',
            );
            if (methods.length > 1) return Promise.resolve(new Response(null, { status: 409 }));
            return ok({ ...body, hangoutLink: 'https://example.test/fake' });
        }),
    );
    const b = {
        id: 'ab-cd',
        google_event: null,
        subject: 'Reunião',
        guest_name: 'Guest',
        guest_email: 'guest@example.test',
        start_at: '2026-12-15T12:00:00Z',
        end_at: '2026-12-15T12:30:00Z',
        version: 1,
        cancelled: false,
    };
    const pending = await api.sync(b);
    check(pending.sync_pending && !pending.meet_url);
    const saved = await api.sync(b);
    check(!saved.sync_pending && saved.meet_url === link);
    check((await api.sync({ ...b, ...saved, version: 2 })).meet_url === link);
    check(!(await api.sync({ ...b, ...saved, version: 3, cancelled: true })).sync_pending);
    check(methods.join(',') === 'POST,POST,GET,GET,PATCH,DELETE');
});

Deno.test('Ações internas e fila exigem autenticação antes de qualquer consulta', async () => {
    const cfg = {
        db: {} as Parameters<typeof serveAgenda>[1]['db'],
        site: 'https://c4.test',
        google: config,
        mail: async () => {},
    };
    for (const action of [
        'settings',
        'save',
        'connect',
        'disconnect',
        'list',
        'brain',
        'staffSlots',
        'staffBook',
        'staffMove',
        'staffCancel',
        'associate',
        'tick',
    ]) {
        const req = new Request('https://c4.test/agenda', { method: 'POST', body: JSON.stringify({ action }) });
        const result = await (await serveAgenda(req, cfg)).json();
        check(result.error === (action === 'tick' ? 'Solicitação inválida.' : 'Entre no sistema para continuar.'));
    }
});

Deno.test('Avisos com horário de Brasília, HTML seguro e link privado exclusivo do convidado', () => {
    const booking = {
        guest_name: 'André <img src=x>',
        guest_email: 'guest@example.test',
        subject: 'Revisão & estratégia',
        start_at: '2026-12-15T18:00:00Z',
        end_at: '2026-12-15T18:30:00Z',
        version: 1,
        notice_pending: true,
        sync_pending: false,
        meet_url: 'https://meet.google.com/abc-test-cde',
        cancelled: false,
        manage_token: 'private-test',
    };
    const site = 'https://c4.test';
    const [title, text, html] = meetingMail(booking, host, site, 'guest');
    check(title.includes('Reunião confirmada') && title.includes('15/12/2026 às 15:00'));
    check(text.includes('das 15:00 às 15:30') && html.includes('das 15:00 às 15:30'));
    check(!html.includes('<img') && html.includes('&lt;img') && html.includes('Revisão &amp; estratégia'));
    check(html.includes('href="https://c4.test/agendar/teste#reserva=private-test"'));
    check(html.includes(booking.meet_url) && text.includes(booking.meet_url));
    check(!meetingMail(booking, host, site, 'host').join('').includes(booking.manage_token));
    const cancelled = meetingMail({ ...booking, cancelled: true }, host, site, 'guest').join('');
    check(!cancelled.includes('href=') && !cancelled.includes(booking.manage_token));
    check(meetingMail({ ...booking, version: 2 }, host, site, 'guest')[0].includes('reagendada'));
    check(meetingMail({ ...booking, notice_pending: false }, host, site, 'guest')[0].includes('Lembrete'));
    const [, plainCode, htmlCode] = codeMail('012345');
    check(plainCode.includes('012345') && htmlCode.includes('012345') && !htmlCode.includes('href='));
});
