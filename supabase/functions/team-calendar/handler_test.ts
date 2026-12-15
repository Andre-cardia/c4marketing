import { handle } from './handler.ts';

const config = { url: 'https://api.example.test', anon: 'local', key: 'test-key' };
function request(body: unknown, logged = true) {
    return new Request('https://calendar.example.test', {
        method: 'POST', body: JSON.stringify(body),
        headers: logged ? { authorization: 'Bearer test-session' } : {},
    });
}

function check(ok: boolean) {
    if (!ok) throw new Error('Resposta inesperada da agenda');
}

for (const role of ['gestor', 'admin', 'operacional', 'comercial', 'cliente', 'leitor', null]) {
    Deno.test('Acesso à agenda — ' + (role || 'sem perfil'), async () => {
        const allowed = ['gestor', 'admin', 'operacional', 'comercial'].includes(role ?? '');
        const calls: string[] = [];
        const send: typeof fetch = (input, init) => {
            const url = new URL(String(input));
            const headers = new Headers(init?.headers);
            if (url.hostname === 'api.example.test') {
                check(url.pathname === '/rest/v1/rpc/commercial_actor');
                check(headers.get('authorization') === 'Bearer test-session');
                return Promise.resolve(Response.json(role));
            }
            calls.push(url.pathname);
            check(url.hostname === 'api.cal.com' && headers.get('authorization') === 'Bearer test-key');
            if (url.pathname.endsWith('/cancel')) {
                check(init?.method === 'POST');
                return Promise.resolve(Response.json({ status: 'success' }));
            }
            return Promise.resolve(Response.json({ data: [{
                id: 11, uid: 'test-id', start: '2026-12-16T10:00:00Z', end: '2026-12-16T10:30:00Z',
                title: 'Reunião', meetingUrl: 'https://meet.example.test', metadata: { internal: 'privado' },
                attendees: [{ name: 'Ana', email: 'privado@example.test' }],
            }] }));
        };
        const list = await handle(request({ action: 'list', role: 'gestor' }), config, send);
        check(list.status === (allowed ? 200 : 403));
        if (allowed) {
            const { bookings } = await list.json();
            check(bookings[0].startTime === '2026-12-16T10:00:00Z' && bookings[0].attendees[0].name === 'Ana');
            check(!JSON.stringify(bookings).includes('privado'));
        }
        const cancel = await handle(request({ action: 'cancel', uid: 'test-id' }), config, send);
        check(cancel.status === (allowed ? 200 : 403));
        check(allowed ? calls.join() === '/v2/bookings,/v2/bookings,/v2/bookings/test-id/cancel' : !calls.length);
        if (allowed) {
            const unknown = await handle(request({ action: 'cancel', uid: 'unknown' }), config, send);
            check(unknown.status === 404 && calls.at(-1) === '/v2/bookings');
        }
    });
}

Deno.test('Sem login, sem configuração, ação inválida e falha do provedor', async () => {
    const send: typeof fetch = (input) => Promise.resolve(String(input).includes('api.example.test')
        ? Response.json('gestor') : new Response('detalhe privado', { status: 502 }));
    check((await handle(request({ action: 'list' }, false), config, send)).status === 401);
    check((await handle(request({ action: 'list' }), { ...config, key: '' }, send)).status === 503);
    check((await handle(request({ action: 'cancel', uid: '' }), config, send)).status === 400);
    const failed = await handle(request({ action: 'list' }), config, send);
    check(failed.status === 502 && !(await failed.text()).includes('privado'));
});
