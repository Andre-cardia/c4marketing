// Ensaio local a partir de docs/diagnostico-sistema-2026-12-15/conversa.mjs.
// Build em memória, sessão fictícia e interceptação de HTTP e WebSocket, inclusive send_text.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { chromium } from 'playwright';
import { build } from 'vite';
import react from '@vitejs/plugin-react';

const web = 'https://c4.test';
const api = 'https://conversas.supabase.test';
const user = { id: '11111111-1111-4111-8111-111111111111', email: 'teste@example.test',
    aud: 'authenticated', user_metadata: {} };
const profileId = '99999999-1234-4321-8234-999999999999';
const peerId = '88888888-1234-4321-8234-999999999999';
const homonyms = [
    { id: profileId, name: 'Teste', email: user.email, role: 'gestor' },
    { id: peerId, name: 'Teste', email: 'outra@example.test', role: 'operacional' },
];
const session = { user, token_type: 'bearer', access_token: 'local.session.demo',
    refresh_token: 'fake', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600 };
const instance = { id: '1', status: 'connected', label: 'Exemplo', evolution_instance_name: 'demo', webhook_configured: true };
const leads = ['A', 'B', 'C', 'D', 'E'].map(id => ({ id: 'lead-' + id, name: 'Lead ' + id, company_name: 'Empresa ' + id,
    owner_user_id:user.id, whatsapp:'11912345678', updated_at:'2026-12-10T15:00:00Z', stage_id:'nova', opened_at: '2026-12-10T15:00:00Z' }));
const conversations = ['A', 'B', 'C', 'D', 'E'].map((id, index) => ({
    id, instance_id: String(index + 1), contact_id: 'contato-' + id, status: 'open', unread_count: 0,
    instance: { ...instance, id: String(index + 1), status: id === 'C' ? 'disconnected' : 'connected' },
    contact: { id: 'contato-' + id, profile_name: 'Contato ' + id, whatsapp_jid: '00000' + index, lead_id: leads[index].id },
    updated_at: '2026-12-10T15:00:00Z',
    lead: leads[index], lead_id: leads[index].id,
}));
function message(id, body, index = 1) {
    const conversation = conversations.find(c => c.id === id);
    return {
        id: 'm' + String(index).padStart(5, '0'), conversation_id: id,
        instance_id: conversation.instance_id, contact_id: conversation.contact_id,
        direction: 'inbound', body, status: 'received',
        // Mesmo timestamp nos dois lados do limite da primeira página.
        sent_at: '2026-12-10T15:00:00.' + String(100000 + Math.floor((index - 1) / 4)).padStart(6, '0') + '+00:00',
    };
}

const unlinked = conversations[4];
Object.assign(unlinked, { unread_count: 1, last_message_at: message('E', '').sent_at, lead_id: null, lead: null });
unlinked.contact.lead_id = null;

function expectedSend(row, text) {
    return {
        action: 'send_text', conversationId: row.id, instanceId: row.instance_id, instanceName: row.instance.evolution_instance_name,
        senderNumber: row.instance.connected_number ?? null, contactId: row.contact_id, recipientJid: row.contact.whatsapp_jid,
        recipientNumber: row.contact.whatsapp_jid.split('@')[0], leadId: row.lead_id, text,
    };
}

// Executa o handler real com cliente de banco e fetch locais, sem carregar o módulo remoto do Supabase.
async function checkProviderBoundary() {
    const [{ output }] = await build({
        configFile: false, envFile: false, logLevel: 'error',
        plugins: [{
            name: 'supabase-ficticio', enforce: 'pre',
            resolveId(id) { if (id.startsWith('https://esm.sh/@supabase/')) return '\0client'; },
            load(id) { if (id === '\0client') return 'export const createClient = () => globalThis.testClient'; },
        }],
        build: { write: false, lib: { entry: 'supabase/functions/evolution-manager/index.ts', formats: ['es'] } },
    });
    let handler;
    let row = structuredClone(conversations[0]);
    const writes = [];
    const calls = [];
    const testClient = {
        auth: { getUser: () => ({ data: { user } }) },
        from(table) {
            let saved;
            return {
                select() { return this; }, eq() { return this; }, ilike() { return this; }, limit() { return this; },
                maybeSingle: () => ({ data: { ...user, role: 'gestor' } }),
                insert(data) { writes.push(data); saved = { ...data, id: 'receipt' }; return this; },
                single: () => ({ data: table === 'crm_chat_conversations' ? row : saved }),
            };
        },
    };
    runInNewContext(output.find(item => item.type === 'chunk').code, {
        testClient, TextEncoder, Response,
        Deno: { serve: fn => { handler = fn; }, env: { get: () => 'https://provider.test' } },
        fetch: async (url, options) => {
            calls.push({ url, ...JSON.parse(options.body) });
            return Response.json({ status: 'sent' });
        },
    });
    const invoke = body => handler(new Request(api, {
        method: 'POST', headers: { Authorization: 'Bearer local' }, body: JSON.stringify(body),
    }));
    const expected = expectedSend(row, 'Envio controlado');
    for (const mismatch of [
        { instanceId: '2' }, { instanceName: 'outra' }, { senderNumber: '999' },
        { contactId: 'contato-B' }, { recipientNumber: '111' }, { recipientJid: '222' },
        { number: '333' }, { leadId: null }, { leadId: undefined }, { leadId: 'outro' },
    ]) assert.equal((await invoke({ ...expected, ...mismatch })).status, 409);
    row.instance.status = 'disconnected';
    assert.equal((await invoke(expected)).status, 409);
    row.instance.status = 'connected';
    row.contact.phone_number_normalized = '111';
    assert.equal((await invoke(expected)).status, 409);
    delete row.contact.phone_number_normalized;
    row.lead_id = null;
    assert.equal((await invoke({ ...expected, leadId: null })).status, 409);
    assert.equal(calls.length, 0);
    assert.equal(writes.length, 0);
    row.contact.lead_id = null;
    assert.equal((await invoke({ ...expected, leadId: null })).status, 200);
    assert.deepEqual(calls, [{ url: 'https://provider.test/message/sendText/demo', number: '000000', text: 'Envio controlado' }]);
    assert.equal(writes.length, 1);
    assert.equal(writes[0].lead_id, null);
    row.contact.whatsapp_jid = '77777@lid';
    row.contact.phone_number_normalized = '55555';
    assert.equal((await invoke({ ...expectedSend(row, 'Teste LID'), recipientNumber:'55555' })).status, 200);
    assert.equal(calls[1].number, '55555');
    assert.equal(writes[1].recipient_jid, '77777@lid');
    assert.equal(writes[1].metadata.dialed_jid, '55555@s.whatsapp.net');
    console.log('OK · função Evolution isolada, nenhuma chamada ou gravação em caso de divergência');
}
await checkProviderBoundary();

const { output } = await build({
    configFile: false, envFile: false, plugins: [react()], logLevel: 'error',
    resolve: { alias: { '@': process.cwd() } },
    define: { 'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(api),
        'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify('local') },
    build: { write: false },
});
const assets = new Map(output.map(item => ['/' + item.fileName, item]));
const browser = await chromium.launch({
    channel: existsSync(chromium.executablePath()) ? undefined : 'chrome',
    args: ['--host-resolver-rules=MAP * ~NOTFOUND'],
});

let role = 'gestor';
let activeProfile = profileId;
let expired = false;
let total = 301;
let backfill = false;
let listReads = 0;
const unreadWrites = [];
const sent = [];
const reads = [];
const errors = [];
const scheduled = new Map();
function nextRequest(key, { wait = false, error, rows } = {}) {
    assert(!scheduled.has(key), 'Já há uma resposta pendente para ' + key);
    let release;
    const paused = wait ? new Promise(resolve => { release = resolve; }) : Promise.resolve();
    scheduled.set(key, { paused, error, rows });
    return release;
}
async function take(key) {
    const task = scheduled.get(key);
    scheduled.delete(key);
    await task?.paused;
    return task ?? {};
}

function history(id, params) {
    assert.equal(params.get('order'), 'sent_at.desc,id.desc');
    assert.equal(params.get('limit'), '301');
    let rows = id === 'D'
        ? Array.from({ length: total }, (_, i) => message(id, 'Histórico D ' + (i + 1), i + 1)).reverse()
        : [message(id, 'Histórico de ' + id)];
    if (id === 'D' && backfill) {
        rows.push(message(id, 'Histórico D 0', 0));
        rows.find(row => row.id === 'm00002').body = 'Histórico D corrigido';
    }
    const cursor = params.get('or');
    if (cursor) {
        const match = cursor.match(/^\(sent_at\.lt\.([^,]+),and\(sent_at\.eq\.([^,]+),id\.lt\.([^)]+)\)\)$/);
        assert(match && match[1] === match[2], 'Cursor inválido: ' + cursor);
        const [, date, , messageId] = match;
        rows = rows.filter(row => row.sent_at < date || (row.sent_at === date && row.id < messageId));
    }
    return rows.slice(0, Number(params.get('limit')));
}

try {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', error => errors.push(error));
    await context.routeWebSocket('**/*', () => {});
    // Controle apenas a atualização de 15 s. O relógio de autenticação continua normal.
    await page.addInitScript(() => {
        const timers = new Map();
        const set = window.setInterval.bind(window);
        const clear = window.clearInterval.bind(window);
        let key = -1;
        window.setInterval = (callback, ms, ...args) => {
            if (ms !== 15000) return set(callback, ms, ...args);
            timers.set(--key, () => callback(...args));
            return key;
        };
        window.clearInterval = id => { if (!timers.delete(id)) clear(id); };
        window.tick15s = () => timers.forEach(callback => callback());
    });
    await context.route('**/*', async route => {
        const req = route.request();
        const { origin, pathname, searchParams } = new URL(req.url());
        try {
            if (origin === web) {
                const asset = assets.get(req.isNavigationRequest() ? '/index.html' : pathname);
                if (!asset) return route.fulfill({ status: 204 });
                const contentType = asset.type === 'chunk' ? 'application/javascript'
                    : pathname.endsWith('.css') ? 'text/css' : 'text/html';
                return route.fulfill({ contentType, body: asset.code ?? asset.source });
            }
            if (origin === 'https://cdn.tailwindcss.com') {
                return route.fulfill({ contentType: 'application/javascript', body: 'window.tailwind={}' });
            }
            if (origin !== api) return route.abort();
            const headers = { 'access-control-allow-origin': '*', 'access-control-allow-methods': '*',
                'access-control-allow-headers': '*' };
            if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
            const reply = (json, status = 200) => route.fulfill({ headers, json, status });
            if (pathname.startsWith('/auth/')) return reply(pathname.endsWith('/token') ? session : user);
            const resource = pathname.split('/').at(-1);
            if (resource === 'current_app_profile') return reply({ auth_id: user.id,
                id: activeProfile, email: user.email, name: 'Teste', role });
            if (resource === 'app_users' && searchParams.has('order') && searchParams.get('order') === 'created_at.desc') {
                return reply([...homonyms, { id: 'reserved', name: 'Pessoa reservada', email:'admin@example.test', role:'admin' }]);
            }
            if (resource === 'task_assignee_options') return reply(homonyms);
            if (resource === 'operational_projects') return reply([{ id:7, company_name:'Projeto', status:'Ativo' }]);
            if (resource === 'project_tasks') {
                if (req.method() === 'PATCH') {
                    assert.equal(searchParams.get('id'),'eq.own');
                    assert.equal(searchParams.get('project_id'),'eq.7');
                    assert.equal(searchParams.get('task_version'),'eq.2');
                    const body = req.postDataJSON();
                    assert.equal(body.assignee_profile_id, peerId);
                    assert(!('assignee' in body || 'created_by' in body || 'due_date' in body));
                    return reply(null);
                }
                if (searchParams.has('assignee_profile_id')) {
                    assert.equal(searchParams.get('assignee_profile_id'), 'eq.' + profileId);
                    assert.equal(searchParams.has('assignee'), false);
                }
                const task = { status:'in_progress', project_id:7, priority:'medium', assignee:'Nome antigo',
                    task_version:2, created_by:'Teste', created_by_profile_id:peerId, description:'Teste', due_date:'2027-01-01' };
                return reply([{ ...task, id:'own', title:'Minha tarefa', assignee_profile_id:profileId },
                    { ...task, id:'peer', title:'Tarefa do homônimo', assignee:'Teste', assignee_profile_id:peerId },
                    { ...task, id:'old', title:'Vínculo ambíguo', assignee:'Teste', assignee_profile_id:null }]);
            }
            if (resource === 'notices' && req.method() === 'POST') {
                const { rows } = await take('post-notice');
                return reply({ ...req.postDataJSON(), id:'sent', ...rows[0] });
            }
            if (resource === 'notices') {
                const notice = { author_name:'Sistema', priority:'normal', created_at:'2026-12-10T15:00:00Z', visibility:'profile' };
                return reply([{ ...notice, id:'mine', recipient_profile_id:profileId, message:'Aviso meu' },
                    { ...notice, id:'other', recipient_profile_id:peerId, message:'Aviso de outra pessoa' },
                    { ...notice, id:'old', recipient_profile_id:null, message:'Sem destinatário' }]);
            }
            if (resource === 'agenda' && req.postDataJSON().action === 'associate') {
                assert.equal(req.postDataJSON().leadId,'lead-A');
                await take('associate');
                return reply({ association:null });
            }
            if (resource === 'agenda') return reply({ bookings: [{
                id:'reuniao', subject:'Reunião de teste', lead_id:'lead-B', start_at:'2027-01-01T12:00:00Z',
                end_at:'2027-01-01T13:00:00Z', agenda_hosts:{label:'Equipe'}, version:1,
            }] });
            if (resource === 'crm_pipeline_stages') return reply([{ id:'nova', key:'new_lead', name:'Nova' }]);
            if (resource === 'crm_leads' && searchParams.has('id')) {
                assert.equal(searchParams.get('archived_at'), 'is.null');
                const item = leads.find(row => 'eq.' + row.id === searchParams.get('id'));
                if (req.method() === 'PATCH') {
                    assert.equal(searchParams.get('updated_at'), 'eq.' + item.updated_at);
                    assert.equal(searchParams.get('stage_id'), 'eq.' + item.stage_id);
                    await take('save-lead');
                    return reply({ ...item, updated_at:'2026-12-11T15:00:00Z' });
                }
                const { error, rows } = await take('lookup-' + item?.id);
                if (error) return reply({ message:error }, 400);
                return reply((rows ? rows[0] : item) ?? null);
            }
            if (resource === 'crm_lead_activities') {
                const id = searchParams.get('lead_id')?.slice(3);
                const task = await take('details-' + id);
                return reply(task.rows ?? [{ id:'activity', lead_id:id, summary:'Atividade ' + id,
                    activity_type:'note', created_at:'2026-12-10T15:00:00Z' }]);
            }
            if (resource === 'evolution-manager') {
                const body = req.postDataJSON();
                if (body.action === 'overview') {
                    const { error, rows } = await take('overview');
                    if (error) return reply({ error }, 503);
                    if (expired) return reply({ error: 'JWT expired' }, 401);
                    if (rows) return reply(rows);
                    return reply({ instance, config: { isConfigured: true, hasApiKey: true, hasApiBaseUrl: true, hasWebhookToken: true } });
                }
                assert.equal(body.action, 'send_text');
                sent.push(body);
                const { error, rows } = await take('send');
                if (error) return reply({ error }, 400);
                return reply({ message: rows?.[0] ?? {
                    ...message(body.conversationId, body.text, 900), direction: 'outbound', status: 'sent', lead_id: body.leadId,
                } });
            }
            if (resource === 'crm_chat_messages') {
                const id = searchParams.get('conversation_id')?.slice(3);
                const rows = history(id, searchParams);
                reads.push(id);
                const task = await take(id);
                if (task.error) return reply({ message: task.error }, 400);
                return reply(task.rows ?? rows);
            }
            if (resource === 'crm_chat_conversations') {
                if (req.method() === 'PATCH') {
                    const id = searchParams.get('id')?.slice(3);
                    const row = conversations.find(item => item.id === id);
                    assert(row);
                    assert.equal(searchParams.get('instance_id'), 'eq.' + row.instance_id);
                    assert.equal(searchParams.get('contact_id'), 'eq.' + row.contact_id);
                    assert(searchParams.get('select'));
                    const payload = req.postDataJSON();
                    if ('unread_count' in payload) {
                        unreadWrites.push(id);
                        await take('mark-read');
                        if (['last_message_at', 'updated_at', 'unread_count'].some(
                            field => searchParams.get(field) !== 'eq.' + row[field])) return reply([]);
                    } else {
                        const task = await take('save');
                        if (task.rows) return reply(task.rows);
                    }
                    Object.assign(row, payload);
                    row.lead_id ??= row.contact.lead_id;
                    row.contact.lead_id = row.lead_id;
                    row.lead = leads.find(item => item.id === row.lead_id) ?? null;
                    return reply([row]);
                }
                listReads++;
                const task = await take('conversations');
                return reply(task.rows ?? conversations);
            }
            const items = { app_users: [{ ...user, full_name: 'Teste', name: 'Teste', role }],
                crm_chat_instances: [instance], crm_leads: leads.filter(lead => lead.id !== 'lead-B') }[resource] ?? [];
            return reply(req.headers().accept?.includes('vnd.pgrst.object') ? items[0] ?? null : items);
        } catch (error) {
            errors.push(error);
            await route.abort();
        }
    });

    await page.goto(web);
    await page.locator('input[type=email]').fill(user.email);
    await page.locator('input[type=password]').fill('local-demo');
    await page.locator('button[type=submit]').click();
    await page.waitForURL(web + '/dashboard');
    const button = name => page.getByRole('button', { name, exact: true });
    const input = page.locator('section form textarea');
    const send = button('Enviar');
    const refresh = button('Atualizar chat');
    const older = button('Carregar mensagens anteriores');
    const lead = page.getByLabel('Lead vinculado', { exact: true });
    const status = page.getByLabel('Status da conversa', { exact: true });
    const assignee = page.getByLabel('Responsável', { exact: true });
    const title = page.locator('section h2').first();
    const select = async id => {
        await page.getByRole('button', { name: new RegExp('Contato ' + id) }).first().evaluate(el => el.click());
        assert.equal(await title.textContent(), 'Contato ' + id);
    };
    const loaded = id => page.getByText('Histórico de ' + id, { exact: true }).waitFor();
    const isRead = id => r => r.url().includes('/crm_chat_messages') && r.url().includes('eq.' + id);
    const isSend = r => r.url().includes('/evolution-manager') && r.request().postDataJSON()?.action === 'send_text';
    const settle = async () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const releaseAndWait = async (release, matcher) => {
        const response = page.waitForResponse(matcher);
        release();
        await (await response).finished();
        await settle();
    };
    async function expectDraft(id, text, linked = 'lead-' + id) {
        assert.equal(await title.textContent(), 'Contato ' + id);
        assert.equal(await input.inputValue(), text);
        assert.equal(await lead.inputValue(), linked);
        assert.equal(await page.getByText('Histórico de ' + (id === 'A' ? 'B' : 'A'), { exact: true }).count(), 0);
    }

    const isList = r => r.url().includes('/crm_chat_conversations') && !r.url().includes('id=eq.');
    const slowInitialList = nextRequest('conversations', { wait: true });
    const started = page.waitForRequest(isList);
    const staleA = nextRequest('A', { wait: true, rows: [message('A', 'Resposta antiga de A')] });
    const first = page.waitForRequest(isRead('A'));
    await page.goto(web + '/crm-chat');
    await started;
    await page.evaluate(() => { window.tick15s(); window.tick15s(); });
    await releaseAndWait(slowInitialList, isList);
    await first;
    assert.equal(listReads, 1);
    console.log('OK · carga inicial preservada por dois ciclos de atualização');
    await input.fill('Rascunho A');
    assert(await send.isDisabled());
    await input.evaluate(el => el.form.requestSubmit());
    await lead.selectOption('lead-E');
    await select('B');
    await loaded('B');
    await expectDraft('B', '');
    await input.fill('Rascunho B');
    await select('A');
    await loaded('A');
    await releaseAndWait(staleA, isRead('A'));
    await expectDraft('A', 'Rascunho A', 'lead-E');
    assert.equal(await page.getByText('Resposta antiga de A').count(), 0);
    assert(await send.isDisabled());
    await lead.selectOption('');
    assert(await send.isDisabled());
    assert(await button('Salvar contexto').isDisabled());
    await input.evaluate(el => el.form.requestSubmit());
    await lead.selectOption('lead-E');
    const save = button('Salvar contexto');
    for (const rows of [[], [{ ...conversations[0], assigned_user_id: null }]]) {
        nextRequest('save', { rows });
        await save.click();
        await page.getByText(/Não foi possível confirmar o contexto salvo/).waitFor();
        assert(await send.isDisabled());
        assert.equal(await page.getByText('Contexto da conversa atualizado.').count(), 0);
    }
    await save.click();
    await page.getByText('Contexto da conversa atualizado.').waitFor();
    assert(await send.isEnabled());
    assert.equal(sent.length, 0);

    for (let i = 0; i < 50; i++) {
        const staleB = nextRequest('B', { wait: true, error: i % 2 ? 'Sessão expirada' : undefined });
        const waiting = page.waitForRequest(isRead('B'));
        await select('B');
        await waiting;
        await expectDraft('B', 'Rascunho B');
        assert(await send.isDisabled());
        await select('A');
        await loaded('A');
        await releaseAndWait(staleB, isRead('B'));
        await expectDraft('A', 'Rascunho A', 'lead-E');
        assert(await send.isEnabled());
        assert.equal(await page.getByRole('alert').count(), 0);
    }
    console.log('OK · 100 alternâncias, rascunhos por contato, respostas e erros obsoletos');

    const slowSend = nextRequest('send', { wait: true });
    const sending = page.waitForResponse(isSend);
    await send.click();
    assert(await send.isDisabled());
    await input.evaluate(el => el.form.requestSubmit());
    await input.fill('Nova edição A');
    await select('B');
    await loaded('B');
    await expectDraft('B', 'Rascunho B');
    assert(await send.isEnabled());
    slowSend();
    await (await sending).finished();
    await settle();
    assert.deepEqual(sent[0], expectedSend(conversations[0], 'Rascunho A'));
    await expectDraft('B', 'Rascunho B');
    await select('A');
    await loaded('A');
    await expectDraft('A', 'Nova edição A', 'lead-E');
    await select('B');
    await loaded('B');
    nextRequest('send', { error: 'Envio fictício recusado' });
    await send.click();
    await page.getByText(/Envio fictício recusado/).waitFor();
    await expectDraft('B', 'Rascunho B');
    assert(await send.isDisabled());
    await button('Rever histórico').click();
    await page.getByText(/Envio fictício recusado/).waitFor({ state: 'detached' });
    assert(await send.isEnabled());
    await send.click();
    await page.waitForFunction(() => document.querySelector('section form textarea').value === '');
    assert.equal(sent.length, 3);
    assert.deepEqual(sent[2], expectedSend(conversations[1], 'Rascunho B'));
    const failedSend = nextRequest('send', { wait: true, error: 'Erro tardio de B' });
    await input.fill('Novo texto B');
    await send.click();
    await select('A');
    await loaded('A');
    await releaseAndWait(failedSend, isSend);
    await expectDraft('A', 'Nova edição A', 'lead-E');
    assert.equal(await page.getByText(/Erro tardio de B/).count(), 0);
    await select('B');
    await loaded('B');
    await page.getByText(/Erro tardio de B/).waitFor();
    await expectDraft('B', 'Novo texto B');
    nextRequest('send', { rows: [{ ...message('A', 'Destino incorreto'), direction: 'outbound', status: 'sent' }] });
    await send.click();
    await page.getByText(/Não foi possível confirmar o envio/).waitFor();
    await expectDraft('B', 'Novo texto B');
    assert(await send.isDisabled());
    console.log('OK · envio tardio, nova edição, instância de origem, erro e retomada');

    await select('C');
    await loaded('C');
    assert(await input.isDisabled());
    assert(await send.isDisabled());
    nextRequest('A', { error: 'Falha de leitura simulada' });
    await select('A');
    await page.getByText(/Falha de leitura simulada/).waitFor();
    await expectDraft('A', 'Nova edição A', 'lead-E');
    assert(await send.isDisabled());
    await button('Tentar novamente').click();
    await loaded('A');
    assert(await send.isEnabled());
    nextRequest('A', { rows: [message('B', 'Histórico trocado')] });
    await refresh.click();
    await page.getByText(/Não foi possível confirmar o histórico/).waitFor();
    assert.equal(await page.getByText('Histórico trocado').count(), 0);
    assert(await send.isDisabled());
    await button('Tentar novamente').click();
    await page.getByText(/Não foi possível confirmar o histórico/).waitFor({ state: 'detached' });
    assert(await send.isEnabled());
    await status.selectOption('pending');
    const staleList = nextRequest('conversations', { wait: true, rows: structuredClone(conversations) });
    const refreshing = page.waitForRequest(isList);
    await page.evaluate(() => window.tick15s());
    await refreshing;
    await button('Salvar contexto').click();
    await page.getByText('Contexto da conversa atualizado.').waitFor();
    await releaseAndWait(staleList, isList);
    await expectDraft('A', 'Nova edição A', 'lead-E');
    assert.equal(conversations[0].lead_id, 'lead-E');
    assert.equal(await status.inputValue(), 'pending');
    assert.equal(conversations[1].lead_id, 'lead-B');
    console.log('OK · desconexão, leitura inválida, retentativa e atualização concorrente ao salvamento');

    nextRequest('E', { error: 'Falha na leitura de E' });
    await select('E');
    await page.getByText(/Falha na leitura de E/).waitFor();
    assert.deepEqual(unreadWrites, []);
    const slowE = nextRequest('E', { wait: true, rows: [message('E', 'Histórico diferente', 10)] });
    const waitingE = page.waitForRequest(isRead('E'));
    await button('Tentar novamente').click();
    await waitingE;
    assert.deepEqual(unreadWrites, []);
    await releaseAndWait(slowE, isRead('E'));
    assert.deepEqual(unreadWrites, []);
    const isAck = r => r.url().includes('/crm_chat_conversations') && r.url().includes('unread_count=eq.');
    const delayedAck = nextRequest('mark-read', { wait: true });
    const acknowledging = page.waitForRequest(isAck);
    await refresh.click();
    await acknowledging;
    // Nova chegada com a mesma hora de envio. A condição pela versão e pelo contador deve protegê-la.
    Object.assign(unlinked, { unread_count: 2, updated_at: '2026-12-10T15:00:01Z' });
    await releaseAndWait(delayedAck, isAck);
    assert.equal(unlinked.unread_count, 2);
    const freshList = page.waitForResponse(isList);
    await button('Atualizar').click();
    await (await freshList).finished();
    await settle();
    assert.deepEqual(unreadWrites, ['E']);
    const ack = page.waitForResponse(isAck);
    await refresh.click();
    await (await ack).finished();
    assert.equal(unlinked.unread_count, 0);
    console.log('OK · leitura confirmada, falha, versão divergente e chegada durante o zeramento');

    nextRequest('save', { rows: [{ ...unlinked, assigned_user_id: null, lead_id: 'lead-A' }] });
    await save.click();
    await page.getByText(/Não foi possível confirmar o contexto salvo/).waitFor();
    await input.fill('Texto sem vínculo');
    assert(await send.isDisabled());
    await save.click();
    await page.getByText('Contexto da conversa atualizado.').waitFor();
    nextRequest('send', { rows: [{ ...message('E', 'Vínculo inesperado'), direction: 'outbound', status: 'sent', lead_id: 'lead-A' }] });
    await send.click();
    await page.getByText(/Não foi possível confirmar o envio/).waitFor();
    assert.equal(sent.at(-1).leadId, null);
    await expectDraft('E', 'Texto sem vínculo', '');
    console.log('OK · confirmação de vínculo nulo obrigatória no contexto e no recibo');

    const messages = page.locator('section p').filter({ hasText: /^Histórico D / });
    const expectWindow = async (from, to) => {
        await page.getByText('Histórico D ' + to, { exact: true }).waitFor();
        assert.deepEqual(await messages.allTextContents(), Array.from({ length: to - from + 1 }, (_, i) => 'Histórico D ' + (from + i)));
    };
    await select('D');
    await expectWindow(2, 301);
    await input.fill('Mensagem em edição');
    await status.selectOption('pending');
    await lead.selectOption('lead-D');
    await assignee.selectOption(user.id);
    const label = page.getByPlaceholder('Ex: WhatsApp Comercial');
    await label.fill('Nome em edição');
    nextRequest('D', { error: 'Falha na busca de anteriores' });
    await older.click();
    await page.getByText(/Falha na busca de anteriores/).waitFor();
    await expectWindow(2, 301);
    assert(await send.isDisabled());
    const slowPage = nextRequest('D', { wait: true });
    const paging = page.waitForRequest(isRead('D'));
    await button('Tentar novamente').click();
    await paging;
    total = 302;
    await page.evaluate(() => window.tick15s());
    slowPage();
    await expectWindow(1, 302);
    assert.equal(await older.count(), 0);
    assert.equal(await input.inputValue(), 'Mensagem em edição');
    assert.equal(await title.textContent(), 'Contato D');
    assert.equal(await status.inputValue(), 'pending');
    assert.equal(await lead.inputValue(), 'lead-D');
    assert.equal(await assignee.inputValue(), user.id);
    assert.equal(await label.inputValue(), 'Nome em edição');
    await input.focus();
    await input.evaluate(el => el.setSelectionRange(1, 6));
    nextRequest('D', { error: 'Falha na atualização automática' });
    await page.evaluate(() => window.tick15s());
    await page.getByText(/Falha na atualização automática/).waitFor();
    assert(await send.isDisabled());
    await expectWindow(1, 302);
    total = 609;
    await page.evaluate(() => window.tick15s());
    await expectWindow(1, 609);
    assert.deepEqual(await input.evaluate(el => [document.activeElement === el, el.selectionStart, el.selectionEnd]), [true, 1, 6]);
    assert(await send.isEnabled());
    backfill = true;
    await page.evaluate(() => window.tick15s());
    await page.getByText('Histórico D 0', { exact: true }).waitFor();
    const all = await messages.allTextContents();
    assert.equal(all.length, 610);
    assert.equal(new Set(all).size, 610);
    assert.deepEqual(all.slice(0, 4), ['Histórico D 0', 'Histórico D 1', 'Histórico D corrigido', 'Histórico D 3']);
    console.log('OK · inserção e correção retroativas fora das últimas 300 mensagens');
    console.log('OK · 301 mensagens, desempate, paginação e atualização de 15 s, 609 sem lacunas nem duplicatas');

    expired = true;
    await page.evaluate(() => window.tick15s());
    await button('Executar diagnóstico').waitFor();
    assert(await input.isDisabled());
    assert(await send.isDisabled());
    assert.equal(await input.inputValue(), 'Mensagem em edição');
    expired = false;
    for (role of ['admin', 'comercial']) {
        await page.reload();
        await loaded('A');
        assert.equal(await input.inputValue(), '');
        await input.fill('Teste de perfil ' + role);
        await page.locator('section form button[type=submit]:enabled').waitFor();
    }
    role = 'gestor';
    await page.goto(web + '/users');
    const reserved = page.getByRole('row').filter({ hasText:'Pessoa reservada' });
    await reserved.getByText('admin · reservado').waitFor();
    assert.equal(await reserved.locator('select,button').count(), 0);
    assert.equal(await page.locator('select option[value=admin]').count(), 0);
    await page.goto(web + '/dashboard');
    await page.getByText('Aviso meu', { exact:true }).waitFor();
    assert.equal(await page.getByText(/Aviso de outra pessoa|Sem destinatário/).count(),0);
    await button('Novo aviso').click();
    const noticeText = page.locator('#notice-text');
    await noticeText.fill('Rascunho do aviso');
    await button('Importante').click();
    for (const wrongReceipt of [{ message:'Outro aviso' }, { priority:'normal' }]) {
        const release = nextRequest('post-notice',{ wait:true, rows:[wrongReceipt] });
        const posted = r => r.url().includes('/notices') && r.method() === 'POST';
        const started = page.waitForRequest(posted);
        await button('Publicar aviso').click();
        await started;
        assert(await noticeText.isDisabled());
        assert(await button('Normal').isDisabled());
        await releaseAndWait(release, r => posted(r.request()));
        await page.getByText(/Publicação não confirmada/).waitFor();
        assert.equal(await noticeText.inputValue(),'Rascunho do aviso');
        assert.equal(await button('Importante').getAttribute('aria-pressed'),'true');
    }
    await button('Fechar aviso').click();
    await page.goto(web + '/account');
    await page.getByText('Minha tarefa', { exact:true }).waitFor();
    assert.equal(await page.getByText(/Tarefa do homônimo|Vínculo ambíguo/).count(),0);
    await button('Abrir').click();
    const responsible = page.getByLabel('Responsável', { exact: true });
    await responsible.locator('option[value="' + peerId + '"]').waitFor({ state:'attached' });
    assert.equal(await responsible.inputValue(),profileId);
    assert(await page.locator('input[type=date]').first().isDisabled());
    await responsible.selectOption(peerId);
    const rejected = page.waitForEvent('dialog').then(async dialog => {
        assert.match(dialog.message(),/não confirmada/);
        await dialog.dismiss();
    });
    await button('Salvar').click();
    await rejected;
    assert.equal(await responsible.inputValue(),peerId);
    console.log('OK · admin reservado, identidade de perfil, homônimos, avisos e edição sem recibo');

    nextRequest('overview', { rows: { instance } });
    await page.goto(web + '/crm-chat');
    await loaded('A');
    await page.getByText(/integração de mensagens retornou dados incompletos/).waitFor();
    assert(await send.isDisabled());
    assert(await button('Abrir CRM').isEnabled());

    nextRequest('overview', { error:'Provedor indisponível' });
    await page.goto(web + '/crm-chat');
    await loaded('A');
    assert(await send.isDisabled());
    assert(await button('Abrir CRM').isEnabled());
    const confirmed = conversations[0].lead_id;
    await lead.selectOption('lead-C');
    await button('Abrir CRM').click();
    await page.waitForURL(web + '/crm?lead_id=' + confirmed);
    await page.getByText('Atividade ' + confirmed).waitFor();
    await page.getByPlaceholder('Resumo da interação').fill('Rascunho restrito');
    const slowDetails = nextRequest('details-lead-A', { wait:true });
    const matchingDetails = r => r.url().includes('crm_lead_activities') && r.url().includes('eq.lead-A');
    const slowStarted = page.waitForRequest(matchingDetails);
    const open = id => page.locator('[draggable=true]').getByText('Lead ' + id,{exact:true}).click();
    await open('A');
    await slowStarted;
    await open('D');
    await page.getByText('Atividade lead-D').waitFor();
    await releaseAndWait(slowDetails,matchingDetails);
    assert.equal(await page.getByText('Atividade lead-A').count(),0);
    assert.equal(await page.getByPlaceholder('Resumo da interação').inputValue(),'');
    await page.goBack();
    await page.getByText('Atividade lead-A').waitFor();
    const card = id => page.locator('[draggable]').filter({hasText:'Lead ' + id});
    await card('A').getByRole('button',{name:'Editar'}).click();
    const pendingSave = nextRequest('save-lead',{ wait:true });
    const savingLead = r => r.url().includes('/crm_leads') && r.method() === 'PATCH';
    const saveStarted = page.waitForRequest(savingLead);
    await button('Salvar alterações').click();
    await saveStarted;
    await button('Cancelar').click();
    await card('D').getByRole('button',{name:'Editar'}).click();
    const nameD = page.locator('input[value="Lead D"]');
    await nameD.fill('Alteração de D');
    await releaseAndWait(pendingSave, r => savingLead(r.request()));
    assert.equal(await page.locator('input[value="Alteração de D"]').count(),1);
    await button('Cancelar').click();
    nextRequest('lookup-lead-C',{error:'Leitura recusada'});
    await open('C');
    await page.getByRole('alert').filter({hasText:'Oportunidade indisponível'}).waitFor();
    assert.equal(await card('C').getAttribute('draggable'),'false');
    assert.equal(await card('C').getByRole('button',{name:'Editar'}).count(),0);
    nextRequest('lookup-lead-C',{rows:[]});
    await button('Tentar novamente').click();
    await card('C').waitFor({state:'detached'});
    console.log('OK · CRM disponível sem provedor, editor isolado por abertura e bloqueio de card desatualizado');
    await page.goto(web + '/meetings');
    await button('Vincular').click();
    const leadChoice = page.locator('select[name=lead]');
    await leadChoice.selectOption('lead-A');
    const association = nextRequest('associate',{ wait:true });
    const isAssociation = r => r.url().includes('/agenda') && r.postDataJSON()?.action === 'associate';
    const linking = page.waitForRequest(isAssociation);
    await button('Salvar vínculos').click();
    await linking;
    assert(await button('Histórico').isDisabled());
    assert(await leadChoice.isDisabled());
    await releaseAndWait(association,r => isAssociation(r.request()));
    await page.getByText(/Alteração não confirmada/).waitFor();
    assert.equal(await leadChoice.inputValue(),'lead-A');
    await button('Voltar').click();
    await page.getByRole('link',{ name:'Abrir lead no CRM' }).click();
    await page.waitForURL(web + '/crm?lead_id=lead-B');
    await page.getByText('Atividade lead-B').waitFor();
    await page.goto(web + '/crm?lead_id=inacessivel');
    await page.getByRole('alert').filter({hasText:'Oportunidade indisponível'}).waitFor();
    assert.equal(await page.getByText(/Atividade lead-/).count(),0);
    assert.equal(await page.getByPlaceholder('Resumo da interação').count(),0);
    console.log('OK · retorno pelo vínculo confirmado do chat e da agenda, resposta atrasada e lead indisponível');

    const originalSize = page.viewportSize()
    await page.setViewportSize({width:360,height:740})
    const sentBeforeReceipt = sent.length
    const queued={ ...message('A','Mensagem repetida'), external_message_id:'EXT-665',direction:'outbound',status:'queued' }
    const pending = () => nextRequest('A',{rows:[queued]})
    pending()
    await page.goto(web+'/crm-chat')
    const details = page.getByText('Conferir recibo')
    await details.focus()
    await page.keyboard.press('Enter')
    await page.getByText('EXT-665').waitFor()
    await page.keyboard.press('Tab')
    const verifyReceipt = button('Atualizar histórico sem enviar')
    assert(await verifyReceipt.evaluate(el => el === document.activeElement))
    await input.fill('Mensagem repetida')
    await page.getByText(/Já existe uma saída igual/).waitFor()
    assert(await send.isDisabled())
    await input.evaluate(el=>el.form.requestSubmit())
    assert.equal(sent.length,sentBeforeReceipt)
    await select('B')
    await loaded('B')
    assert.equal(await page.getByText('Conferir recibo').count(),0)
    await input.fill('Mensagem repetida')
    assert(await send.isEnabled())
    pending()
    await select('A')
    await page.getByText('Conferir recibo').waitFor()
    pending()
    await page.reload()
    await page.getByText('Conferir recibo').click()
    await page.getByText('EXT-665').waitFor()
    nextRequest('A',{rows:[{...queued,status:'delivered',metadata:{receipt:{status:'delivered'}}}]})
    await button('Atualizar histórico sem enviar').click()
    await page.getByText('Entregue',{exact:true}).waitFor()
    assert.equal(sent.length,sentBeforeReceipt)
    assert.deepEqual(errors,[])
    // Simular a notificação de login em outra aba, sem recarregar a tela.
    pending()
    await refresh.click()
    await page.getByText(/Entrega pendente/).waitFor()
    await input.fill('Rascunho privado da sessão anterior')
    if (!await verifyReceipt.isVisible()) await details.press('Enter')
    const lateReceipt = nextRequest('A',{wait:true,rows:[{...queued,status:'read'}]})
    const requested = page.waitForRequest(isRead('A'))
    await verifyReceipt.press('Enter')
    await requested
    assert(await verifyReceipt.isDisabled())
    const previousUser = {...user}
    const switchAccount = async (account, profile) => {
        Object.assign(user,account)
        activeProfile = profile
        await page.evaluate(session => {
            const key = Object.keys(localStorage).find(k => k.endsWith('-auth-token'))
            if (!key) throw Error('Sessão simulada ausente')
            localStorage.setItem(key, JSON.stringify(session))
            const channel = new BroadcastChannel(key)
            channel.postMessage({event:'SIGNED_IN',session})
            channel.close()
        },{...session,access_token:'local.'+profile+'.demo'})
    }
    await switchAccount({id:'22222222-2222-4222-8222-222222222222',email:homonyms[1].email},peerId)
    await loaded('A')
    assert.equal(await details.count(),0)
    assert.equal(await input.inputValue(),'')
    await input.fill('Rascunho da segunda conta')
    await releaseAndWait(lateReceipt,isRead('A'))
    assert.equal(await details.count(),0)
    assert.equal(await input.inputValue(),'Rascunho da segunda conta')
    const restoredAccount = page.waitForResponse(isRead('A'))
    await switchAccount(previousUser, profileId)
    await (await restoredAccount).finished()
    await loaded('A')
    assert.equal(await input.inputValue(),'')
    assert.equal(await details.count(),0)
    assert.equal(sent.length,sentBeforeReceipt)
    await page.setViewportSize(originalSize)
    console.log('5E · 360 px, teclado, conversas, recarga, troca de conta durante leitura, nenhum reenvio')

    role = 'leitor';
    const before = reads.length;
    await page.goto(web + '/crm-chat');
    await page.waitForURL(web + '/account');
    assert.equal(reads.length, before);
    assert.equal(await send.count(), 0);
    assert.equal(sent.length, 6);
    assert.deepEqual(errors, []);
    assert.equal(scheduled.size, 0);
    console.log('OK · gestor, admin, comercial, bloqueios de sessão e leitor, rascunho só em memória, nenhum envio externo');
} finally {
    await browser.close();
}
