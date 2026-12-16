import { hasBrainError, type AskBrainResponse } from '../supabase/functions/_shared/brain-result';
import { supabase } from './supabase';

export type HostProfile = {
    label: string;
    slug: string;
    duration: number;
    gap: number;
    enabled: boolean;
    weekly: ([number, number] | null)[];
    google_email?: string;
};
export type Meeting = {
    id: string;
    version: number;
    subject: string;
    start_at: string;
    end_at: string;
    guest_name: string;
    guest_email: string;
    cancelled: boolean;
    mine: boolean;
    project_id: number | null;
    lead_id: string | null;
    agenda_hosts: Pick<HostProfile, 'label' | 'slug'>;
    meet_url: string | null;
    sync_pending: boolean;
    notice_pending: boolean;
};
export type Context = { projectId?: number; leadId?: string; company?: string; name?: string; email?: string };
export const zone = 'America/Sao_Paulo';
export const dayKey = (n = 0) =>
    new Intl.DateTimeFormat('sv-SE', { timeZone: zone }).format(Date.now() + n * 86400000);
export const timeOf = (instant: string) =>
    new Date(instant).toLocaleTimeString('pt-BR', { timeZone: zone, hour: '2-digit', minute: '2-digit' });
export const when = (instant: string) =>
    new Date(instant).toLocaleDateString('pt-BR', {
        timeZone: zone,
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    }) +
    ' · ' +
    timeOf(instant);
export const urlFor = (slug: string) => window.location.origin + '/agendar/' + slug;

type Result = {
    host: HostProfile | null;
    googleReady: boolean;
    slots: string[];
    bookings: Meeting[];
    association?: Pick<Meeting, 'id' | 'version'> & Partial<Pick<Meeting, 'project_id' | 'lead_id'>>;
    booking: Meeting & { google_invite?: boolean; manage_token?: string };
    url: string;
    nonce: string;
};

export async function agenda(action: string, args: Record<string, unknown> = {}): Promise<Result> {
    const { data, error } = await supabase.functions.invoke('agenda', { body: { ...args, action } });
    if (error || !data) throw new Error('Agenda indisponível. Tente novamente.');
    if (data.error) throw new Error(data.error);
    if (hasBrainError(data)) throw new Error('Agenda indisponível. Tente novamente.');
    return data;
}

export function agendaQuestion(input: string) {
    const q = input
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
    if (
        !/\b(agenda|reunioes|reuniao|compromissos)\b/.test(q) ||
        /\b(crie|agende|marque|remarque|cancele|exclua|criar|marcar|cancelar|reagendar|resumo|ata)\b/.test(q)
    )
        return null;
    if (
        /\b(ontem|passad[ao]s?|semana|mes|segunda|terca|quarta|quinta|sexta|sabado|domingo|depois|sobre|crie|alterar|pauta|relatorio|como|integrar|tarefa|tarefas|historico)\b|\d/.test(
            q,
        )
    )
        return null;
    if (!/\b(agenda|quais|quando|liste|mostre|hoje|amanha|proxim[ao]s?)\b/.test(q)) return null;
    return {
        team: /\b(equipe|time)\b/.test(q),
        day: q.includes('amanha') ? dayKey(1) : q.includes('hoje') ? dayKey() : null,
    };
}

export async function agendaAnswer(request: NonNullable<ReturnType<typeof agendaQuestion>>): Promise<AskBrainResponse> {
    try {
        const { bookings } = await agenda('brain', request);
        if (!Array.isArray(bookings) || bookings.some(b => !b || typeof b.subject !== 'string'
            || typeof b.start_at !== 'string' || !Number.isFinite(Date.parse(b.start_at))
            || (request.team && typeof b.agenda_hosts?.label !== 'string'))) {
            return { ok: false, code: 'agenda' };
        }
        const items = bookings.filter(
            (b) =>
                !request.day ||
                new Intl.DateTimeFormat('sv-SE', { timeZone: zone }).format(new Date(b.start_at)) === request.day,
        );
        const label = request.team ? 'Agenda da equipe' : 'Sua agenda';
        const lines = items.slice(0, 12).map((b) => {
            const title = b.subject.replace(/[^\p{L}\p{N} ,.-]/gu, ' ');
            return (
                '• ' +
                when(b.start_at) +
                ' · ' +
                title +
                (request.team ? ' · ' + b.agenda_hosts.label.replace(/[^\p{L}\p{N} ,.-]/gu, ' ') : '')
            );
        });
        return {
            ok: true,
            answer: label + ' na C4 (Brasília)\n\n' + (lines.join('\n') || 'Nenhuma reunião neste período.'),
            documents: [],
            meta: { source: 'agenda' },
        };
    } catch {
        return { ok: false, code: 'agenda' };
    }
}
