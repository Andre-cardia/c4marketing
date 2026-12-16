export type FormKind = 'lp-survey' | 'website-survey' | 'traffic-survey'
    | 'lp-access' | 'website-access' | 'traffic-access';

export type FormRoute = { form: FormKind; id: string; path: string; manager: boolean };

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function formPath(form: FormKind, id: string | undefined): string | null {
    if (!id || !uuid.test(id)) return null;
    const project = id.toLowerCase();
    if (form === 'lp-access' || form === 'website-access') {
        return `/external/access-guide/${project}?type=${form === 'lp-access' ? 'lp' : 'website'}`;
    }
    return `/external/${form}/${project}`;
}

// Reconstruir o destino a partir de valores permitidos, inclusive após o login.
export function parseFormPath(raw: string | null): FormRoute | null {
    const match = raw?.match(/^\/external\/([a-z-]+)\/([^/?#]+)\/?(?:\?([^#]*))?$/);
    if (!match) return null;
    const [, slug, project, query] = match;
    const id = project.toLowerCase();
    const params = new URLSearchParams(query);
    const types = params.getAll('type');
    let form: FormKind;
    if (slug === 'access-guide') {
        if (types.length !== 1 || (types[0] !== 'lp' && types[0] !== 'website')) return null;
        form = types[0] === 'lp' ? 'lp-access' : 'website-access';
    } else if (slug === 'lp-access' || slug === 'traffic-access' || slug === 'traffic-survey'
        || slug === 'lp-survey' || slug === 'website-survey') {
        if (types.length) return null;
        form = slug;
    } else return null;
    const path = formPath(form, id);
    if (!path) return null;
    const manager = form === 'traffic-access' && params.get('manager') === 'true';
    return { form, id, manager, path: path + (manager ? '?manager=true' : '') };
}

export function withFormReturn(path: '/' | '/recover-password', target: string | null) {
    const route = parseFormPath(target);
    return route ? `${path}?returnTo=${encodeURIComponent(route.path)}` : path;
}
