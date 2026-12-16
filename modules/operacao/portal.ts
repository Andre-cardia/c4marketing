import { supabase } from '../../lib/supabase';
import { listLandingPages } from './landingPages';
import { listWebsites } from './especializadas';
import type { Progress } from './catalogo';

export interface ProjectSummary {
    id: string;
    type: 'traffic' | 'landing_page' | 'website' | 'preparing' | 'common';
    acceptance: {id:number;name:string;company_name:string;company_alias:string|null};
    data: Progress;
    subItems: unknown[];
    pagesUnavailable?: boolean;
}

// O vínculo da conta é verificado no banco. A prévia reduz a lista a um contrato.
export async function loadPortal(previewId?: string) {
    const deliveries: Progress[] = [];
    for (;;) {
        let query = supabase.from('delivery_progress').select('*',{count:'exact'});
        if (previewId !== undefined) query = query.eq('acceptance_id',previewId);
        const {data,error,count} = await query.order('acceptance_id',{ascending:false}).order('item_number')
            .range(deliveries.length,deliveries.length+499);
        if (error || !data || data.some(d=>previewId !== undefined && String(d.acceptance_id) !== previewId)) {
            throw new Error('Erro ao consultar entregas.');
        }
        deliveries.push(...data);
        if (count == null || deliveries.length >= count) break;
        if (!data.length) throw new Error('Lista incompleta.');
    }
    const projects: ProjectSummary[] = [];
    for (let i=0;i<deliveries.length;i+=6) {
        projects.push(...await Promise.all(deliveries.slice(i,i+6).map(summary)));
    }
    return { projects, incomplete:projects.some(p => p.pagesUnavailable && p.type !== 'landing_page') };
}

async function summary(d:Progress): Promise<ProjectSummary> {
    const p: ProjectSummary = {
        id:d.id, type:d.provisioned ? 'common' : 'preparing',
        acceptance:{id:d.acceptance_id,name:d.name,company_name:d.company_name,company_alias:d.company_alias},
        data:d, subItems:[],
    };
    if (!d.provisioned) return p;
    try {
        if (d.service_id === 'traffic_management') {
            p.type='traffic';
            const {data,error} = await supabase.from('traffic_campaigns')
                .select('id,name,platform,status,timeline:traffic_campaign_timeline(step_key,status)')
                .eq('traffic_project_id',d.id).order('created_at',{ascending:false});
            if (error || !data) throw new Error('Campanhas indisponíveis.');
            p.subItems=data;
        } else if (d.service_id === 'landing_page') {
            p.type='landing_page';
            p.subItems=await listLandingPages(d.id);
        } else if (d.service_id === 'website') {
            p.type='website';
            p.subItems=await listWebsites(d.id);
        }
    } catch { p.pagesUnavailable=true; }
    return p;
}
