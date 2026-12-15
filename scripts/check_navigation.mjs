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
    ['/commercial-dashboard', 'CommercialDashboard', sales, 'Dashboard Fin.'],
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

async function fixture(role) {
    const context = await browser.newContext({ serviceWorkers: 'block' });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const user = { id: '11111111-1111-4111-8111-111111111111', email: 'teste@example.test', aud: 'authenticated', user_metadata: {} };
    const session = { user, token_type: 'bearer', access_token: 'fake-token', refresh_token: 'fake-refresh',
        expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600 };
    const state = { role, populated: false, modules: new Set(), errors: [] };
    page.on('pageerror', error => state.errors.push(error.message));
    page.on('console', message => {
        if (message.text().includes('AppErrorBoundary caught')) state.errors.push(message.text());
    });
    await context.routeWebSocket('**/*', () => {});
    await context.route('**/*', async route => {
        const request = route.request();
        const { origin, pathname } = new URL(request.url());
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
        if (pathname.endsWith('/query_memory_slo') || pathname.endsWith('/query_task_telemetry')) {
            return route.fulfill({ headers, contentType: 'application/json', body: 'null' });
        }
        const rows = {
            app_users: [{ ...user, full_name: 'Teste C4', name: 'Teste C4', role: state.role }],
            proposals: [{ id: 1, slug: 'teste', company_name: 'Proposta Exemplo', responsible_name: 'Teste', created_at: '2026-01-01' }],
            acceptances: [{ id: 7, proposal_id: 2, company_name: 'Projeto Exemplo', name: 'Teste', email: user.email,
                contract_snapshot: { proposal: { services: ['traffic_management', 'Serviço adicional'] } },
                status: 'Ativo', timestamp: '2026-01-01', financial_review_status: 'completed' }],
            project_tasks: [{ id: 3, project_id: 7, title: 'Tarefa de teste', status: 'in_progress', priority: 'low' }],
        };
        const table = pathname.split('/').at(-1);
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
            const ready = () => text(({ '/dashboard': 'Ver Agenda Completa', '/account': 'Minha Conta', '/client': 'Projeto não localizado' })[home]);
            await ready();
            await count(page.locator('[role=status]'), false, 'login sem aviso');
            await page.reload();
            await ready();
            for (const [, , roles, label] of routes) {
                if (label) await count(page.locator('aside button[aria-label="' + label + '"]'), roles.includes(role), label);
            }
            await count(page.locator('button[title="Segundo Cérebro"]:not([aria-label])'), role === 'gestor', 'widget');
            if (internal.includes(role)) {
                const canOpen = projects.includes(role);
                await count(page.getByText('Ver Todos os Projetos'), canOpen, 'projetos');
                await count(page.locator('[title="Ver Kanban"]'), false, 'sem tarefas');
                await page.getByText('Ver Agenda Completa').click();
                await text('Agenda da Equipe');
                assert.equal(page.url(), site + '/meetings');
                await page.goto(site + '/agenda');
                await text('Agenda da Equipe');
                assert.equal(page.url(), site + '/meetings');
                state.populated = true;
                await page.goto(site + home);
                await text('Projeto Exemplo');
                await count(page.locator('[title="Ver Kanban"]'), canOpen, 'Kanban');
                if (canOpen) {
                    await page.locator('[title="Ver Kanban"]').click();
                    await page.waitForURL(site + '/projects?kanban=7');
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
                state.populated = false;
            }
            if (role === 'leitor') {
                await page.setViewportSize({ width: 390, height: 844 });
                await page.locator('[aria-label="Abrir menu"]').click();
                await page.locator('button[aria-label="Minha Conta"]').last().click();
                await page.locator('.pointer-events-none [aria-label="Fechar menu"]').waitFor({ state: 'attached' });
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
        }
        console.log((role || 'sem login') + ' OK — ' + routes.length + ' rotas');
    } catch (error) {
        console.error(role, page.url(), [...state.modules], state.errors, (await page.locator('body').innerText()).slice(0, 350));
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
        await page.goto(site + '/?type=recovery');
        await page.waitForURL(site + '/recover-password?type=recovery');
        await page.getByText('Recuperação de Senha', { exact: true }).waitFor();
        await page.goto(site + '/users');
        await page.locator('header button[title="Sair"]').click();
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

const browser = await chromium.launch({ channel: existsSync(chromium.executablePath()) ? undefined : 'chrome' });
try {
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
