import { supabase } from '../../lib/supabase';

export interface ManualProject {
    id: string;
    owner_id: string;
    organization_id: string;
    company_name: string;
    title: string;
    responsible_name: string;
    created_at: string;
    archived: boolean;
    version: number;
}
interface ProjectChoices {
    owner_confirmations?: Record<number,string>;
    owner_conflicts?: number[];
    organizations: { id: string; name: string }[];
    owners: { id: string; name: string; email: string }[];
}

export async function projectChoices(): Promise<ProjectChoices> {
    const {data, error} = await supabase.rpc('project_choices');
    if (error || !Array.isArray(data?.organizations) || !Array.isArray(data?.owners)
        || (data.owner_conflicts !== undefined && !Array.isArray(data.owner_conflicts))) {
        throw new Error('Não foi possível consultar clientes e responsáveis.');
    }
    return data;
}

export async function manualProjects(): Promise<ManualProject[]> {
    const projects: ManualProject[] = [];
    for (;;) {
        const {data, error, count} = await supabase.rpc('list_manual_projects', {}, {count: 'exact'})
            .order('id').range(projects.length, projects.length + 499);
        if (error || !Array.isArray(data)) throw new Error('Projetos manuais indisponíveis.');
        projects.push(...data);
        if (count == null || projects.length >= count) return projects;
        if (!data.length) throw new Error('Lista incompleta.');
    }
}

export async function createManualProject(id: string, title: string, organization: string | null, name: string | null, owner: string) {
    const {data, error} = await supabase.rpc('create_manual_project', {
        p_id:id, p_title:title.trim(), p_organization:organization, p_new_name:name?.trim() || null, p_owner:owner,
    });
    if (error || data?.id !== id || !data.organization_id || (organization && data.organization_id !== organization)
        || data.title !== title.trim() || typeof data.archived !== 'boolean'
        || data.owner_id !== owner || !Number.isInteger(data.version) || data.version < 1 || !data.created_at) {
        throw new Error(error?.code === '23514' ? 'Responsável indisponível. Atualize as opções.' :
            'Criação sem confirmação. Tente novamente com os mesmos dados para conferir o projeto.');
    }
    return data.archived === true;
}

export async function archiveManualProject(project: ManualProject) {
    const {data, error} = await supabase.rpc('archive_manual_project', {
        p_id: project.id, p_archived: !project.archived, p_expected_version: project.version,
    });
    if (error || data?.id !== project.id || data.archived !== !project.archived ||
        data.version !== project.version + 1 || !data.changed_at) throw new Error('Atualize a lista e confira o projeto.');
}

export async function transferManualProject(project: ManualProject, owner: string) {
    const {data, error} = await supabase.rpc('transfer_manual_project', {
        p_id:project.id, p_owner:owner, p_expected_version:project.version,
    });
    if (error || data?.id !== project.id || data.owner_id !== owner || data.version !== project.version+1 ||
        data.archived !== project.archived || !data.changed_at) throw new Error(error?.code === '23514'
        ? 'Responsável indisponível. Atualize as opções.'
        : 'Troca sem confirmação. Confira o responsável na lista de projetos.');
}
