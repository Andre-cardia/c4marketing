// A página de recuperação troca a credencial uma única vez. Outros links
// (por exemplo, confirmação de cadastro) continuam com o cliente Supabase.
export function recoveryLink(url: Pick<Location, 'pathname' | 'search' | 'hash'>) {
    const query = new URLSearchParams(url.search);
    const hash = new URLSearchParams(url.hash.slice(1));
    const passwordPage = ['/update-password', '/recover-password'].includes(url.pathname);
    const type = query.get('type') ?? hash.get('type');
    const error = hash.has('error') || query.has('error') || hash.has('error_code') || query.has('error_code');
    const entry = passwordPage || url.pathname === '/';
    const hasCredentials = query.has('code') || query.has('token_hash') || hash.has('token_hash')
        || hash.has('access_token') || hash.has('refresh_token');
    const callback = (passwordPage && !!type) || type === 'recovery' || type === 'invite'
        || (entry && !type && (hasCredentials || error));
    return { callback, passwordPage, query, hash, type, error, hasCredentials };
}

// O modelo só aponta para a página da C4. Aceitar do provedor apenas
// o retorno interno que a aplicação colocou na solicitação original.
export function recoveryDestination(link: ReturnType<typeof recoveryLink>, origin: string) {
    if (!link.hash.has('token_hash')) return link.query.get('returnTo');
    const next = link.hash.get('next');
    if (!next) return null;
    try {
        const url = new URL(next);
        if (url.origin !== origin || url.pathname !== '/recover-password') return null;
        return url.searchParams.get('returnTo');
    } catch {
        return null;
    }
}
