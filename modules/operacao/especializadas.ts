import {taskAssignees} from '../trabalho/public';
import {supabase} from '../../lib/supabase';
import {getCompanyDisplayName} from '../../lib/utils';

export async function specializedProject(contract: string, delivery: string | null, type:'traffic_management'|'website'|'landing_page', notesOnly=false) {
    const {data: project,error} = await supabase.from('operational_projects')
        .select('id,company_name,company_alias,archived,services,deliveries').eq('id',contract).maybeSingle();
    if (error) throw error;
    if (!project || project.archived || String(project.id) !== contract ||
        !Array.isArray(project.services) || !project.services.some((s: any) => (s?.id ?? s) === type)) {
        return {state:'unavailable'} as const;
    }
    const company = getCompanyDisplayName(project.company_name, project.company_alias);
    const table = type === 'traffic_management' ? 'traffic_projects' :
        type === 'website' ? 'website_projects' : 'landing_page_projects';
    const query = (notesOnly
        ? supabase.from('traffic_projects').select('id,acceptance_id,item_number,strategy_meeting_notes,strategy_version')
        : supabase.from(table).select('*')).eq('acceptance_id',contract);
    // O vínculo vem do item contratado, nunca da primeira ficha que ainda existe.
    const firstNumber = project.services.findIndex((s:any) => (s?.id ?? s) === type)+1;
    const expected = project.deliveries?.find((d:{item_number:number;service_id:string;id:string}) =>
        d.service_id===type && (delivery===null ? d.item_number===firstNumber : d.id===delivery));
    if (Array.isArray(project.deliveries) && !expected) {
        return delivery===null ? {state:'pending',company} as const : {state:'unavailable'} as const;
    }
    const target = delivery ?? expected?.id;
    const {data,error: failure} = await (target ? query.eq('id',target) :
        query.eq('item_number',firstNumber)).maybeSingle();
    if (failure) throw failure;
    if (!data) return delivery === null ? {state:'pending',company} as const : {state:'unavailable'} as const;
    if (String(data.acceptance_id) !== contract || !data.id || (target != null && data.id !== target) ||
        (delivery === null && data.item_number != null && data.item_number !== firstNumber) ||
        (project.deliveries && !project.deliveries.some((d:{id:string;service_id:string}) => d.id === data.id && d.service_id === type))) {
        throw new Error('Entrega incompatível.');
    }
    return {state:'ready',company,project:data} as const;
}

export async function listWebsites(id:string) {
    const {data,error} = await supabase.from('websites').select('id,name,status,created_at')
        .eq('website_project_id',id).order('created_at',{ascending:false});
    if (error || !data) throw new Error('Sites indisponíveis.');
    return data;
}

export async function createWebsite(project:string,name:string) {
    const {data,error} = await supabase.from('websites')
        .insert({website_project_id:project,name,status:'content_received'}).select().single();
    if (error || !data?.id || data.website_project_id !== project) throw new Error('Criação sem confirmação.');
    return data;
}

export async function changeWebsite(project:string, page:{id:string;status:string}, status?:string) {
    const table = supabase.from('websites');
    const {data,error} = await (status ? table.update({status}) : table.delete()).eq('id',page.id)
        .eq('website_project_id',project).eq('status',page.status).select('id,status').single();
    if (error || data?.id !== page.id || (status && data.status !== status)) throw new Error('Alteração sem confirmação.');
}

export async function campaignBoard(project:string) {
    const {data,error} = await supabase.from('traffic_campaigns').select('*')
        .eq('traffic_project_id',project).order('created_at',{ascending:false});
    if (error || !data) throw new Error('Campanhas indisponíveis.');
    const steps: Record<string,any[]> = {};
    if (data.length) {
        const timeline = await supabase.from('traffic_campaign_timeline').select('*')
            .in('campaign_id',data.map(c => c.id)).order('order_index');
        if (timeline.error || !timeline.data) throw new Error('Etapas indisponíveis.');
        for (const step of timeline.data) (steps[step.campaign_id] ??= []).push(step);
    }
    return {campaigns:data,steps};
}

export async function campaignOwners() {
    return (await taskAssignees()).map(person => ({...person, full_name:person.name}));
}

export async function createCampaign(project:string, platform:string,name:string) {
    const {data,error} = await supabase.from('traffic_campaigns')
        .insert({traffic_project_id:project,platform,name:name.trim()}).select().single();
    if (error || !data?.id || data.traffic_project_id !== project) throw new Error('Criação de campanha sem confirmação.');
    return data;
}

export async function changeCampaign(project:string,id:string,status?:'ended'|'active') {
    const table = supabase.from('traffic_campaigns');
    const {data,error} = await (status ? table.update({status}) : table.delete())
        .eq('id',id).eq('traffic_project_id',project).select('id,status').single();
    return !error && data?.id === id && (!status || data.status === status);
}

export async function saveTimelineStep(id:string,campaign:string,version:number,changes:object) {
    const {data,error} = await supabase.from('traffic_campaign_timeline').update(changes)
        .eq('id',id).eq('campaign_id',campaign).eq('step_version',version).select().single();
    if (error || data?.id!==id || data.campaign_id!==campaign || data.step_version!==version+1) {
        throw new Error('Etapa sem confirmação. Confira a versão atual.');
    }
    return data;
}

export async function transitionStep(delivery:string,campaign:string,step:{id:string;step_version:number;step_key:string},reopen:boolean) {
    const {data,error} = await supabase.rpc('transition_campaign_step', {
        p_delivery:delivery,p_campaign:campaign,p_step:step.id,p_version:step.step_version,p_reopen:reopen,
    });
    const final = step.step_key==='finalization';
    if (error || data?.id!==campaign || data.current?.id!==step.id || data.current.campaign_id!==campaign ||
        data.current.step_version!==step.step_version+1 || data.current.status!==(reopen?'in_progress':'completed') ||
        (final ? data.status!==(reopen?'active':'ended') :
            data.following?.campaign_id!==campaign || data.following.status!==(reopen?'pending':'in_progress'))) {
        throw new Error('Mudança de etapa sem confirmação. Confira a versão atual.');
    }
    return data;
}

export async function initializeTimeline(steps:{campaign_id:string;step_key:string}[]) {
    const {data,error} = await supabase.from('traffic_campaign_timeline').insert(steps).select();
    return !error && data?.length === steps.length && steps.every(s =>
        data.some(d=>d.id && d.step_key === s.step_key && d.campaign_id === s.campaign_id)) ? data : null;
}

export async function saveStrategy(contract:string, delivery:string, notes:string, version:number) {
    const {data,error}=await supabase.rpc('save_strategy_notes',{
        p_contract:contract,p_delivery:delivery,p_version:version,p_notes:notes,
    });
    if (error || data?.id!==delivery || data.version!==version+1 || data.notes!==notes) {
        throw new Error('Notas sem confirmação.');
    }
    return data.version;
}
