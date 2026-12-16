import { supabase } from '../../lib/supabase';
import type { FormRoute } from './routes';

export type Answers = Record<string, string | string[]>;
export type FormSnapshot = {
    actor_id: string;
    acceptance_id: string;
    version: number;
    company: string | null;
    status: 'pending' | 'completed';
    editable: boolean;
    answers: Answers;
};
export type Receipt = { version: number; saved_at: string };

function matches(route: FormRoute, data: unknown): data is Record<string, unknown> {
    if (typeof data !== 'object' || !data || Array.isArray(data)) return false;
    const row = data as Record<string, unknown>;
    return row.id === route.id && row.form === route.form
        && typeof row.acceptance_id === 'string' && /^[1-9]\d*$/.test(row.acceptance_id)
        && Number.isSafeInteger(row.version) && Number(row.version) >= 0;
}

function validAnswers(value: unknown): value is Answers {
    return typeof value === 'object' && !!value && !Array.isArray(value)
        && Object.entries(value).every(([key, item]) => key === 'q16' || key === 'q23'
            ? Array.isArray(item) && item.every(v => typeof v === 'string')
            : typeof item === 'string');
}

export class FormAccessDenied extends Error {}

export async function readForm(route: FormRoute): Promise<FormSnapshot> {
    const { data, error, status } = await supabase.rpc('external_form', {
        p_form: route.form, p_id: route.id, p_action: 'read',
    });
    if (status === 401 || status === 403 || error?.code === '42501') throw new FormAccessDenied();
    if (error) throw error;
    if (!matches(route, data) || typeof data.actor_id !== 'string' || !data.actor_id || !validAnswers(data.answers)
        || (data.status !== 'pending' && data.status !== 'completed')
        || typeof data.editable !== 'boolean'
        || (data.company !== null && typeof data.company !== 'string')) {
        throw new Error('Leitura incompleta.');
    }
    return data as FormSnapshot;
}

export async function saveForm(route: FormRoute, previous: FormSnapshot, answers: Answers): Promise<Receipt> {
    const { data, error } = await supabase.rpc('external_form', {
        p_form: route.form, p_id: route.id, p_action: 'save',
        p_acceptance_id: previous.acceptance_id, p_version: previous.version, p_answers: answers,
    });
    if (error) throw error;
    if (!matches(route, data) || data.acceptance_id !== previous.acceptance_id
        || data.version !== previous.version + 1 || typeof data.saved_at !== 'string'
        || !Number.isFinite(Date.parse(data.saved_at))) throw new Error('Recibo inválido.');
    return { version: data.version, saved_at: data.saved_at };
}

type Stage = 'pending' | 'completed';
type ReviewedProject = {
    id: string;
    acceptance_id: number | string;
    survey_version: number;
    access_version: number;
    survey_status: Stage;
    account_setup_status: Stage;
};

export async function setReviewedStatus(
    table: 'traffic_projects' | 'website_projects' | 'landing_page_projects', project: ReviewedProject, acceptanceId: string,
    field: 'survey_status' | 'account_setup_status' | 'briefing_status', value: Stage,
) {
    if (String(project.acceptance_id) !== acceptanceId) throw new Error('Projeto incompatível.');
    const version = field === 'survey_status' ? 'survey_version' : field === 'account_setup_status' ? 'access_version' : null;
    let query = supabase.from(table).update({ [field]: value }).eq('id', project.id).eq('acceptance_id', acceptanceId);
    if (version) {
        if (!Number.isSafeInteger(project[version]) || project[version] < 0) throw new Error('Versão inválida.');
        query = query.eq(version, project[version]).eq(field, value === 'completed' ? 'pending' : 'completed');
    }
    const { data, error } = await query.select(['id', 'acceptance_id', field, ...(version ? [version] : [])].join(','))
        .single<Partial<ReviewedProject> & { briefing_status?: Stage }>();
    if (error || !data || data.id !== project.id || String(data.acceptance_id) !== acceptanceId
        || data[field] !== value || (version && data[version] !== project[version] + 1)) {
        throw new Error('Validação não confirmada.');
    }
    return version ? { [field]: value, [version]: data[version] } : { [field]: value };
}
