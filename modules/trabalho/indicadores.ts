import { supabase } from '../../lib/supabase';

type MonthlyCounts = { backlog: number; in_progress: number; approval: number; done: number };
export type Indicators = { active: number; deliveries: number; months: Record<string, MonthlyCounts> };

export async function taskIndicators(): Promise<Indicators> {
    const { data, error } = await supabase.rpc('dashboard_task_indicators');
    if (error || !data?.months || !Number.isInteger(data.active) || !Number.isInteger(data.deliveries)) {
        throw new Error('Indicadores indisponíveis');
    }
    return data;
}
