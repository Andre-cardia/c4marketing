// npm run check:navigation (Chrome instalado ou npx playwright install chromium).
// O build fica em memória. Todas as requisições são interceptadas, inclusive as de login.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright';
import { build } from 'vite';
import react from '@vitejs/plugin-react';

const site = 'https://c4.test';
const api = 'https://navigation.supabase.test';
const homes = {
    admin: '/dashboard', gestor: '/dashboard', comercial: '/dashboard',
    operacional: '/dashboard', leitor: '/account', cliente: '/client',
};
const internal = ['admin', 'gestor', 'operacional', 'comercial'];
const sales = ['admin', 'gestor', 'comercial'];
const projects = ['admin', 'gestor', 'operacional'];
const manager = ['gestor'];

// Matriz independente das regras implementadas. Inclui URLs com parâmetros concretos.
const routes = [
    ['/dashboard', 'Dashboard', internal, 'Dashboard'],
    ['/users', 'Users', manager, 'Usuários'],
    ['/proposals/new', 'CreateProposal', manager],
    ['/proposals', 'Proposals', sales, 'Propostas'],
    ['/crm', 'CRM', sales, 'CRM'],
    ['/crm-chat', 'CRMChat', sales, 'Chat CRM'],
    ['/commercial-dashboard', 'CommercialDashboard', sales, 'Financeiro'],
    ['/projects', 'Projects', projects, 'Projetos'],
    ['/projects/7/traffic', 'TrafficManagement', projects],
    ['/projects/7/traffic/strategy', 'StrategyMeeting', projects],
    ['/projects/7/traffic/campaign/9/1', 'CampaignStage', projects],
    ['/projects/7/hosting', 'Hosting', projects],
    ['/projects/7/lp', 'LandingPage', projects],
    ['/projects/7/website', 'Website', projects],
    ['/projects/7/ecommerce', 'Ecommerce', projects],
    ['/projects/7/consulting', 'Consulting', projects],
    ['/projects/7/ai-agents', 'AIAgents', projects],
    ['/meetings', 'Meetings', internal, 'Agenda'],
    ['/account', 'Account', [...internal, 'leitor'], 'Minha Conta'],
    ['/brain', 'BrainManager', manager, 'Segundo Cérebro'],
    ['/brain-telemetry', 'BrainTelemetry', manager, 'Telemetria IA'],
    ['/traffic-agent', 'TrafficAgentChat', manager, 'Agente Tráfego'],
    ['/client/preview/7', 'ClientDashboard', ['admin', 'gestor']],
    ['/client', 'ClientDashboard', ['cliente']],
];

const { output } = await build({
    configFile: false, envFile: false, plugins: [react()], logLevel: 'error',
    resolve: { alias: { '@': process.cwd() } },
    define: {
        'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(api),
        'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify('test-only'),
    },
    build: { write: false },
});
const assets = new Map(output.map(file => ['/' + file.fileName, file]));
const pages = new Map(output.filter(file => file.facadeModuleId?.includes('/pages/'))
    .map(file => ['/' + file.fileName, file.name]));

async function fixture(role, now = Date.now()) {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const user = { id: '11111111-1111-4111-8111-111111111111', email: 'teste@example.test', aud: 'authenticated', user_metadata: {} };
    const session = { user, token_type: 'bearer', access_token: 'fake-token', refresh_token: 'fake-refresh',
        expires_in: 3600, expires_at: Math.floor(now / 1000) + 3600 };
    const state = { role, populated: false, accessWrites: 0, monthPages: [], reads: [], modules: new Set(), errors: [] };
    page.on('pageerror', error => state.errors.push(error.message));
    page.on('console', message => {
        if (message.text().includes('AppErrorBoundary caught')) state.errors.push(message.text());
    });
    await context.routeWebSocket('**/*', () => {});
    await context.route('**/*', async route => {
        const request = route.request();
        const { origin, pathname, hostname } = new URL(request.url());
        if (/(^|\.)cal\.com$/.test(hostname) || pathname === '/functions/v1/team-calendar') {
            state.errors.push('Acesso à agenda descontinuada');
            return route.abort();
        }
        if (origin === site) {
            const file = assets.get(request.isNavigationRequest() ? '/index.html' : pathname);
            if (!file) return route.fulfill({ status: 204 });
            if (pages.has(pathname)) state.modules.add(pages.get(pathname));
            return route.fulfill({
                contentType: file.type === 'chunk' ? 'application/javascript' : file.fileName.endsWith('.css') ? 'text/css' : 'text/html',
                body: file.code ?? file.source,
            });
        }
        if (origin === 'https://cdn.tailwindcss.com') {
            return route.fulfill({ contentType: 'application/javascript', body: 'window.tailwind = {};' });
        }
        if (origin !== api) return route.abort();
        const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
        if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
        if (pathname.startsWith('/auth/')) {
            if (state.expireOnce && pathname.endsWith('/user')) {
                state.expireOnce = false;
                return route.fulfill({ status: 403, headers, json: { message: 'Sessão expirada' } });
            }
            return route.fulfill({ headers, json: pathname.endsWith('/token') ? session : user });
        }
        if (pathname === '/functions/v1/agenda') {
            state.reads.push('calendar');
            const body = request.postDataJSON();
            const host = { slug:'teste-c4', label:'Teste C4', enabled:true, duration:30, gap:15,
                weekly:Array.from({length:7},()=>[540,1080]) };
            const booking = { id:'test-123', version:1, subject:'Reunião simulada', mine:true, agenda_hosts:host,
                guest_name:'Exemplo', guest_email:'teste@example.test', cancelled:!!state.cancelled,
                start_at:new Date(now+3600000).toISOString(), end_at:new Date(now+5400000).toISOString() };
            const json = { host, booking, bookings:[booking], nonce:'test-code',
                slots:[body.date+'T12:00:00Z', body.date+'T13:00:00Z'] };
            if (body.action==='book') Object.assign(booking, {
                google_invite:true, meet_url:'https://meet.google.com/abc-defg-hij', manage_token:'token-privado'
            });
            if (body.action==='cancel') state.cancelled=true;
            if (body.action==='book' && (body.nonce!=='test-code' || body.code!=='123456')) state.errors.push('Código inválido');
            (state.agenda ||= []).push(body);
            return route.fulfill({ headers, json });
        }
        if (pathname.endsWith('/dashboard_task_indicators')) {
            state.reads.push('indicators');
            return route.fulfill({ headers, json: { active: 42, deliveries: 17, months: {} } });
        }
        if (pathname.endsWith('/query_memory_slo') || pathname.endsWith('/query_task_telemetry')) {
            return route.fulfill({ headers, contentType: 'application/json', body: 'null' });
        }
        const rows = {
            app_users: [{ ...user, full_name: 'Teste C4', name: 'Teste C4', role: state.role }],
            chat_sessions_view: [{id:'session', title:'Teste C4',created_at:'2026-12-15T12:00:00Z'}],
            crm_pipeline_stages: [{ id:'stage',key:'new_lead',name:'Contato',position:1 }],
            crm_leads: [{ id:'33333333-3333-4333-8333-333333333333',name:'Contato C4',company_name:'Empresa C4',
                email:'guest@example.test',stage_id:'stage',lead_temperature:'warm',whatsapp:'11990000000',opened_at:'2026-12-15T12:00:00Z' }],
            proposals: [{ id: 1, slug: 'teste', company_name: 'Proposta Exemplo', responsible_name: 'Teste', created_at: '2026-01-01' }],
            acceptances: [{ id: 7, proposal_id: 2, company_name: 'Projeto Exemplo', name: 'Teste', email: user.email,
                contract_snapshot: { proposal: { services: ['traffic_management', 'Serviço adicional'] } },
                status: 'Ativo', timestamp: '2026-01-01', financial_review_status: 'completed' }],
            project_tasks: [{ id: 3, project_id: 7, title: 'Tarefa de teste', status: 'in_progress', priority: 'low' }],
        };
        const table = pathname.split('/').at(-1);
        if (request.method() === 'GET') state.reads.push(table);
        const params = new URL(request.url()).searchParams;
        if (table === 'access_logs' && request.method() === 'POST') state.accessWrites++;
        if (table === 'access_logs' && params.has('accessed_at')) {
            const offset = Number(params.get('offset'));
            state.monthPages.push(offset);
            const count = Math.min(Number(params.get('limit')), 503 - offset);
            return route.fulfill({ headers: { ...headers, 'access-control-expose-headers': 'content-range',
                'content-range': `${offset}-${offset + count - 1}/503` },
                json: Array.from({ length: count }, (_, index) => ({ id: offset + index, user_id: user.id, user_email: user.email })) });
        }
        if (state.work && table === 'project_tasks') {
            if (state.failTasks) return route.fulfill({ status: 400, headers, json: { message: 'Falha simulada' } });
            const task = { project_id: 7, assignee: 'Teste C4', priority: 'high', status: 'in_progress' };
            return route.fulfill({ headers, json: [
                { ...task, id: 'a', title: 'Prazo de hoje', due_date: '2026-12-15T00:00:00.000Z' },
                { ...task, id: 'b', title: 'Tarefa atrasada', due_date: '2026-12-14' },
                { ...task, id: 'c', title: 'Em pausa', due_date: '2026-12-14', status: 'paused' },
                { ...task, id: 'd', title: 'Finalizada', due_date: '2026-12-12', status: 'done' },
                { ...task, id: 'e', title: 'Outro responsável', due_date: null, assignee: 'Teste C4 Júnior' },
                { ...task, id: 'f', title: 'Outro projeto', due_date: '2026-12-15', project_id: 8 },
            ] });
        }
        const items = (state.populated || table === 'app_users') ? rows[table] || [] : [];
        const single = request.headers().accept?.includes('vnd.pgrst.object');
        return route.fulfill({ headers, json: single ? items[0] ?? null : items });
    });
    return { context, page, state };
}

async function login(page) {
    await page.goto(site);
    await page.locator('input[type=email]').fill('teste@example.test');
    await page.locator('input[type=password]').fill('teste-navegacao');
    await page.locator('button[type=submit]').click();
}

async function check(role) {
    const { context, page, state } = await fixture(role);
    const text = label => page.getByText(label, { exact: true }).first().waitFor();
    const count = async (locator, visible, label) => assert.equal(await locator.count(), Number(visible), role + ' / ' + label);
    const home = homes[role];
    try {
        if (role) {
            await login(page);
            await page.waitForURL(site + home);
            const ready = () => text(({ '/dashboard': 'Ver agenda completa', '/account': 'Minha Conta', '/client': 'Projeto não localizado' })[home]);
            await ready();
            await count(page.locator('[role=status]'), false, 'login sem aviso');
            await page.reload();
            await ready();
            if (internal.includes(role)) {
                await page.getByRole('heading', { name: 'Visão geral' }).waitFor();
                assert.equal(await page.locator('aside nav [aria-current=page]').getAttribute('aria-label'), 'Dashboard');
                await count(page.getByRole('button', {name:'Novo aviso',exact:true}), role === 'gestor', 'aviso no dashboard');
            }
            for (const [, , roles, label] of routes) {
                if (label) await count(page.locator('aside button[aria-label="' + label + '"]'), roles.includes(role), label);
            }
            await count(page.locator('button[title="Segundo Cérebro"]:not([aria-label])'), role === 'gestor', 'widget');
            if (internal.includes(role)) {
                const canOpen = projects.includes(role);
                await count(page.getByRole('button', { name: 'Relatório', exact: true }), role === 'gestor', 'relatório de acessos');
                await count(page.getByText('Acessos recentes', { exact: true }), role === 'gestor', 'acessos recentes');
                await count(page.getByText('Prioridades', { exact: true }), canOpen, 'prioridades');
                assert.equal(state.reads.includes('access_logs'), role === 'gestor', role + ' consultas de acessos');
                await count(page.getByText('Ver todos os projetos'), canOpen, 'projetos');
                await count(page.locator('[title="Ver Kanban"]'), false, 'sem tarefas');
                await page.getByText('Ver agenda completa').click();
                await text('Agenda C4');
                await text('Reunião simulada');
                await count(page.getByText('Toda a equipe', {exact:true}),role==='gestor','controle de equipe');
                assert.equal(page.url(), site + '/meetings');
                await count(page.getByRole('button', { name: 'Agendar reunião' }), true, 'agendamento nativo');
                await count(page.locator('a[href="/account#disponibilidade"]'), true, 'disponibilidade do titular');
                await count(page.getByText(/agenda anterior|cal\.com/i), false, 'sem agenda externa');
                await count(page.locator('a[href*="cal.com"],iframe[src*="cal.com"]'), false, 'sem link ou widget externo');
                await page.goto(site + '/agenda');
                await text('Agenda C4');
                await text('Reunião simulada');
                await count(page.getByText('Toda a equipe', {exact:true}),role==='gestor','controle de equipe');
                assert.equal(page.url(), site + '/meetings');
                state.populated = true;
                state.reads.length = 0;
                await page.goto(site + home + (canOpen ? '' : '?task_id=3'));
                if (canOpen) {
                    await text('Projeto Exemplo');
                } else {
                    await page.locator('main').getByText(/^42 em andamento/).waitFor();
                    await page.waitForURL(site + home);
                    await count(page.getByText('Editar Tarefa', { exact: true }), false, 'atalho de tarefa');
                    await count(page.getByText('Projeto Exemplo'), false, 'identificação do projeto');
                    assert(state.reads.includes('indicators'));
                    assert(!state.reads.includes('project_tasks') && !state.reads.includes('acceptances'));
                }
                await count(page.locator('[title="Ver Kanban"]'), canOpen, 'Kanban');
                if (canOpen) {
                    await page.locator('[title="Ver Kanban"]').click();
                    await text('Quadro de Tarefas');
                    await page.waitForURL(site + '/projects');
                    await page.getByRole('button', { name: 'Fechar Kanban' }).click();
                    await page.goto(site + '/projects');
                    await text('Serviço adicional');
                    await count(page.locator('button[title="Tráfego"]'), true, 'serviço com tela');
                    await count(page.locator('button').filter({ hasText: 'Serviço adicional' }), false, 'serviço sem tela');
                }
                state.populated = false;
            }
            if (sales.includes(role)) {
                await page.goto(site + '/proposals');
                await text('Nenhuma proposta criada ainda.');
                await count(page.getByText('Nova Proposta', { exact: true }), role === 'gestor', 'nova / vazio');
                await count(page.getByText('Criar minha primeira proposta'), role === 'gestor', 'primeira proposta');
                state.populated = true;
                await page.reload();
                await text('Proposta Exemplo');
                await text('Projeto Exemplo');
                await count(page.getByText('Nova Proposta', { exact: true }), role === 'gestor', 'nova / lista');
                await count(page.locator('a[href="/client/preview/7"]'), role !== 'comercial', 'prévia');
                await page.goto(site + '/crm');
                await text('Contato C4');
                await page.locator('section').filter({hasText:'Detalhe do lead'}).getByRole('button',{name:'Agenda',exact:true}).click();
                await page.getByRole('button',{name:'Agendar reunião'}).click();
                await page.getByRole('button',{name:'09:00'}).click();
                assert.equal(await page.getByLabel('E-mail do convidado').inputValue(),'guest@example.test');
                await page.getByRole('button',{name:'Confirmar reunião'}).click();
                await text('Reunião confirmada');
                assert.equal(state.agenda.at(-1).leadId,'33333333-3333-4333-8333-333333333333');
                if (role==='gestor') {
                    await page.goto(site + '/brain');
                    const input=page.getByPlaceholder('Pergunte ao Cérebro Corporativo...');
                    await input.fill('Quais as próximas reuniões da equipe?');
                    await input.press('Enter');
                    await page.getByText(/Agenda da equipe na C4/).waitFor();
                    assert.ok(state.agenda.some(a=>a.action==='brain' && a.team===true));
                }
                state.populated = false;
            }
            if (role !== 'cliente') {
                state.reads.length = 0;
                await page.goto(site + '/account');
                await text('Minha Conta');
                await count(page.getByText('Minhas Tarefas', { exact: true }), projects.includes(role), 'minhas tarefas');
                await count(page.getByText('Minha Agenda C4', { exact: true }), internal.includes(role), 'disponibilidade');
                if (internal.includes(role)) {
                    await text('Copiar link');
                    if (role==='admin') {
                        await page.getByText('Salvar disponibilidade').click();
                        await text('Disponibilidade salva.');
                    }
                }
                if (!projects.includes(role)) assert(!state.reads.includes('project_tasks'));
                if (role === 'leitor') assert(!state.reads.includes('calendar'));
            }
            if (role === 'leitor') {
                await page.setViewportSize({ width: 390, height: 844 });
                await page.locator('[aria-label="Abrir menu"]').click();
                await page.getByRole('dialog', {name:'Navegação'}).waitFor();
                await page.keyboard.press('Escape');
                await page.locator('dialog[aria-label="Navegação"]').waitFor({ state: 'hidden' });
                await page.locator('[aria-label="Abrir menu"]').click();
                await page.locator('button[aria-label="Minha Conta"]').last().click();
                await page.locator('dialog[aria-label="Navegação"]').waitFor({ state: 'hidden' });
                await page.goto(site + '/dashboard');
                await text('Minha Conta');
                await page.getByRole('status').getByText('Fechar').click();
                await page.goBack();
                await ready();
            }
        }
        for (const [path, module, allowed] of routes) {
            state.modules.clear();
            await page.goto(site + path);
            const permitted = allowed.includes(role);
            const destination = permitted ? path : home || '/';
            const target = routes.find(([url]) => url === destination)?.[1] ?? 'Home';
            await page.waitForURL(site + destination);
            await page.waitForFunction(() => {
                const body = document.querySelector('#root')?.innerText.trim();
                return body && !['Carregando...', 'Carregando sistema...'].includes(body);
            });
            assert(state.modules.has(target), role + ' ' + path + ' esperado ' + target + ', carregou ' + [...state.modules]);
            if (!permitted && module !== target) assert(!state.modules.has(module), 'Tela negada carregada em ' + path);
            if (!permitted && role) await page.getByRole('status').filter({ hasText: 'Seu perfil não permite' }).waitFor();
            assert.deepEqual(state.errors, [], path + ' ' + state.errors.join(' '));
            if (role !== 'gestor') assert(!state.reads.includes('access_logs'), role + ' acessos em ' + path);
            if (!projects.includes(role)) assert(!state.reads.includes('project_tasks'), role + ' tarefas em ' + path);
            if (!internal.includes(role)) assert(!state.reads.includes('calendar'), role + ' agenda em ' + path);
        }
        console.log((role || 'sem login') + ' OK — ' + routes.length + ' rotas');
    } catch (error) {
        console.error(role, page.url(), [...state.modules], state.errors, (await page.locator('body').innerText()).slice(0, 350));
        throw error;
    } finally {
        await context.close();
    }
}

async function checkDashboard() {
    const now = new Date('2026-12-15T19:00:00Z');
    const { context, page, state } = await fixture('gestor', now.getTime());
    try {
        state.populated = state.work = true;
        await page.clock.setFixedTime(now);
        await login(page);
        await page.getByText('Tarefa atrasada', { exact: true }).waitFor();
        await page.getByText('1 Atrasada', { exact: true }).waitFor();
        assert.equal(await page.getByText('Em pausa', { exact: true }).count(), 0);
        assert.equal(await page.getByText('Outro projeto', { exact: true }).count(), 0);
        assert.equal(state.accessWrites, 1);
        await page.getByRole('button', { name: 'Relatório', exact: true }).click();
        const line = page.locator('tr').filter({ hasText: 'teste@example.test' });
        await line.getByText('503', { exact: true }).waitFor();
        assert.deepEqual(state.monthPages, [0, 500]);
        assert.deepEqual((await line.locator('td').allTextContents()).slice(1).map(t => t.trim()), ['503', '4', '1', '1']);
        await page.goto(site + '/dashboard?task_id=a&origem=teste');
        await page.getByText('Editar Tarefa', { exact: true }).waitFor();
        await page.waitForURL(site + '/dashboard?origem=teste');
        assert.equal(await page.locator('input[type=date]').inputValue(), '2026-12-15');
        await page.goto(site + '/dashboard?task_id=f');
        await page.getByText(/A tarefa solicitada não está disponível/).waitFor();
        await page.goto(site + '/account');
        await page.getByText('Prazo de hoje', { exact: true }).waitFor();
        const pending = page.locator('tr').filter({ hasText: 'Prazo de hoje' });
        await pending.getByText('15/12/2026').waitFor();
        assert.equal(await page.getByText('Outro responsável', { exact: true }).count(), 0);
        assert.equal(await page.getByText('Em pausa', { exact: true }).count(), 0);
        await page.goto(site + '/projects?kanban=7&origem=teste');
        await page.getByText('Quadro de Tarefas').waitFor();
        await page.waitForURL(site + '/projects?origem=teste');
        await page.getByText('15/12/2026', { exact: true }).first().waitFor();
        await page.getByRole('button',{name:'Agendar',exact:true}).click();
        await page.getByRole('button',{name:'Agendar reunião'}).click();
        await page.getByRole('button',{name:'09:00'}).click();
        await page.getByLabel('Nome do convidado').fill('Convidado');
        await page.getByLabel('E-mail do convidado').fill('convidado@example.test');
        await page.getByRole('button',{name:'Confirmar reunião'}).click();
        await page.getByText('Reunião confirmada',{exact:true}).waitFor();
        assert.equal(state.agenda.find(a=>a.action==='staffBook').projectId,7);
        await page.getByRole('button',{name:'Fechar agenda'}).click();
        await page.getByRole('button', { name: 'Fechar Kanban' }).click();
        await page.reload();
        await page.getByText('Serviço adicional').waitFor();
        assert.equal(await page.getByText('Quadro de Tarefas').count(), 0);
        await page.goto(site + '/projects?kanban=404');
        await page.getByText(/O projeto solicitado não está disponível/).waitFor();
        state.failTasks = true;
        await page.goto(site + '/dashboard');
        await page.getByText(/Não foi possível atualizar os indicadores/).waitFor();
        await page.getByText('Prioridades indisponíveis.', { exact: true }).waitFor();
        assert.equal(await page.getByText('Nenhuma tarefa crítica pendente.').count(), 0);
        state.failTasks = false;
        await page.getByText('Tentar novamente', { exact: true }).click();
        await page.getByText('Tarefa atrasada', { exact: true }).waitFor();
        assert.equal(state.accessWrites, 1);
        assert.deepEqual(state.errors, []);
        console.log('Dashboard, relatório com 503 acessos, Minha Conta, Kanban e falha de leitura OK.');
    } catch (error) {
        console.error('Dashboard', page.url(), state.errors, state.monthPages, (await page.locator('body').innerText()).slice(0, 1100));
        throw error;
    } finally {
        await context.close();
    }
}

async function checkSession() {
    const { context, page, state } = await fixture('gestor');
    try {
        await login(page);
        await page.waitForURL(site + '/dashboard');
        state.expireOnce = true;
        const refreshed = page.waitForResponse(response => response.url().includes('grant_type=refresh_token'));
        await page.goto(site + '/users');
        await refreshed;
        await page.locator('aside [aria-label="Usuários"]').waitFor();
        await page.locator('aside [title="Recolher menu"]').click();
        await page.locator('aside [title="Modo escuro"]').click();
        await page.reload();
        await page.locator('html.dark aside [title="Expandir menu"]').click();
        await page.locator('aside [title="Modo claro"]').click();
        await page.locator('html:not(.dark) aside [title="Recolher menu"]').waitFor();
        await page.goto(site + '/?type=recovery');
        await page.waitForURL(site + '/recover-password?type=recovery');
        await page.getByText('Recuperação de Senha', { exact: true }).waitFor();
        await page.goto(site + '/users');
        await page.locator('aside button[title="Sair"]').click();
        await page.waitForURL(site + '/');
        state.role = 'leitor';
        await login(page);
        await page.waitForURL(site + '/account');
        await page.goto(site + '/users');
        await page.waitForURL(site + '/account');
        await page.getByRole('status').filter({ hasText: 'Seu perfil não permite' }).waitFor();
        assert.equal(await page.locator('aside [aria-label="Usuários"]').count(), 0);
        assert.deepEqual(state.errors, []);
        console.log('Sessão renovada, tela de recuperação, logout e troca de perfil OK.');
    } finally {
        await context.close();
    }
}

async function checkAgenda() {
    const {context,page,state} = await fixture(null);
    const click = name=>page.getByRole('button',{name,exact:true}).click();
    try {
        await page.setViewportSize({width:390,height:844});
        const url = site+'/agendar/teste-c4';
        await page.goto(url);
        await click('09:00');
        await page.getByLabel('Nome do convidado').fill('Convidado');
        await page.getByLabel('E-mail do convidado').fill('convidado@example.test');
        await click('Receber código por e-mail');
        await page.getByLabel('Código de 6 dígitos').fill('123456');
        await click('Confirmar reunião');
        await page.getByText('Reunião confirmada',{exact:true}).waitFor();
        await page.getByText(/O Google Agenda envia o convite/).waitFor();
        assert.equal(await page.getByText(/Enviamos a confirmação/).count(),0);
        await page.getByRole('link',{name:'Gerenciar minha reserva'}).click();
        assert.equal(page.url(),url+'#reserva=token-privado');
        await click('Reagendar');
        assert.ok(state.agenda.some(a=>a.action==='manage' && a.token==='token-privado'));
        await click('Próximo dia');
        await click('10:00');
        await click('Confirmar novo horário');
        await page.getByText('Reunião reagendada',{exact:true}).waitFor();
        await click('Voltar à agenda');
        page.once('dialog',d=>d.accept());
        await click('Cancelar reunião');
        await page.getByText('Reunião cancelada.',{exact:true}).waitFor();
        assert.deepEqual(state.agenda.filter(a=>['book','move','cancel'].includes(a.action)).map(a=>a.action),['book','move','cancel']);
        assert.deepEqual(state.errors,[]);
        console.log('Reserva pública, código, reagendamento e cancelamento em tela móvel OK.');
    } finally { await context.close(); }
}

const browser = await chromium.launch({ channel: existsSync(chromium.executablePath()) ? undefined : 'chrome' });
try {
    await checkAgenda();
    await checkDashboard();
    await checkSession();
    const results = await Promise.allSettled([...Object.keys(homes), null].map(check));
    const failures = results.filter(result => result.status === 'rejected');
    if (failures.length) throw new AggregateError(failures.map(result => result.reason));
    const { context, page } = await fixture('desconhecido');
    const signedOut = page.waitForResponse(response => response.url().includes('/auth/v1/logout'));
    await login(page);
    await page.getByText(/não tem um perfil de acesso válido/).waitFor();
    await signedOut;
    await page.goto(site + '/dashboard');
    await page.waitForURL(site + '/');
    await page.locator('input[type=email]').waitFor();
    await context.close();
    console.log('Perfil inválido bloqueado sem ciclo de redirecionamento.');
} finally {
    await browser.close();
}
