import { supabase } from '../../lib/supabase';
import { activeStatuses, isAssignedTo } from '../../lib/taskMetrics';

export type TrafficTaskOrigin = { deliveryId: string; campaignId: string; stepId: string };

export interface Task {
    id: string;
    project_id: number;
    delivery_id?: string | null;
    traffic_campaign_id?: string | null;
    traffic_step_id?: string | null;
    traffic_origin?: string | null;
    title: string;
    description?: string;
    status: 'backlog' | 'in_progress' | 'approval' | 'done' | 'paused';
    priority: 'low' | 'medium' | 'high';
    assignee?: string;
    assignee_profile_id?: string | null;
    assigned_profile?: Pick<Assignee,'id'|'name'|'email'> | null;
    created_by_profile_id?: string | null;
    task_version: number;
    task_updated_at: string;
    due_date: string;
    attachment_url?: string;
    attachments?: { name: string; url: string }[];
    created_at?: string;
    created_by?: string;
    project_name?: string;
}
export type TaskDraft = Omit<Task, 'id' | 'task_version' | 'task_updated_at'>;
export type Assignee = { id: string; name: string; role: string; email: string };
export type Notice = {
    id: string;
    message: string;
    author_name: string;
    author_email: string;
    priority: 'normal' | 'importante' | 'urgente';
    created_at: string;
    recipient_profile_id: string | null;
    visibility: 'profile' | 'team';
};

export async function taskAssignees(): Promise<Assignee[]> {
    const { data, error } = await supabase.rpc('task_assignee_options');
    if (error || !Array.isArray(data)) throw new Error('Responsáveis indisponíveis.');
    return data;
}

const taskFields = '*, assigned_profile:app_users!assignee_profile_id(id, name, email)';

export function assigneeLabel(task: Task) {
    if (!task.assignee_profile_id) return task.assignee ? task.assignee + ' · requer revisão' : 'Sem responsável';
    if (task.assigned_profile?.id === task.assignee_profile_id) {
        return task.assigned_profile.name + ' · ' + task.assigned_profile.email;
    }
    return (task.assignee || 'Perfil') + ' · ' + task.assignee_profile_id.slice(0, 8);
}

async function taskPages(scope: { profileId: string } | { projectIds: number[] }) {
    const rows: Task[] = [];
    for (;;) {
        const query = supabase.from('project_tasks').select(taskFields, { count: 'exact' });
        const filtered = 'profileId' in scope
            ? query.eq('assignee_profile_id', scope.profileId).in('status', activeStatuses).order('due_date')
            : query.in('project_id', scope.projectIds).order('created_at', { ascending: false });
        const { data, count, error } = await filtered.order('id').range(rows.length, rows.length + 499);
        if (error || !data) throw new Error('Tarefas indisponíveis.');
        rows.push(...data);
        if (count == null || rows.length >= count) return rows;
        if (!data.length) throw new Error('Lista incompleta.');
    }
}

export async function personalTasks(profileId: string): Promise<Task[]> {
    if (!profileId) throw new Error('Perfil indisponível.');
    const rows = await taskPages({ profileId });
    return rows.filter(t => isAssignedTo(t.assignee_profile_id, profileId) && activeStatuses.includes(t.status));
}

export async function projectTasks(projectIds: number[]): Promise<Task[]> {
    if (!projectIds.length) return [];
    const rows = await taskPages({ projectIds });
    return rows.filter(t => projectIds.includes(t.project_id));
}

type TaskPatch = Partial<Pick<Task, 'title' | 'description' | 'priority' | 'status' | 'assignee_profile_id' | 'attachments'>>
    & { due_date?: string | null; attachment_url?: null };

export async function writeTask(projectId: number, task: Task | undefined, patch: TaskPatch | 'delete', origin?: TrafficTaskOrigin) {
    if (origin && (task || !origin.deliveryId || !origin.campaignId || !origin.stepId)) {
        throw new Error('Reabra a etapa da campanha para criar a tarefa.');
    }
    const source = origin && {
        delivery_id: origin.deliveryId,
        traffic_campaign_id: origin.campaignId,
        traffic_step_id: origin.stepId,
    };
    if ((task && (task.project_id !== projectId || !task.task_version)) || (!task && patch === 'delete')) {
        throw new Error('Reabra a tarefa para atualizar os dados.');
    }
    const table = supabase.from('project_tasks');
    const command = task
        ? (patch === 'delete' ? table.delete() : table.update(patch))
            .eq('id', task.id).eq('project_id', projectId).eq('task_version', task.task_version)
        : table.insert({ ...patch as TaskPatch, ...source, project_id: projectId });
    const { data, error } = await command.select(taskFields).single();
    const version = task ? task.task_version + Number(patch !== 'delete') : 1;
    const expected = task ?? source;
    if (error || !data?.id || (task && data.id !== task.id) || data.project_id !== projectId
        || (data.delivery_id ?? null) !== (expected?.delivery_id ?? null)
        || (data.traffic_campaign_id ?? null) !== (expected?.traffic_campaign_id ?? null)
        || (data.traffic_step_id ?? null) !== (expected?.traffic_step_id ?? null)
        || (expected?.delivery_id && !data.traffic_origin)
        || data.task_version !== version || !data.task_updated_at || (patch !== 'delete'
            && ((patch.status && data.status !== patch.status)
                || (patch.assignee_profile_id && data.assignee_profile_id !== patch.assignee_profile_id)))) {
        throw new Error('Gravação não confirmada. Verifique suas permissões e atualize o quadro.');
    }
    return data as Task;
}

export async function profileNotices(profileId: string): Promise<Notice[]> {
    const { data, error } = await supabase.from('notices')
        .select('*').order('created_at', { ascending: false }).limit(10);
    if (error || !data) throw new Error('Avisos indisponíveis.');
    return data.filter(n => n.visibility === 'team' ? !n.recipient_profile_id
        : n.visibility === 'profile' && profileId && n.recipient_profile_id === profileId);
}

export async function postNotice(message: string, priority: Notice['priority'], author_email: string | null, author_name: string | null) {
    if (!author_email || !author_name) throw new Error('Autor não identificado.');
    const { data, error } = await supabase.from('notices').insert({
        message, priority, author_email, author_name, visibility: 'team',
    }).select('*').single();
    if (error || !data?.id || data.visibility !== 'team' || data.author_email !== author_email
        || data.author_name !== author_name || data.message !== message || data.priority !== priority) {
        throw new Error('Publicação não confirmada.');
    }
    return data as Notice;
}

export async function removeNotice(id: string) {
    const { data, error } = await supabase.from('notices').delete()
        .eq('id', id).eq('visibility','team').select('id').single();
    if (error || data?.id !== id) throw new Error('Exclusão não confirmada.');
}
export { taskIndicators, type Indicators } from './indicadores';
export { uploadAttachment, downloadAttachment } from './anexos';
