import PageHeading from '../components/PageHeading';
import { canAccess } from '../lib/navigation';
import { useEffect, useRef } from 'react';
import { Bot, Loader2, MessageSquare, Plus, Send, Trash2, User } from 'lucide-react';
import { useBrainChat, BrainNotice, formatTrafficSessionTitle } from '../modules/brain/public';
import { useUserRole } from '../lib/UserRoleContext';
import { GenUIParser } from '../components/chat/GenUIParser';


const WELCOME_MESSAGE = `Olá! Sou o Agente Especialista em Gestão de Tráfego da C4.

Posso analisar o questionário inicial do cliente e montar uma estratégia completa de campanhas para Google Ads e Meta Ads, com plano de execução e relatório pronto para apresentação.`;

export default function TrafficAgentChat() {
    const { avatarUrl, userRole, loading: roleLoading } = useUserRole();
    const {
        sessions, currentSessionId, setCurrentSessionId, messages, input, setInput, isLoading, disabled,
        isSessionsLoading, creating, busy, deletingSessionId, confirmDeleteId, handleNewChat,
        handleDeleteSession, send, notice, retry,
    } = useBrainChat('traffic');
    const messagesEndRef = useRef<HTMLDivElement>(null);
    const currentSession = sessions.find(session => session.id === currentSessionId);
    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages, isLoading]);

    if (!roleLoading && !canAccess(userRole, '/traffic-agent')) {
        return (
            <div className="flex items-center justify-center min-h-[400px] text-neutral-500">
                <p>Acesso restrito a gestores.</p>
            </div>
        );
    }

    return (
        <div>
            <PageHeading section="Inteligência artificial" title="Agente de tráfego" />

            <div className="c4-panel c4-conversation">
                <div className="h-full flex">
                    <aside className="hidden md:flex w-72 border-r border-slate-200 dark:border-neutral-800 flex-col bg-slate-50 dark:bg-neutral-950/70">
                        <div className="p-4 border-b border-slate-200 dark:border-neutral-800">
                            <button
                                onClick={handleNewChat} disabled={isSessionsLoading || creating || !!deletingSessionId}
                                className="c4-primary w-full"
                            >
                                <Plus className="w-4 h-4" />
                                Nova Conversa
                            </button>
                        </div>

                        <div className="flex-1 overflow-y-auto p-2 space-y-1 custom-scrollbar">
                            {isSessionsLoading ? (
                                <div className="px-3 py-2 text-xs text-slate-400">Carregando histórico...</div>
                            ) : sessions.length === 0 ? (
                                <div className="px-3 py-2 text-xs text-slate-500">
                                    Sem histórico ainda. Crie sua primeira conversa.
                                </div>
                            ) : (
                                sessions.map((session) => (
                                    <div
                                        key={session.id}
                                        className={`w-full text-left px-3 py-3 rounded-lg text-sm transition-colors ${session.id === currentSessionId
                                            ? 'bg-slate-200 dark:bg-neutral-800'
                                            : 'text-slate-600 dark:text-neutral-400 hover:bg-slate-100 dark:hover:bg-neutral-900'
                                            }`}
                                    >
                                        <div className="flex items-center gap-2">
                                            <button
                                                onClick={() => setCurrentSessionId(session.id)} disabled={creating}
                                                className="flex-1 min-w-0 text-left"
                                            >
                                                <div className="flex items-center gap-2">
                                                    <MessageSquare className="w-4 h-4 shrink-0 opacity-70" />
                                                    <span className="truncate">{formatTrafficSessionTitle(session)}</span>
                                                </div>
                                            </button>
                                            <button
                                                onClick={(event) => {
                                                    event.stopPropagation();
                                                    handleDeleteSession(session.id);
                                                }}
                                                disabled={busy(session.id)}
                                                className={`shrink-0 p-1.5 rounded disabled:opacity-50 disabled:cursor-not-allowed transition-colors ${confirmDeleteId === session.id
                                                    ? 'text-rose-400 bg-rose-500/20 hover:bg-rose-500/30'
                                                    : 'text-slate-500 hover:text-rose-400 hover:bg-rose-500/10'
                                                    }`}
                                                title={confirmDeleteId === session.id ? 'Clique novamente para confirmar' : 'Excluir conversa'}
                                                aria-label="Excluir conversa"
                                            >
                                                {deletingSessionId === session.id ? (
                                                    <Loader2 className="w-4 h-4 animate-spin" />
                                                ) : (
                                                    <Trash2 className="w-4 h-4" />
                                                )}
                                            </button>
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>
                    </aside>

                    <section aria-label="Conversa" className="flex-1 flex flex-col min-w-0">
                        <div className="h-16 border-b border-slate-200 dark:border-neutral-800 px-5 flex items-center justify-between">
                            <div className="flex items-center gap-3 min-w-0">
                                <div className="p-2 rounded-lg bg-brand-coral/15 text-brand-coral">
                                    <Bot className="w-4 h-4" />
                                </div>
                                <div className="min-w-0">
                                    <p className="text-sm font-semibold truncate">
                                        {currentSession ? formatTrafficSessionTitle(currentSession) : 'Agente de tráfego'}
                                    </p>
                                    <p className="text-[11px] uppercase tracking-wider text-slate-500">
                                        Google Ads + Meta Ads
                                    </p>
                                </div>
                            </div>
                            <button
                                onClick={handleNewChat} disabled={isSessionsLoading || creating || !!deletingSessionId}
                                className="md:hidden text-xs text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-neutral-700 px-2 py-1 rounded"
                            >
                                Nova
                            </button>
                        </div>

                        <div className="flex-1 overflow-y-auto px-4 py-5 space-y-4 custom-scrollbar">
                            {messages.length === 0 && !isLoading && !notice && (
                                <div className="max-w-4xl">
                                    <div className="inline-flex items-center gap-2 text-[11px] uppercase tracking-wider text-slate-500 mb-2">
                                        <Bot className="w-3 h-3" />
                                        Agente de tráfego
                                    </div>
                                    <div className="bg-slate-100 dark:bg-neutral-800/70 border border-slate-200 dark:border-neutral-700 rounded-xl p-4 text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                                        {WELCOME_MESSAGE}
                                    </div>
                                </div>
                            )}

                            {messages.map((msg) => (
                                <div key={msg.id} className={`flex gap-3 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                                    {msg.role === 'assistant' && (
                                        <div className="w-8 h-8 rounded-full bg-brand-coral/20 flex items-center justify-center shrink-0">
                                            <Bot className="w-4 h-4 text-brand-coral" />
                                        </div>
                                    )}

                                    <div
                                        className={`max-w-[90%] rounded-2xl p-4 text-sm leading-relaxed ${msg.role === 'user'
                                            ? 'bg-brand-coral text-white rounded-br-md'
                                            : 'bg-slate-100 dark:bg-neutral-800/70 border border-slate-200 dark:border-neutral-700 text-slate-900 dark:text-slate-100 rounded-bl-md custom-thesys-wrapper'
                                            }`}
                                    >
                                        {msg.role === 'user' ? (
                                            msg.content
                                        ) : (
                                            <GenUIParser content={msg.content} />
                                        )}
                                    </div>

                                    {msg.role === 'user' && (
                                        <div className="w-8 h-8 rounded-full bg-neutral-700 flex items-center justify-center shrink-0 overflow-hidden">
                                            {avatarUrl ? (
                                                <img src={avatarUrl} alt="Usuário" className="w-full h-full object-cover" />
                                            ) : (
                                                <User className="w-4 h-4 text-slate-300" />
                                            )}
                                        </div>
                                    )}
                                </div>
                            ))}

                            {isLoading && (
                                <div className="flex gap-3">
                                    <div className="w-8 h-8 rounded-full bg-brand-coral/20 flex items-center justify-center shrink-0">
                                        <Bot className="w-4 h-4 text-brand-coral" />
                                    </div>
                                    <div className="bg-neutral-800 border border-slate-200 dark:border-neutral-700 rounded-xl p-3">
                                        <Loader2 className="w-4 h-4 animate-spin text-brand-coral" />
                                    </div>
                                </div>
                            )}

                            <div ref={messagesEndRef} />
                        </div>

                        <BrainNotice notice={notice} retry={retry} />
                        <form onSubmit={send} className="border-t border-slate-200 dark:border-neutral-800 p-4">
                            <div className="relative">
                                <input
                                    value={input} disabled={disabled}
                                    onChange={(event) => setInput(event.target.value)}
                                    placeholder="Ex: monte a estrategia inicial da Amplexo com base no questionario de trafego..."
                                    className="w-full bg-white dark:bg-neutral-950 border border-slate-200 dark:border-neutral-700 text-slate-900 dark:text-slate-100 placeholder-slate-500 rounded-xl py-3 pl-4 pr-12 text-sm focus:outline-none focus:border-brand-coral/60"
                                />
                                <button
                                    type="submit" aria-label="Enviar mensagem"
                                    disabled={!input.trim() || disabled}
                                    className="absolute right-2 top-1/2 -translate-y-1/2 p-2 bg-brand-coral text-white rounded-lg disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    <Send className="w-4 h-4" />
                                </button>
                            </div>
                        </form>
                    </section>
                </div>
            </div>
        </div>
    );
}
