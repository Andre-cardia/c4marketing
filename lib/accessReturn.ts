import { routeRoles, canAccess, type ProtectedPath, type UserRole } from './navigation';
import { parseFormPath } from '../modules/externalForms/public';

// Reconstruir só destinos de leitura conhecidos. Nunca transportar credenciais,
// textos de pesquisa ou endereços externos no convite ou no e-mail de recuperação.
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const number = /^[1-9]\d{0,15}$/;
const year = /^20\d{2}$/;
const issue = /^(pending_reviews|missing_starts|inferred_starts|invalid_periods|missing_ends|missing_prices|incomplete_schedules|blocked_contracts)$/;
const month = /^20\d{2}-(?:0[1-9]|1[0-2])$/;
const queues = {
    '/commercial-dashboard': { year, compare:year, month, issue },
    '/contracts': { issue, pending: /^1$/, dates: /^1$/, from: /^finance$/, year, compare: year, month },
    '/projects': { kanban: number, from: /^today$/, source: /^(contract|internal)$/, pending: /^(1|owner|portal|both|review)$/, archived: /^1$/ },
    '/meetings': { meeting: uuid, from: /^today$/ },
    '/crm-chat': { conversation_id: uuid, lead_id: uuid, escolher: /^1$/ },
    '/crm': { lead_id: uuid },
    '/client': { delivery: uuid },
} satisfies Partial<Record<ProtectedPath, Record<string, RegExp>>>;

export function accessDestination(raw: string | null, role?: UserRole): string | null {
    if (!raw || raw.length > 1024 || /[\\#\s]/.test(raw)) return null;
    const form = parseFormPath(raw);
    if (form) return form.path;
    if (/^\/p\/[a-z0-9_-]+(?:\/contract)?$/i.test(raw) || /^\/contracts\/[1-9]\d{0,15}$/.test(raw)) return raw;
    const [path, query, extra] = raw.split('?');
    if (extra !== undefined || !path.startsWith('/')) return null;
    const segments = path.split('/');
    const key = (Object.keys(routeRoles) as ProtectedPath[]).find(route => {
        const template = route.split('/');
        return template.length === segments.length && template.every((part, i) => {
            const value = segments[i];
            if (part === ':stageId') return /^(planning|creatives|execution|optimization|finalization|[1-9][0-9]?)$/.test(value);
            if (part === ':campaignId') return number.test(value) || uuid.test(value);
            if (part === ':id' || part === ':acceptanceId') return number.test(value);
            return part === value;
        });
    });
    if (!key) return null;
    if (role && !canAccess(role, key)) return null;
    const rules: Record<string, RegExp> = key.startsWith('/projects/:id/')
        ? {delivery:uuid} : queues[key as keyof typeof queues] ?? {};
    const input = new URLSearchParams(query);
    const safe = new URLSearchParams();
    for (const [name, pattern] of Object.entries(rules)) {
        const values = input.getAll(name);
        if (values.length === 1 && pattern.test(values[0])) safe.set(name, values[0]);
    }
    // Não substituir um destino inválido pela primeira conversa da carteira.
    if (key === '/crm-chat' && (input.has('conversation_id') || input.has('lead_id')) &&
        (!safe.has('conversation_id') || (input.has('lead_id') && !safe.has('lead_id')))) {
        return '/crm-chat?escolher=1';
    }
    return safe.size ? path + '?' + safe.toString() : path;
}

export function accessPath(path: '/' | '/recover-password', raw: string | null, forgot = false) {
    const target = accessDestination(raw);
    const params = new URLSearchParams();
    if (target) params.set('returnTo', target);
    if (forgot) params.set('forgot', '1');
    return params.size ? path + '?' + params.toString() : path;
}
