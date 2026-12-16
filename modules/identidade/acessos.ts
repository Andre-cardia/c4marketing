import { supabase } from '../../lib/supabase';

export interface AccessLog {
    id: string;
    user_id: string;
    accessed_at: string;
    user_email?: string;
}

const fields = 'id, user_id, user_email, accessed_at';

export async function recentAccess(): Promise<AccessLog[]> {
    const { data, error } = await supabase.from('access_logs').select(fields)
        .order('accessed_at', { ascending: false }).limit(100);
    if (error || !data) throw new Error('Acessos indisponíveis.');
    return data;
}

export async function monthlyAccess(month:string, cancelled:()=>boolean): Promise<AccessLog[]> {
    const rows: AccessLog[] = [];
    const first = month + '-01T00:00:00-03:00';
    const next = new Date(first);
    next.setUTCMonth(next.getUTCMonth() + 1);
    while (!cancelled()) {
        const { data, error, count } = await supabase.from('access_logs').select(fields, { count:'exact' })
            .gte('accessed_at',first).lt('accessed_at',next.toISOString())
            .order('accessed_at').order('id').range(rows.length,rows.length+499);
        if (error || !data || count === null || (!data.length && rows.length < count)) {
            throw new Error('Relatório incompleto.');
        }
        rows.push(...data);
        if (rows.length >= count) break;
    }
    return rows;
}
