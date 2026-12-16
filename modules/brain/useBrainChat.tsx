import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
    addChatMessage, askBrain, buildTrafficSessionTitle, createChatSession, deleteChatSession,
    getChatMessages, getChatSessions, isTrafficSession, TRAFFIC_SESSION_PREFIX, updateChatSessionTitle,
    type BrainDocument, type BrainFailure, type BrainSuccess, type ChatMessage, type ChatSession,
} from '../../lib/brain';
import { isTrafficOutOfScopeIntent } from '../../supabase/functions/_shared/brain-result';

type Pending = {
    query: string;
    userId: string;
    assistantId: string;
    sent: boolean;
    response?: BrainSuccess;
    retryBlocked?: BrainFailure['code'];
};
type Thread = {
    messages: (ChatMessage & { sources?: BrainDocument[] })[];
    input: string;
    loading?: boolean;
    pending?: Pending;
    notice?: string;
    historyFailed?: boolean;
};
const empty: Thread = { messages: [], input: '' };
const errors: Record<BrainFailure['code'], string> = {
    reauth: 'Sessão expirada. Entre novamente para continuar.',
    forbidden: 'O acesso a esta conversa foi recusado.',
    unavailable: 'Não foi possível consultar o assistente. Tente novamente.',
    invalid: 'O assistente não retornou uma resposta válida. Tente novamente.',
    agenda: 'Não foi possível consultar a Agenda C4. Tente novamente.',
    scope: 'O Agente de tráfego só consulta clientes, tarefas e questionários. Não executa alterações nem consultas comerciais ou financeiras.',
    task_ui: 'Para excluir uma tarefa ou alterar o prazo, abra a tarefa no quadro do projeto e confirme a alteração lá.',
    write_unconfirmed: 'Não foi possível confirmar a alteração. Confira o registro antes de repetir o pedido.',
};

export function BrainNotice({ notice, retry }: { notice?: string; retry?: () => void }) {
    if (!notice) return null;
    return <div role="alert" className="px-4 py-2 text-sm bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-100">
        {notice}
        {retry && <button type="button" onClick={retry} className="ml-2 font-semibold underline">Tentar novamente</button>}
    </div>;
}

export function useBrainChat(mode: 'brain' | 'traffic' | 'widget', options: { title?: string; forcedAgent?: string } = {}) {
    const forcedAgent = mode === 'traffic' ? 'Agent_MarketingTraffic' : options.forcedAgent;
    const traffic = forcedAgent === 'Agent_MarketingTraffic';
    const [sessions, setSessions] = useState<ChatSession[]>([]);
    const [currentSessionId, select] = useState<string | null>(null);
    const [threads, setThreads] = useState<Record<string, Thread>>({});
    const [isSessionsLoading, setListing] = useState(mode !== 'widget');
    const [listFailed, setListFailed] = useState(false);
    const [reload, setReload] = useState(0);
    const [creating, setCreating] = useState(false);
    const [deletingSessionId, setDeleting] = useState<string | null>(null);
    const [confirmDeleteId, setConfirm] = useState<string | null>(null);
    const locks = useRef(new Set<string>());
    const key = currentSessionId ?? '';
    const thread = threads[key] ?? empty;
    const update = (id: string, patch: Partial<Thread>) =>
        setThreads(all => ({ ...all, [id]: { ...(all[id] ?? empty), ...patch } }));

    useEffect(() => {
        if (mode === 'widget') return;
        let cancelled = false;
        setListing(true);
        getChatSessions().then(data => {
            if (cancelled) return;
            const filtered = data.filter(s => isTrafficSession(s) === traffic);
            setSessions(filtered);
            select(filtered[0]?.id ?? null);
            setListFailed(false);
        }).catch(() => {
            if (!cancelled) setListFailed(true);
        }).finally(() => {
            if (!cancelled) setListing(false);
        });
        return () => { cancelled = true; };
    }, [mode, traffic, reload]);

    // A seleção só determina qual cache exibir. Nenhuma conclusão assíncrona de A escreve em B.
    const load = async (id: string) => {
        if (locks.current.has(id)) return;
        locks.current.add(id);
        update(id, { loading: true, notice: undefined, historyFailed: false });
        try {
            const messages = await getChatMessages(id);
            update(id, { messages });
        } catch {
            update(id, { historyFailed: true, notice: 'Não foi possível carregar esta conversa.' });
        } finally {
            locks.current.delete(id);
            update(id, { loading: false });
        }
    };
    useEffect(() => {
        if (key && !threads[key]) void load(key);
    }, [key]);

    const create = async (input = '') => {
        if (locks.current.has('') || isSessionsLoading || listFailed) return;
        locks.current.add('');
        setCreating(true);
        try {
            const session = await createChatSession(traffic ? buildTrafficSessionTitle()
                : options.title || 'Conversa: ' + new Date().toLocaleDateString('pt-BR'));
            setSessions(prev => [session, ...prev]);
            update(session.id, { ...empty, input });
            update('', { input: '', notice: undefined });
            select(session.id);
            return session.id;
        } catch {
            update(key, { notice: 'Não foi possível criar a conversa. Tente novamente.' });
        } finally {
            locks.current.delete('');
            setCreating(false);
        }
    };

    const handleDeleteSession = async (id: string) => {
        if (locks.current.has(id) || deletingSessionId || creating) return;
        if (confirmDeleteId !== id) {
            setConfirm(id);
            setTimeout(() => setConfirm(prev => prev === id ? null : prev), 3000);
            return;
        }
        setConfirm(null);
        setDeleting(id);
        locks.current.add(id);
        try {
            await deleteChatSession(id);
            setSessions(prev => prev.filter(s => s.id !== id));
            select(current => current === id ? sessions.find(s => s.id !== id)?.id ?? null : current);
            setThreads(all => {
                const next = { ...all };
                delete next[id];
                return next;
            });
        } catch {
            update(key, { notice: 'Não foi possível confirmar a exclusão da conversa.' });
        } finally {
            locks.current.delete(id);
            setDeleting(null);
        }
    };

    const isLoading = Boolean(isSessionsLoading || creating || deletingSessionId || thread.loading || (key && !threads[key]));
    const disabled = isLoading || listFailed || !!thread.historyFailed;
    const send = async (event?: FormEvent) => {
        event?.preventDefault();
        const query = thread.input.trim();
        if (!query || disabled || locks.current.has(key)) return;
        if (thread.pending?.retryBlocked && thread.pending.query === query) {
            update(key, { notice: errors[thread.pending.retryBlocked] });
            return;
        }
        if (traffic && isTrafficOutOfScopeIntent(query)) {
            update(key, { notice: errors.scope });
            return;
        }
        const id = key || await create(query);
        if (!id || locks.current.has(id)) return;
        locks.current.add(id);
        const turn: Pending = thread.pending?.query === query ? { ...thread.pending } : {
            query, sent: false, userId: crypto.randomUUID(), assistantId: crypto.randomUUID(),
        };
        let messages = thread.messages;
        update(id, { loading: true, notice: undefined, input: '' });
        try {
            if (!turn.sent) {
                await addChatMessage(id, 'user', query, turn.userId);
                messages = [...messages, { id: turn.userId, session_id: id, role: 'user', content: query, created_at: new Date().toISOString() }];
                turn.sent = true;
                update(id, { messages });
            }
            if (!turn.response) {
                const result = await askBrain(query, id, { forcedAgent, requestId: turn.userId });
                if (result.ok === false) {
                    if (result.code === 'write_unconfirmed' || result.code === 'task_ui') turn.retryBlocked = result.code;
                    update(id, { input: query, pending: turn, notice: errors[result.code] });
                    return;
                }
                turn.response = result;
            }
            const { answer, documents, meta } = turn.response;
            // Agenda é uma consulta em tempo real. Assuntos de reservas não entram no histórico.
            if (meta?.source !== 'agenda') await addChatMessage(id, 'assistant', answer, turn.assistantId);
            messages = [...messages, { id: turn.assistantId, session_id: id, role: 'assistant', content: answer,
                created_at: new Date().toISOString(), sources: documents }];
            const notices: string[] = [];
            if (Array.isArray(meta?.memory_write_events) && meta.memory_write_events.some(e => e?.status === 'error')) {
                notices.push('A resposta foi salva no histórico, mas a indexação da memória ficou incompleta.');
            }
            const title = typeof meta?.suggested_session_title === 'string' ? meta.suggested_session_title.trim() : '';
            if (title) {
                const newTitle = traffic ? TRAFFIC_SESSION_PREFIX + ' ' + title : title;
                try {
                    if (isTrafficSession({ title: newTitle }) !== traffic) throw new Error('Título incompatível.');
                    await updateChatSessionTitle(id, newTitle);
                    setSessions(prev => prev.map(s => s.id === id ? { ...s, title: newTitle } : s));
                } catch {
                    notices.push('Não foi possível confirmar o novo título da conversa.');
                }
            }
            update(id, { messages, pending: undefined, notice: notices.join(' ') });
        } catch {
            const notice = !turn.sent ? 'Não foi possível confirmar a gravação da pergunta.'
                : turn.response ? 'Não foi possível confirmar a gravação da resposta. Tente salvar novamente sem consultar a IA.'
                : errors.unavailable;
            update(id, { input: query, pending: turn, notice });
        } finally {
            locks.current.delete(id);
            update(id, { loading: false });
        }
    };

    return {
        sessions, currentSessionId, setCurrentSessionId: select, messages: thread.messages,
        isLoading, disabled, isSessionsLoading, creating, confirmDeleteId, deletingSessionId,
        input: thread.input, setInput: (input: string) => update(key, { input, notice: undefined }),
        handleNewChat: () => create(), handleDeleteSession, send,
        busy: (id: string) => creating || !!deletingSessionId || !!threads[id]?.loading,
        notice: listFailed ? 'Não foi possível carregar as conversas.' : thread.notice,
        retry: isLoading ? undefined : listFailed ? () => setReload(n => n + 1)
            : thread.historyFailed ? () => load(key) : thread.pending && !thread.pending.retryBlocked && thread.notice ? () => send() : undefined,
    };
}
