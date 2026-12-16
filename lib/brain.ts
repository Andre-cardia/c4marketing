import { agendaQuestion, agendaAnswer } from './agenda';
import { supabase } from './supabase';

import { TRAFFIC_SESSION_PREFIX, brainResult, isUuid, validBrainAnswer, type AskBrainResponse } from '../supabase/functions/_shared/brain-result';
export { TRAFFIC_SESSION_PREFIX, LEGACY_TRAFFIC_SESSION_MARKERS, isTrafficSession, normalizeText } from '../supabase/functions/_shared/brain-result';
export type { AskBrainResponse, BrainDocument, BrainSuccess, BrainFailure } from '../supabase/functions/_shared/brain-result';

export interface ChatSession {
    id: string;
    title: string;
    created_at: string;
}

export interface ChatMessage {
    id: string;
    session_id: string;
    role: 'user' | 'assistant';
    content: string;
    created_at: string;
}

function isInvalidJwtMessage(message: string): boolean {
    const normalized = typeof message === 'string' ? message.toLowerCase() : '';
    return normalized.includes('invalid jwt')
        || normalized.includes('jwt expired')
        || normalized.includes('token is expired')
        || normalized.includes('jwt malformed')
        || normalized.includes('session from session_id claim in jwt does not exist')
        || normalized.includes('sessao invalida')
        || normalized.includes('sessão inválida')
        || normalized.includes('sessao expirada')
        || normalized.includes('sessão expirada');
}

type ChatBrainPayload = {
    query: string;
    request_id: string;
    session_id: string | null;
    client_today?: string;
    client_tz?: string;
    forced_agent?: string;
}

function normalizeAccessToken(token?: string | null): string | null {
    if (!token) return null;
    const cleaned = token.trim().replace(/^Bearer\s+/i, '');
    const parts = cleaned.split('.');
    if (parts.length !== 3) return null;
    if (!parts[0] || !parts[1] || !parts[2]) return null;
    return cleaned;
}

async function callChatBrainDirect(payload: ChatBrainPayload, bearerToken: string): Promise<AskBrainResponse> {
    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
    const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

    if (!supabaseUrl || !anonKey) {
        throw new Error('Supabase env ausente no frontend (URL/ANON_KEY).');
    }

    const safeToken = normalizeAccessToken(bearerToken);
    if (!safeToken) {
        throw new Error('invalid_jwt_format');
    }

    const res = await fetch(`${supabaseUrl}/functions/v1/chat-brain`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            apikey: anonKey,
            Authorization: `Bearer ${safeToken}`,
        },
        body: JSON.stringify(payload),
    });

    const body = await res.json().catch(() => ({}));
    return transportResult(body, res.status);
}

function transportResult(body: any, status: number): AskBrainResponse {
    if (status === 403) return { ok: false, code: 'forbidden' };
    if (status === 401 || isInvalidJwtMessage(body?.error?.message ?? body?.error ?? body?.message)) {
        return { ok: false, code: 'reauth' };
    }
    if (status < 200 || status >= 300) return { ok: false, code: 'unavailable' };
    return brainResult(body);
}

async function callChatBrainInvoke(payload: ChatBrainPayload, bearerToken?: string | null): Promise<AskBrainResponse> {
    const safeToken = normalizeAccessToken(bearerToken);
    const headers = safeToken ? { Authorization: `Bearer ${safeToken}` } : undefined;
    const { data, error } = await supabase.functions.invoke('chat-brain', {
        body: payload,
        headers,
    });

    if (error) {
        const details = await parseInvokeError(error, '');
        return transportResult({ error: details }, error.context?.status || 503);
    }
    return transportResult(data, 200);
}

async function getValidAccessToken(): Promise<string | null> {
    const getSessionToken = async (): Promise<string | null> => {
        const { data: sessionData } = await supabase.auth.getSession();
        return normalizeAccessToken(sessionData.session?.access_token ?? null);
    };

    // Pré-check não bloqueante: usa token local se existir.
    const localToken = await getSessionToken();
    if (localToken) return localToken;

    // Mitiga corrida de inicialização do Supabase Auth no carregamento da página.
    await new Promise((resolve) => setTimeout(resolve, 120));
    const retryLocalToken = await getSessionToken();
    if (retryLocalToken) return retryLocalToken;

    // Se não houver token local, tenta refresh uma vez.
    const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
    if (!refreshError && refreshed.session?.access_token) {
        return normalizeAccessToken(refreshed.session.access_token);
    }

    return null;
}

async function parseInvokeError(error: any, fallback: string): Promise<string> {
    let details = error?.message || fallback;

    if (typeof error === 'object' && error !== null && 'context' in error) {
        try {
            const body = await (error as any).context.json();
            if (body?.error) details = body.error.message || body.error;
            else if (body?.message) details = body.message;
        } catch {
            // keep fallback details
        }
    }

    return details;
}

export async function addToBrain(content: string, metadata: Record<string, any> = {}) {
    const token = await getValidAccessToken();
    const headers = token ? { Authorization: `Bearer ${token}` } : undefined;

    let { data, error } = await supabase.functions.invoke('embed-content', {
        body: { content, metadata },
        headers,
    });

    if (error) {
        const details = await parseInvokeError(error, 'Falha ao enviar conteúdo para o cérebro');
        if (isInvalidJwtMessage(details)) {
            const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
            const retryToken = refreshed?.session?.access_token;
            if (!refreshError && retryToken) {
                const retry = await supabase.functions.invoke('embed-content', {
                    body: { content, metadata },
                    headers: { Authorization: `Bearer ${retryToken}` },
                });
                data = retry.data;
                error = retry.error;
            }
        }
    }

    if (error || data?.success !== true || data?.error) throw new Error('Envio não confirmado.');
    return data;
}

export async function askBrain(
    query: string,
    sessionId?: string,
    options?: { forcedAgent?: string; requestId?: string }
): Promise<AskBrainResponse> {
    const schedule = !options?.forcedAgent && agendaQuestion(query);
    if (schedule) return agendaAnswer(schedule);
    const now = new Date();
    const clientToday = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const clientTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    const payload: ChatBrainPayload = {
        query,
        request_id: options?.requestId ?? crypto.randomUUID(),
        session_id: sessionId || null,
        client_today: clientToday,
        client_tz: clientTimezone,
    };

    if (options?.forcedAgent) {
        payload.forced_agent = options.forcedAgent;
    }
    try {
        let token = await getValidAccessToken();
        // Só repetimos automaticamente em uma rejeição de autenticação, antes
        // de executar a pergunta. Nunca reenviar uma ação após falha do provedor.
        for (let attempt = 0; token && attempt < 2; attempt++) {
            const invoked = await callChatBrainInvoke(payload, token);
            if (invoked.ok === true || invoked.code !== 'reauth') return invoked;
            const direct = await callChatBrainDirect(payload, token);
            if (direct.ok === true || direct.code !== 'reauth') return direct;
            if (attempt === 0) {
                const { data, error } = await supabase.auth.refreshSession();
                token = error ? null : normalizeAccessToken(data?.session?.access_token);
            }
        }
        return { ok: false, code: 'reauth' };
    } catch {
        return { ok: false, code: 'unavailable' };
    }
}

export async function createChatSession(title: string = 'Nova Conversa'): Promise<ChatSession> {
    const { data, error } = await supabase
        .rpc('create_chat_session', { title });

    if (error || !isUuid(data)) throw new Error('Sessão não confirmada.');

    return {
        id: data,
        title,
        created_at: new Date().toISOString(),
    };
}

export async function getChatSessions(): Promise<ChatSession[]> {
    const { data, error } = await supabase
        .from('chat_sessions_view')
        .select('*')
        .order('created_at', { ascending: false });

    if (error || !Array.isArray(data)) throw new Error('Histórico indisponível.');
    return data;
}

export async function getChatMessages(sessionId: string): Promise<ChatMessage[]> {
    const { data, error } = await supabase
        .from('chat_messages_view')
        .select('*')
        .eq('session_id', sessionId)
        .order('created_at', { ascending: true });

    if (error || !Array.isArray(data) || data.some(m => m.session_id !== sessionId)) {
        throw new Error('Histórico indisponível.');
    }
    return data.filter(m => m.role === 'user' || (m.role === 'assistant' && validBrainAnswer(m.content)));
}

export async function addChatMessage(sessionId: string, role: 'user' | 'assistant', content: string, id: string) {
    if (role === 'assistant' && !validBrainAnswer(content)) throw new Error('Resposta inválida.');
    const { data, error } = await supabase.rpc('add_chat_message', {
        p_session_id: sessionId,
        p_role: role,
        p_content: content,
        p_message_id: id,
    });

    if (error || !isUuid(data) || data !== id) throw new Error('Gravação não confirmada.');
    return data;
}

// --- Helper functions for session segregation ---

export function formatTrafficSessionTitle(session: ChatSession): string {
    const title = session.title || '';
    if (title.startsWith(TRAFFIC_SESSION_PREFIX)) {
        return title.slice(TRAFFIC_SESSION_PREFIX.length).trim() || 'Conversa sem titulo';
    }
    return title;
}

export function buildTrafficSessionTitle(): string {
    const now = new Date();
    const date = now.toLocaleDateString('pt-BR');
    const time = now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    return `${TRAFFIC_SESSION_PREFIX} ${date} ${time}`;
}

export async function deleteChatSession(sessionId: string) {
    const { data, error } = await supabase.rpc('delete_chat_session', {
        p_session_id: sessionId,
    });

    if (error || data !== true) throw new Error('Exclusão não confirmada.');
    return data;
}

export async function updateChatSessionTitle(sessionId: string, title: string): Promise<void> {
    const { error, data } = await supabase.rpc('update_chat_session_title', {
        p_session_id: sessionId,
        p_title: title,
    });
    if (error || data !== true) throw new Error('Título não confirmado.');
}

export async function getProjectCredentials(acceptanceId: number): Promise<string | null> {
    const { data, error } = await supabase.rpc('get_project_credentials', {
        p_acceptance_id: acceptanceId,
    });
    if (error) throw error;
    return data as string | null;
}

export async function upsertProjectCredentials(acceptanceId: number, credentials: string): Promise<void> {
    const { error } = await supabase.rpc('upsert_project_credentials', {
        p_acceptance_id: acceptanceId,
        p_credentials: credentials,
    });
    if (error) throw error;
}
