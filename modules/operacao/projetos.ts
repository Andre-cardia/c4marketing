import { supabase } from '../../lib/supabase';
import { getCompanyDisplayName } from '../../lib/utils';

export interface Invitation {
    id: number;
    state: 'pending' | 'preparing' | 'sending' | 'failed' | 'uncertain' | 'sent';
    version: number;
    attempts: number;
    changed_at: string;
}

export interface Project {
    id: number;
    company_name: string;
    company_alias: string | null;
    company_display_name: string;
    responsible_name: string;
    email?: string;
    services: (string | {id: string; name?: string})[];
    organization_id?: string;
    staff_id?: string | null;
    staff_name?: string | null;
    contact_id?: string | null;
    deliveries?: { id: string; item_number: number; service_id: string }[];
    invitation?: Invitation | null;
    created_at: string;
    archived: boolean;
    version: number;
}

type ProjectName = Pick<Project, 'id' | 'company_name' | 'company_alias'> & { status: string };

async function projectRows<T>(columns: string, activeOnly: boolean) {
    const rows: T[] = [];
    for (;;) {
        let query = supabase.from('operational_projects').select(columns, { count: 'exact' });
        if (activeOnly) query = query.eq('archived', false);
        const { data, error, count } = await query.order('id').range(rows.length, rows.length + 499);
        if (error || !data) throw error || new Error('Consulta de projetos incompleta.');
        rows.push(...data as T[]);
        if (count == null || rows.length >= count) return rows;
        if (!data.length) throw new Error('Lista de projetos incompleta.');
    }
}

export async function activeProjectNames() {
    const data = await projectRows<ProjectName>('id,company_name,company_alias,status', true);
    return data.sort((a,b) => a.company_name.localeCompare(b.company_name));
}

export async function listProjects(): Promise<Project[]> {
    const data = await projectRows<Omit<Project,'company_display_name'>>(
        'id,company_name,company_alias,responsible_name,email,services,created_at,archived,version,organization_id,contact_id,deliveries,invitation,staff_id,staff_name', false);
    return data.map(project => ({
        ...project,
        company_display_name: getCompanyDisplayName(project.company_name, project.company_alias),
        responsible_name: project.responsible_name || '',
        services: Array.isArray(project.services) ? project.services : [],
    }));
}

export async function retryInvitation(project: Project): Promise<Invitation> {
    const previous = project.invitation;
    if (!previous || previous.id !== project.id || !['pending', 'failed'].includes(previous.state)) {
        throw new Error('Atualize a situação do convite.');
    }
    const { data, error } = await supabase.functions.invoke('contract-signing', {
        body: { action: 'invite', acceptanceId: project.id, version: previous.version, confirmed: true },
    });
    const saved = data?.invitation;
    const increment = saved?.version - previous.version;
    if (error || data?.error || saved?.id !== project.id || !Number.isSafeInteger(saved.version) ||
        saved.attempts !== previous.attempts + 1 || !['failed', 'uncertain', 'sent'].includes(saved.state) ||
        !(saved.state === 'failed' ? [1, 2, 3].includes(increment) : increment === 3) ||
        typeof saved.changed_at !== 'string' || !Number.isFinite(Date.parse(saved.changed_at))) {
        throw new Error('Sem confirmação do envio. Atualize a lista antes de tentar novamente.');
    }
    return saved;
}

export async function changeArchive(project: Project) {
    const { data, error } = await supabase.rpc('set_project_archived', {
        p_id: project.id, p_archived: !project.archived, p_expected_version: project.version,
    });
    if (error || data?.id !== project.id || data.archived !== !project.archived ||
        !Number.isSafeInteger(data.version) || data.version !== project.version + 1 || !data.changed_at) {
        throw new Error('Não foi possível confirmar a alteração. Atualize a lista e confira a situação do projeto.');
    }
}

export async function saveCompanyAlias(id: number, alias: string | null) {
    const { data, error } = await supabase.from('project_aliases')
        .upsert({ acceptance_id: id, display_name: alias }, { onConflict: 'acceptance_id' })
        .select('acceptance_id,display_name').single();
    if (error || data?.acceptance_id !== id || data.display_name !== alias) throw new Error('Apelido não confirmado.');
}

export async function assignContractOwner(project: Project, owner: string) {
    const { data, error } = await supabase.rpc('assign_contract_owner', {
        p_id: project.id, p_expected: project.staff_id ?? null, p_owner: owner,
    });
    if (error || data?.id !== project.id || data.owner_id !== owner || !data.name) {
        throw new Error('Não foi possível confirmar a atribuição. Atualize os projetos e confira a equipe.');
    }
    return { confirmedAt: data.confirmed_at as string | undefined, staff_id: owner, staff_name: String(data.name) };
}
