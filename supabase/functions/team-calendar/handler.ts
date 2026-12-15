const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Cache-Control': 'no-store',
};
const json = (status: number, body: unknown) => Response.json(body, { status, headers: cors });
const base = 'https://api.cal.com/v2/bookings';
const agendaRoles = ['admin', 'gestor', 'operacional', 'comercial'];

type Config = { url: string; anon: string; key: string };
type CalendarRow = {
    id: number; uid: string; title: string; description?: string;
    start?: string; end?: string; startTime?: string; endTime?: string;
    status?: string; location?: string; meetingUrl?: string; metadata?: { videoCallUrl?: string };
    attendees?: { name?: string }[];
};

function publicBooking(row: CalendarRow) {
    const address = row.meetingUrl || row.metadata?.videoCallUrl || row.location || '';
    return {
        id: row.id, uid: row.uid, title: row.title, description: row.description || '',
        status: row.status?.toUpperCase(), startTime: row.start ?? row.startTime,
        endTime: row.end ?? row.endTime,
        meetingUrl: /^https:\/\//i.test(address) ? address : '',
        attendees: row.attendees?.map(person => ({ name: person.name || '' })) ?? [],
    };
}

export async function handle(req: Request, config: Config, send: typeof fetch = fetch) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (req.method !== 'POST') return json(405, { error: 'Método inválido' });
    const authorization = req.headers.get('authorization');
    if (!authorization?.match(/^Bearer \S+$/i)) return json(401, { error: 'Faça login.' });
    const body = await req.json().catch(() => null);
    if (body?.action !== 'list' && !(body?.action === 'cancel' && typeof body.uid === 'string'
        && /^[\w-]{1,128}$/.test(body.uid))) return json(400, { error: 'Solicitação inválida.' });

    try {
        // PostgREST valida o JWT e commercial_actor resolve o perfil a partir da conta confirmada.
        const profile = await send(config.url + '/rest/v1/rpc/commercial_actor', {
            method: 'POST', headers: { authorization, apikey: config.anon, 'Content-Type': 'application/json' },
            body: '{}', redirect: 'error', signal: AbortSignal.timeout(7000),
        });
        if (!profile.ok || !agendaRoles.includes(await profile.json())) {
            return json(profile.status === 401 ? 401 : 403, { error: 'Sem acesso à agenda.' });
        }
        if (!config.key) return json(503, { error: 'Agenda indisponível.' });
        const headers = { Authorization: 'Bearer ' + config.key, 'cal-api-version': '2026-05-01' };
        const response = await send(base + '?status=upcoming&limit=100&sortStart=asc', {
            headers, redirect: 'error', signal: AbortSignal.timeout(10000),
        });
        if (!response.ok) throw new Error();
        const { data } = await response.json();
        const rows: CalendarRow[] = Array.isArray(data) ? data : data?.bookings;
        if (!Array.isArray(rows)) throw new Error();
        if (body.action === 'list') return json(200, { bookings: rows.map(publicBooking) });

        // Aceita apenas a reserva que a própria agenda da equipe permite selecionar.
        if (!rows.some(row => row.uid === body.uid)) return json(404, { error: 'Agendamento indisponível.' });
        const cancel = await send(base + '/' + encodeURIComponent(body.uid) + '/cancel', {
            method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
            headers: { ...headers, 'cal-api-version': '2026-02-25', 'Content-Type': 'application/json' },
            body: JSON.stringify({ cancellationReason: 'Cancelado pelo sistema C4' }),
        });
        if (!cancel.ok) throw new Error();
        return json(200, { cancelled: true });
    } catch {
        return json(502, { error: 'Não foi possível consultar ou atualizar a agenda.' });
    }
}
