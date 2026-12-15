import { minute, type Busy, type Host } from './slots.ts';

export type GoogleConfig = { clientId: string; secret: string; redirect: string; encryptionKey: string };
const scope = ['calendar.events.owned', 'calendar.freebusy', 'userinfo.email']
    .map((s) => 'https://www.googleapis.com/auth/' + s)
    .join(' ');
const calendar = 'https://www.googleapis.com/calendar/v3';
const encoder = new TextEncoder();
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export function googleReady(c: GoogleConfig) {
    return !!(c.clientId && c.secret && c.encryptionKey.length >= 32);
}

async function key(c: GoogleConfig) {
    const hash = await crypto.subtle.digest('SHA-256', encoder.encode(c.encryptionKey));
    return crypto.subtle.importKey('raw', hash, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export function consent(c: GoogleConfig, state: string) {
    return (
        'https://accounts.google.com/o/oauth2/v2/auth?' +
        new URLSearchParams({
            client_id: c.clientId,
            redirect_uri: c.redirect,
            scope,
            state,
            response_type: 'code',
            access_type: 'offline',
            prompt: 'select_account consent',
        })
    );
}

async function token(c: GoogleConfig, grant: Record<string, string>, send: typeof fetch) {
    if (!googleReady(c)) throw new Error('Google indisponível');
    const response = await send('https://oauth2.googleapis.com/token', {
        method: 'POST',
        signal: AbortSignal.timeout(8000),
        body: new URLSearchParams({ client_id: c.clientId, client_secret: c.secret, ...grant }),
    });
    if (!response.ok) throw new Error('Reconecte o Google');
    const data = await response.json();
    if (!data.access_token) throw new Error('Token ausente');
    return data;
}

export async function exchange(c: GoogleConfig, owner: string, code: string, send = fetch) {
    const data = await token(c, { code, grant_type: 'authorization_code', redirect_uri: c.redirect }, send);
    if (
        !data.refresh_token ||
        !['calendar.events.owned', 'calendar.freebusy'].every((s) =>
            String(data.scope)
                .split(' ')
                .includes('https://www.googleapis.com/auth/' + s),
        )
    ) {
        throw new Error('Permissões incompletas');
    }
    const profile = await send('https://www.googleapis.com/oauth2/v2/userinfo', {
        headers: { Authorization: 'Bearer ' + data.access_token },
        signal: AbortSignal.timeout(8000),
    });
    const user = await profile.json();
    if (!profile.ok || !user.verified_email || !user.email) throw new Error('Conta inválida');
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encrypted = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv, additionalData: encoder.encode(owner) },
        await key(c),
        encoder.encode(data.refresh_token),
    );
    return { google_email: user.email as string, google_token: b64(iv) + '.' + b64(new Uint8Array(encrypted)) };
}

export async function connect(c: GoogleConfig, host: Host, send = fetch) {
    const [iv, data] = host.google_token!.split('.');
    const plain = await crypto.subtle.decrypt(
        {
            name: 'AES-GCM',
            iv: bytes(iv),
            additionalData: encoder.encode(host.owner_id),
        },
        await key(c),
        bytes(data),
    );
    const credentials = await token(
        c,
        {
            grant_type: 'refresh_token',
            refresh_token: new TextDecoder().decode(plain),
        },
        send,
    );
    const api = (path: string, method = 'GET', body?: object) =>
        send(calendar + path, {
            method,
            headers: { Authorization: 'Bearer ' + credentials.access_token, 'Content-Type': 'application/json' },
            body: body ? JSON.stringify(body) : undefined,
            signal: AbortSignal.timeout(8000),
        });
    return {
        async busy(from: number, until: number): Promise<Busy[]> {
            const res = await api('/freeBusy', 'POST', {
                timeMin: new Date(from - host.gap * minute).toISOString(),
                timeMax: new Date(until + host.gap * minute).toISOString(),
                items: [{ id: 'primary' }],
            });
            if (!res.ok) throw new Error('Agenda Google indisponível');
            const primary = (await res.json()).calendars?.primary;
            if (!Array.isArray(primary?.busy) || primary.errors?.length)
                throw new Error('Sem disponibilidade confirmada');
            return primary.busy.map((b: Busy) => ({
                start: b.start,
                end: new Date(Date.parse(b.end) + host.gap * minute).toISOString(),
            }));
        },
        async sync(b: {
            id: string;
            google_event: string | null;
            subject: string;
            guest_email: string;
            guest_name: string;
            start_at: string;
            end_at: string;
            cancelled: boolean;
            version: number;
        }) {
            const path = '/calendars/primary/events';
            const id = b.google_event || 'c4' + b.id.replaceAll('-', '');
            const event = path + '/' + id;
            if (b.cancelled) {
                const res = await api(event + '?sendUpdates=all', 'DELETE');
                if (!res.ok && ![404, 410].includes(res.status)) throw new Error('Cancelamento pendente');
                return { meet_url: null, google_event: id, sync_pending: false };
            }
            const fields = {
                summary: b.subject,
                start: { dateTime: b.start_at },
                end: { dateTime: b.end_at },
                attendees: [{ email: b.guest_email, displayName: b.guest_name }],
                extendedProperties: { private: { c4version: String(b.version) } },
            };
            const options = '?sendUpdates=all&conferenceDataVersion=1';
            let res = b.google_event
                ? await api(event)
                : await api(path + options, 'POST', {
                      ...fields,
                      id,
                      conferenceData: {
                          createRequest: {
                              requestId: crypto.randomUUID(),
                              conferenceSolutionKey: { type: 'hangoutsMeet' },
                          },
                      },
                  });
            if (res.status === 409) res = await api(event);
            if (!res.ok) throw new Error('Evento pendente');
            let entity = await res.json();
            if (entity.extendedProperties?.private?.c4version !== String(b.version)) {
                res = await api(event + options, 'PATCH', fields);
                if (!res.ok) throw new Error('Alteração pendente');
                entity = await res.json();
            }
            const url =
                entity.hangoutLink ||
                entity.conferenceData?.entryPoints?.find(
                    (point: { entryPointType: string }) => point.entryPointType === 'video',
                )?.uri;
            const meet_url = /^https:\/\/meet\.google\.com\//.test(url || '') ? url : null;
            return { google_event: id, meet_url, sync_pending: !meet_url };
        },
    };
}
