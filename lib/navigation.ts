// Regras de navegação da interface. O servidor continua responsável por autorizar os dados.
const internal = ['admin', 'gestor', 'operacional', 'comercial'] as const;
const management = ['gestor'] as const;
const sales = ['admin', 'gestor', 'comercial'] as const;
const projects = ['admin', 'gestor', 'operacional'] as const;

const home = {
    admin: '/dashboard',
    gestor: '/dashboard',
    operacional: '/dashboard',
    comercial: '/dashboard',
    leitor: '/account',
    cliente: '/client',
} as const;

export type UserRole = keyof typeof home;

export function isUserRole(value: unknown): value is UserRole {
    return typeof value === 'string' && Object.hasOwn(home, value);
}

export const routeRoles = {
    '/dashboard': internal,
    '/users': management,
    '/proposals/new': management,
    '/proposals': sales,
    '/contracts': sales,
    '/crm': sales,
    '/crm-chat': sales,
    '/commercial-dashboard': sales,
    '/projects': projects,
    '/projects/:id/traffic': projects,
    '/projects/:id/traffic/strategy': projects,
    '/projects/:id/traffic/campaign/:campaignId/:stageId': projects,
    '/projects/:id/hosting': projects,
    '/projects/:id/lp': projects,
    '/projects/:id/website': projects,
    '/projects/:id/ecommerce': projects,
    '/projects/:id/consulting': projects,
    '/projects/:id/ai-agents': projects,
    '/meetings': internal,
    '/account': [...internal, 'leitor'],
    '/brain': management,
    '/brain-telemetry': management,
    '/traffic-agent': management,
    '/client/preview/:acceptanceId': ['admin', 'gestor'],
    '/client': ['cliente'],
} as const satisfies Record<string, readonly UserRole[]>;

export type ProtectedPath = keyof typeof routeRoles;

export function canAccess(role: UserRole | null, path: ProtectedPath): boolean {
    const allowed: readonly UserRole[] = routeRoles[path];
    return role !== null && allowed.includes(role);
}

export function homeFor(role: UserRole): ProtectedPath {
    return home[role];
}

// Só a rota interna do portal e um UUID podem sobreviver à autenticação.
export function clientDeliveryPath(value: string | null): string | null {
    return value && /^\/client\?delivery=[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value) ? value : null;
}

export function withClientReturn(path:string, target:string | null) {
    const delivery=clientDeliveryPath(target);
    return delivery ? path+'?returnTo='+encodeURIComponent(delivery) : path;
}
