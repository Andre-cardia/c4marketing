import { setReviewedStatus } from '../externalForms/public';
import { supabase } from '../../lib/supabase';
import { specializedProject } from './especializadas';

type Stage = 'pending' | 'completed';
export type LandingStageField = 'survey_status' | 'account_setup_status' | 'briefing_status';
export interface LandingProject {
    id: string;
    acceptance_id: number;
    survey_status: Stage;
    account_setup_status: Stage;
    briefing_status: Stage;
    survey_version: number;
    access_version: number;
    survey_data?: Record<string, unknown>;
    access_guide_data?: Record<string, unknown>;
}
export interface LandingPage {
    id: string;
    name: string;
    status: 'content_received' | 'design' | 'approval' | 'adjustments' | 'delivered';
    created_at: string;
}

export async function listLandingPages(projectId: string): Promise<LandingPage[]> {
    const { data, error } = await supabase.from('landing_pages')
        .select('id,name,status,created_at').eq('landing_page_project_id', projectId)
        .order('created_at', { ascending: false });
    if (error || !data) throw new Error('Falha ao consultar páginas.');
    return data;
}

export async function loadLandingProject(id: string, delivery: string | null = null) {
    const result = await specializedProject(id, delivery, 'landing_page');
    if (result.state !== 'ready') return result;
    return {...result, project:result.project as LandingProject, pages:await listLandingPages(result.project.id)};
}

// A versão precisa ser a da resposta que o operador de fato leu.
export async function setLandingStage(project: LandingProject, field: LandingStageField, value: Stage) {
    await setReviewedStatus('landing_page_projects', project, String(project.acceptance_id), field, value);
}

export async function createLandingPage(projectId: string, name: string) {
    const { data, error } = await supabase.from('landing_pages')
        .insert({ landing_page_project_id: projectId, name, status: 'content_received' })
        .select('id').single();
    if (error || !data?.id) throw new Error('Criação não confirmada.');
}

export async function updateLandingPage(projectId: string, page: LandingPage, status?: LandingPage['status']) {
    const table = supabase.from('landing_pages');
    const command = status ? table.update({ status }) : table.delete();
    const { data, error } = await command.eq('id', page.id).eq('landing_page_project_id', projectId)
        .eq('status', page.status).select('id,status').single();
    if (error || data?.id !== page.id || (status && data.status !== status)) throw new Error('Alteração não confirmada.');
}
