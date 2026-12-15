// PostgreSQL isolado. PostgREST, Auth, Google e SMTP simulados.
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';
import assert from 'node:assert/strict';

const pg = new PGlite({ extensions: { btree_gist } });
const vite = await createServer({
    configFile: false,
    envFile: false,
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
});
const rows = async (sql, params = []) => JSON.parse(JSON.stringify((await pg.query(sql, params)).rows));
const owner = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const lead = '33333333-3333-4333-8333-333333333333';
let otherRole = 'comercial';
const errors = [];

// Adaptador local para o subconjunto de consultas exercitadas pela função.
function from(table) {
    let fields = '*',
        op = 'select',
        order = '',
        limit = '',
        payload,
        join = '';
    const where = [],
        args = [];
    const param = (value) => {
        args.push(value);
        return '$' + args.length;
    };
    const cond = (col, op, v) => {
        where.push(table + '.' + col + op + param(v));
        return query;
    };
    const execute = async (one = false) => {
        let sql;
        const filter = where.length ? ' where ' + where.join(' and ') : '';
        if (op === 'select') sql = 'select ' + fields + ' from ' + table + join + filter + order + limit;
        if (op === 'delete') sql = 'delete from ' + table + filter;
        if (op === 'update')
            sql =
                'update ' +
                table +
                ' set ' +
                Object.entries(payload)
                    .map(([k, v]) => k + '=' + param(v))
                    .join(',') +
                filter;
        if (op === 'insert' || op === 'upsert') {
            const keys = Object.keys(payload);
            sql =
                'insert into ' +
                table +
                ' (' +
                keys.join(',') +
                ') values (' +
                keys.map((k) => param(k === 'weekly' ? JSON.stringify(payload[k]) : payload[k])).join(',') +
                ')';
            if (op === 'upsert')
                sql += ' on conflict(owner_id) do update set ' + keys.map((k) => k + '=excluded.' + k).join(',');
        }
        if (op !== 'select') sql += ' returning ' + fields;
        try {
            const result = await rows(sql, args);
            return { data: one ? result[0] || null : result, error: null };
        } catch (error) {
            if (!['23505', '23P01'].includes(error.code)) errors.push(error.message + ' ' + sql);
            return { data: null, error };
        }
    };
    const query = {
        select(f) {
            fields = f;
            if (f.endsWith(',agenda_hosts(label,slug)')) {
                fields =
                    f.split(',agenda_hosts')[0] +
                    ", (select json_build_object('label',h.label,'slug',h.slug) from agenda_hosts h where h.owner_id=agenda_bookings.owner_id) as agenda_hosts";
            }
            return query;
        },
        is: (k, v) => {
            assert.equal(v, null);
            where.push(k + ' is null');
            return query;
        },
        eq: (k, v) => cond(k, '=', v),
        lt: (k, v) => cond(k, '<', v),
        gt: (k, v) => cond(k, '>', v),
        gte: (k, v) => cond(k, '>=', v),
        lte: (k, v) => cond(k, '<=', v),
        or(f) {
            if (f.startsWith('cancelled.eq.true,end_at.lte.')) where.push('(cancelled or end_at <= now())');
            else if (f.startsWith('notice_pending.eq.true'))
                where.push(
                    "(notice_pending or sync_pending or (not reminded and not cancelled and start_at between now() and now()+interval '1 hour'))",
                );
            else throw Error(f);
            return query;
        },
        order(k, opts) {
            order = ' order by ' + k + (opts?.ascending === false ? ' desc' : '');
            return query;
        },
        limit(n) {
            limit = ' limit ' + n;
            return query;
        },
        insert(value) {
            payload = value;
            op = 'insert';
            return query;
        },
        upsert(value) {
            payload = value;
            op = 'upsert';
            return query;
        },
        update(value) {
            payload = value;
            op = 'update';
            return query;
        },
        delete() {
            op = 'delete';
            return query;
        },
        single: () => execute(true),
        maybeSingle: () => execute(true),
        then(resolve, reject) {
            return execute().then(resolve, reject);
        },
    };
    return query;
}
const db = {
    from,
    rpc: async (name, p) => {
        if (name === 'commercial_profile_role') return { data: p.p_user_id === owner ? 'admin' : otherRole };
        assert.equal(name, 'agenda_hit');
        return { data: (await rows('select agenda_hit($1,$2) as ok', [p.p_bucket, p.p_max]))[0].ok };
    },
    auth: {
        getUser: async (jwt) => ({ data: { user: [owner, other].includes(jwt) ? { id: jwt } : null } }),
        admin: { getUserById: async () => ({ data: { user: { email: 'owner@example.test' } } }) },
    },
};
try {
    await pg.exec(`
        create role anon; create role authenticated; create role service_role bypassrls;
        create schema auth; create table auth.users(id uuid primary key);
        create table public.acceptances(id bigint primary key, status text);
        create table public.crm_leads(id uuid primary key, archived_at timestamptz);
        grant select on public.acceptances,public.crm_leads to service_role;
        insert into auth.users values ('${owner}'), ('${other}');
        insert into public.acceptances values (7,'Ativo');
        insert into public.crm_leads values ('${lead}');
    `);
    await pg.exec(await readFile('supabase/migrations/20261215143619_c4_agenda.sql', 'utf8'));
    for (const role of ['anon', 'authenticated']) {
        await pg.exec('set role ' + role);
        for (const table of [
            'agenda_hosts',
            'agenda_bookings',
            'agenda_limits',
            'agenda_proofs',
            'agenda_worker',
        ]) {
            await assert.rejects(rows('select * from ' + table), { code: '42501' });
        }
        await assert.rejects(rows("select agenda_hit('x',3)"), { code: '42501' });
        await pg.exec('reset role');
    }
    await pg.exec('set role service_role');
    const { serveAgenda } = await vite.ssrLoadModule('/supabase/functions/agenda/handler.ts');
    const { today, day } = await vite.ssrLoadModule('/supabase/functions/agenda/slots.ts');
    const messages = [];
    let fail = false;
    const config = {
        db,
        site: 'https://c4.test',
        google: { clientId: '', secret: '', encryptionKey: '', redirect: 'https://c4.test/agenda' },
        mail: async (to, title, text) => {
            if (fail && to === 'guest@example.test') throw Error('SMTP');
            messages.push({ to, title, text });
        },
    };
    const call = async (action, params = {}, actor = '', extra = {}) => {
        const headers = actor ? { authorization: 'Bearer ' + actor } : extra;
        const res = await serveAgenda(
            new Request('https://c4.test/agenda', {
                method: 'POST',
                headers,
                body: JSON.stringify({ action, ...params }),
            }),
            config,
        );
        assert.deepEqual(errors, []);
        return res.json();
    };
    const host = {
        label: 'Equipe C4',
        slug: 'equipe',
        enabled: false,
        duration: 30,
        gap: 15,
        weekly: Array(7).fill([540, 1080]),
    };
    const date = today(Date.now() + day),
        slug = host.slug;
    const guest = { slug, name: 'Convidado', email: 'guest@example.test', subject: 'Teste' };
    assert.ok((await call('list')).error);
    assert.ok((await call('staffSlots', { date }, owner)).error);
    assert.ok((await call('save', { host }, owner)).ok);
    assert.ok((await call('slots', { slug, date })).error);
    assert.ok((await call('staffSlots', { date }, owner)).slots.length);
    host.enabled = true;
    assert.ok((await call('save', { host }, owner)).ok);
    assert.ok((await call('save', { host }, other)).error);
    assert.ok((await call('save', { host: { ...host, slug: 'outra' } }, other)).ok);
    assert.equal((await call('settings', {}, owner)).googleReady, false);
    assert.ok((await call('connect', {}, owner)).error);
    const { slots, host: publicHost } = await call('slots', { slug, date });
    assert.deepEqual(Object.keys(publicHost).sort(), ['duration', 'label', 'slug']);
    const [start, next, third] = slots;
    const { nonce } = await call('code', guest);
    const code = messages.pop().text.match(/\d{6}/)[0];
    assert.ok((await call('book', { ...guest, nonce, code, start, email: 'wrong@example.test' })).error);
    fail = true;
    const booked = await call('book', { ...guest, nonce, code, start, leadId: lead, projectId: 7 });
    assert.equal(booked.booking.notice_pending, true);
    assert.equal((await call('slots', { date, slug })).slots[0], next);
    assert.ok((await call('book', { ...guest, nonce, code, start: next })).error);
    const [record] = await rows('select * from agenda_bookings');
    assert.equal(record.lead_id, null);
    assert.equal(record.project_id, null);
    assert.ok((await call('tick')).error);
    const [{ secret }] = await rows('select secret from agenda_worker');
    const tick = () => call('tick', {}, '', { 'x-agenda-worker': secret });
    fail = false;
    await rows('update agenda_bookings set retry_at=now()');
    assert.ok((await tick()).ok);
    assert.equal(messages.length, 2);
    assert.ok(messages[1].text.includes('#reserva=' + record.manage_token));
    await assert.rejects(
        rows(`insert into agenda_bookings(owner_id,guest_name,guest_email,subject,start_at,end_at,reserved_until)
        select owner_id,guest_name,guest_email,subject,end_at,end_at+interval '1 hour',end_at+interval '1 hour' from agenda_bookings`),
        { code: '23P01' },
    );
    const token = record.manage_token;
    assert.ok((await call('manage', { token: record.id })).error);
    const managed = await call('manage', { token });
    assert.equal(managed.booking.version, 1);
    assert.ok(!JSON.stringify(managed).includes('guest@example.test'));
    assert.ok((await call('staffCancel', { id: record.id, version: 1 }, other)).error);
    assert.equal((await call('list', { team: true }, other)).bookings.length, 0);
    assert.ok((await call('staffBook', { ...guest, start, projectId: 7 }, other)).error);
    assert.ok((await call('staffBook', { ...guest, start, leadId: lead }, other)).ok);
    assert.ok((await call('move', { token, start: next, version: 1 })).ok);
    assert.ok((await call('cancel', { token, version: 1 })).error);
    assert.ok((await call('cancel', { token, version: 2 })).ok);
    assert.ok((await call('cancel', { token, version: 3 })).error);
    assert.equal((await call('slots', { date, slug })).slots[0], start);
    assert.ok((await call('staffBook', { ...guest, start: next, projectId: 7 }, owner)).ok);
    const item = (await call('list', { projectId: 7 }, owner)).bookings[0];
    assert.ok((await call('staffMove', { id: item.id, version: 1, start: third }, owner)).ok);
    assert.ok((await call('associate', { id: item.id, leadId: lead }, owner)).ok);
    assert.equal((await call('list', { leadId: lead, projectId: 7 }, owner)).bookings.length, 1);
    assert.equal((await call('list', { history: true }, owner)).bookings.length, 1);
    for (const role of ['cliente', 'leitor', 'desconhecido']) {
        otherRole = role;
        for (const action of ['save', 'list', 'staffBook', 'brain', 'settings'])
            assert.ok((await call(action, {}, other)).error);
    }
    otherRole = 'operacional';
    assert.ok((await call('list', { leadId: lead }, other)).error);
    assert.ok((await call('brain', {}, other)).error);
    otherRole = 'gestor';
    assert.equal((await call('list', { team: true }, other)).bookings.length, 2);
    const answer = await call('brain', { team: true, day: date }, other);
    assert.equal(answer.bookings.length, 2);
    assert.ok(!JSON.stringify(answer).includes('guest@example.test'));
    await rows("update agenda_bookings set start_at=now()+interval '40 min',retry_at=now() where id=$1", [
        item.id,
    ]);
    await tick();
    await tick();
    assert.equal(messages.filter((m) => m.title.includes('Lembrete')).length, 2);
    const totalSent = messages.length;
    await rows(
        `update agenda_bookings set start_at=now()-interval '2 hours',end_at=now()-interval '1 hour',
        reserved_until=now()-interval '1 hour',retry_at=now(),notice_pending=true where id=$1`,
        [item.id],
    );
    await tick();
    assert.equal(messages.length, totalSent);
    for (let i = 0; i < 2; i++) assert.ok((await call('code', guest)).nonce);
    assert.ok((await call('code', guest)).error);

    // Exercita a função completa com o cliente Google real e apenas a rede simulada.
    const { exchange, consent } = await vite.ssrLoadModule('/supabase/functions/agenda/google.ts');
    Object.assign(config.google, { clientId: 'mock', secret: 'mock', encryptionKey: 'a'.repeat(32) });
    const scope = new URL(consent(config.google, 'state')).searchParams.get('scope');
    const guestMeet = { ...guest, email: 'meet@example.test' };
    const meet = 'https://meet.google.com/abc-defg-hij';
    const originalFetch = globalThis.fetch;
    let mode = 'ready';
    const events = new Map();
    const invitations = [];
    globalThis.fetch = async (url, init) => {
        if (url.endsWith('/token')) return Response.json({ access_token: 't', refresh_token: 'r', scope });
        if (url.endsWith('/userinfo'))
            return Response.json({ verified_email: true, email: 'owner@example.test' });
        if (url.endsWith('/freeBusy')) return Response.json({ calendars: { primary: { busy: [] } } });
        if (init.method === 'DELETE') return new Response(null, { status: 204 });
        const id = new URL(url).pathname.split('/').pop();
        if (init.method === 'POST' || init.method === 'PATCH') {
            if (mode === 'error') return new Response(null, { status: 503 });
            const body = JSON.parse(init.body);
            invitations.push({ url, body });
            events.set(body.id || id, body);
            return Response.json({ ...body, hangoutLink: mode === 'ready' ? meet : null });
        }
        return Response.json({ ...events.get(id), hangoutLink: mode === 'ready' ? meet : null });
    };
    try {
        const credentials = await exchange(config.google, owner, 'test');
        await rows('update agenda_hosts set google_token=$1,google_email=$2 where owner_id=$3', [
            credentials.google_token,
            credentials.google_email,
            owner,
        ]);
        const [a, b, c, d, e] = (await call('staffSlots', { date }, owner)).slots;
        const retry = async () => {
            await rows('update agenda_bookings set retry_at=now() where guest_email=$1', [guestMeet.email]);
            await tick();
        };
        const mailTo = () => messages.splice(0).map((m) => m.to);
        const both = ['owner@example.test', guestMeet.email];
        messages.length = 0;
        const proof = await call('code', guestMeet);
        const pin = messages.pop().text.match(/\d{6}/)[0];
        const created = await call('book', { ...guestMeet, nonce: proof.nonce, code: pin, start: a });
        assert.equal(created.booking.google_invite, true);
        assert.equal(created.booking.notice_pending, false);
        assert.equal(created.booking.meet_url, meet);
        const privateToken = created.booking.manage_token;
        assert.ok(privateToken && (await call('manage', { token: privateToken })).booking);
        assert.equal(invitations.length, 1);
        assert.match(invitations[0].url, /sendUpdates=all/);
        assert.equal(invitations[0].body.attendees[0].email, guestMeet.email);
        assert.ok(!JSON.stringify([invitations, messages]).includes(privateToken));
        assert.deepEqual(mailTo(), ['owner@example.test']);
        await retry();
        assert.deepEqual(mailTo(), []);
        const moved = await call('move', { token: privateToken, version: 1, start: b });
        assert.equal(moved.booking.google_invite, false);
        assert.equal(messages[1].title.startsWith('Reunião reagendada'), true);
        assert.deepEqual(mailTo(), both);
        await call('cancel', { token: privateToken, version: 2 });
        assert.equal(messages[1].title.startsWith('Reunião cancelada'), true);
        assert.deepEqual(mailTo(), both);

        const staff = await call('staffBook', { ...guestMeet, start: a }, owner);
        assert.equal(staff.booking.google_invite, true);
        assert.ok(!('manage_token' in staff.booking) && !('google_event' in staff.booking));
        assert.deepEqual(mailTo(), ['owner@example.test']);
        await rows(
            "update agenda_bookings set start_at=now()+interval '40 min' where guest_email=$1 and not cancelled",
            [guestMeet.email],
        );
        await retry();
        assert.ok(messages[1].title.startsWith('Lembrete') && messages[1].text.includes(meet));
        assert.deepEqual(mailTo(), both);
        await retry();
        assert.deepEqual(mailTo(), []);

        mode = 'pending';
        const delayed = await call('staffBook', { ...guestMeet, start: c }, owner);
        assert.equal(delayed.booking.notice_pending, true);
        assert.deepEqual(mailTo(), []);
        mode = 'ready';
        await retry();
        assert.deepEqual(mailTo(), ['owner@example.test']);
        mode = 'pending';
        await call('staffBook', { ...guestMeet, start: d }, owner);
        assert.deepEqual(mailTo(), []);
        await retry();
        assert.deepEqual(mailTo(), both);
        mode = 'error';
        const failed = await call('staffBook', { ...guestMeet, start: e }, owner);
        assert.equal(failed.booking.google_invite, false);
        assert.ok(
            messages[1].title.startsWith('Reunião confirmada') && messages[1].text.includes('#reserva='),
        );
        assert.deepEqual(mailTo(), both);
        mode = 'ready';
        await retry();
        assert.deepEqual(mailTo(), []);
    } finally {
        globalThis.fetch = originalFetch;
    }
    console.log(
        'Agenda C4 OK • PostgreSQL, perfis, código, reserva, vínculos, histórico, reagendamento, cancelamento, lembrete e confirmação com e sem Meet.',
    );
} finally {
    await vite.close();
    await pg.close();
}
