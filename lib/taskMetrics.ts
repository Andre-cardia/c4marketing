import { businessDate } from './commercialConditions';

type Task = {
    project_id: number;
    status: string;
    priority: string;
    due_date?: string | null;
};

export const activeStatuses = ['backlog', 'in_progress', 'approval'];

// O prazo é um dia de calendário. O formulário também grava esse dia à meia-noite UTC.
export function dueDay(value?: string | null): string {
    const day = value?.match(/^\d{4}-\d{2}-\d{2}(?=$|[T ])/u)?.[0];
    if (!day || !Number.isFinite(Date.parse(day))) return '';
    return new Date(day).toISOString().startsWith(day) ? day : '';
}

export function formatDeadline(value?: string | null) {
    const day = dueDay(value);
    return day ? day.split('-').reverse().join('/') : 'Sem prazo';
}

export function isOverdue(task: Pick<Task, 'status' | 'due_date'>, today = businessDate()) {
    const day = dueDay(task.due_date);
    return !!day && day < today && activeStatuses.includes(task.status);
}

export function isAssignedTo(assigneeId: string | null | undefined, profileId: string | null | undefined) {
    return !!profileId && assigneeId === profileId && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(profileId);
}

function plusDays(day: string, days: number) {
    const date = new Date(day);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
}

export function taskMetrics<T extends Task>(tasks: T[], projectIds: number[], today = businessDate()) {
    const activeProjects = new Set(projectIds);
    const nextWeek = plusDays(today, 7);
    const soon = plusDays(today, 3);
    const byProject = new Map<number, { active: number; late: number; near: number; undated: number }>();
    const critical: T[] = [];
    const chart: T[] = [];
    const upcoming: T[] = [];
    for (const task of tasks) {
        if (!activeProjects.has(task.project_id)) continue;
        const due = dueDay(task.due_date);
        const active = activeStatuses.includes(task.status);
        if (due && (active || task.status === 'done')) chart.push(task);
        if (!active) continue;
        if (task.priority === 'high') critical.push(task);
        const stats = byProject.get(task.project_id) ?? { active: 0, late: 0, near: 0, undated: 0 };
        stats.active++;
        if (!due) stats.undated++;
        else if (due < today) stats.late++;
        else {
            if (due < nextWeek) upcoming.push(task);
            if (due <= soon) stats.near++;
        }
        byProject.set(task.project_id, stats);
    }
    critical.sort((a, b) => (dueDay(a.due_date) || '9999').localeCompare(dueDay(b.due_date) || '9999'));
    upcoming.sort((a, b) => dueDay(a.due_date).localeCompare(dueDay(b.due_date)));
    return { byProject, critical, chart, deliveries: upcoming.length, upcoming };
}
