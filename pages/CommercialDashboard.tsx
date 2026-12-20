import React, { useEffect, useState, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import PageHeading from '../components/PageHeading';
import { useUserRole } from '../lib/UserRoleContext';
import {
    TrendingUp, TrendingDown, DollarSign, Users, BarChart3,
    Percent, Activity, Send, Bot, Loader2, ChevronDown, ArrowUpRight,
    ArrowDownRight, MessageSquare, X, Minus
} from 'lucide-react';
import {
    fetchCommercialContext,
    commercialMonth,
    commercialReport,
    FinancialReadError,
    chatWithDirector,
    CommercialContext,
    MonthlyMetrics,
    ChatMessage
} from '../lib/commercial-ai-agent';

// ─── Formatters ──────────────────────────────────────────────────────────────

const formatCurrency = (val: number) =>
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val);

const formatCompact = (val: number) => {
    if (val >= 1_000_000) return `R$ ${(val / 1_000_000).toFixed(1)}M`;
    if (val >= 1_000) return `R$ ${(val / 1_000).toFixed(1)}K`;
    return formatCurrency(val);
};

// ─── SVG Chart Components ────────────────────────────────────────────────────

const MRRLineChart: React.FC<{ months: MonthlyMetrics[]; comparisonMonths?: MonthlyMetrics[] }> = ({ months, comparisonMonths }) => {
    const width = 700;
    const height = 280;
    const padding = { top: 20, right: 20, bottom: 40, left: 60 };
    const chartW = width - padding.left - padding.right;
    const chartH = height - padding.top - padding.bottom;

    const allValues = [...months.map(m => m.mrr), ...(comparisonMonths?.map(m => m.mrr) || [])];
    const maxVal = Math.max(...allValues, 1);
    const minVal = 0;

    const getX = (i: number) => padding.left + (i / 11) * chartW;
    const getY = (val: number) => padding.top + chartH - ((val - minVal) / (maxVal - minVal)) * chartH;

    const makePath = (data: MonthlyMetrics[]) =>
        data.map((m, i) => `${i === 0 ? 'M' : 'L'} ${getX(i)} ${getY(m.mrr)}`).join(' ');

    const makeAreaPath = (data: MonthlyMetrics[]) =>
        makePath(data) + ` L ${getX(data.length - 1)} ${padding.top + chartH} L ${getX(0)} ${padding.top + chartH} Z`;

    // Y-axis grid lines
    const gridLines = 5;
    const gridValues = Array.from({ length: gridLines }, (_, i) => minVal + ((maxVal - minVal) / (gridLines - 1)) * i);

    return (
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto">
            {/* Grid */}
            {gridValues.map((val, i) => (
                <g key={i}>
                    <line x1={padding.left} y1={getY(val)} x2={width - padding.right} y2={getY(val)}
                        stroke="currentColor" className="text-neutral-300 dark:text-neutral-700" strokeDasharray="4 4" strokeWidth={0.5} />
                    <text x={padding.left - 8} y={getY(val) + 4} textAnchor="end"
                        className="fill-neutral-500 dark:fill-neutral-400 text-[10px]">{formatCompact(val)}</text>
                </g>
            ))}

            {/* Month labels */}
            {months.map((m, i) => (
                <text key={i} x={getX(i)} y={height - 8} textAnchor="middle"
                    className="fill-neutral-500 dark:fill-neutral-400 text-[10px] font-medium">{m.monthLabel}</text>
            ))}

            {/* Comparison line */}
            {comparisonMonths && comparisonMonths.length > 0 && (
                <path d={makePath(comparisonMonths)} fill="none" stroke="#475569" strokeWidth={1.5} strokeDasharray="6 4" />
            )}

            {/* Main area gradient */}
            <defs>
                <linearGradient id="mrrGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#f97316" stopOpacity={0.3} />
                    <stop offset="100%" stopColor="#f97316" stopOpacity={0} />
                </linearGradient>
            </defs>
            <path d={makeAreaPath(months)} fill="url(#mrrGrad)" />

            {/* Main line */}
            <path d={makePath(months)} fill="none" stroke="#10b981" strokeWidth={2.5} strokeLinejoin="round" />

            {/* Data points */}
            {months.map((m, i) => (
                <g key={i}>
                    <circle cx={getX(i)} cy={getY(m.mrr)} r={4} fill="#10b981" stroke="#1e293b" strokeWidth={2} />
                    <title>{`${m.monthLabel}: ${formatCurrency(m.mrr)}`}</title>
                </g>
            ))}
        </svg>
    );
};

const RevenueBarChart: React.FC<{ months: MonthlyMetrics[] }> = ({ months }) => {
    const width = 700;
    const height = 280;
    const padding = { top: 20, right: 20, bottom: 40, left: 60 };
    const chartW = width - padding.left - padding.right;
    const chartH = height - padding.top - padding.bottom;

    const maxVal = Math.max(...months.map(m => m.totalRevenue), 1);

    const barWidth = (chartW / 12) * 0.6;
    const barGap = (chartW / 12) * 0.4;

    // Grid
    const gridLines = 5;
    const gridValues = Array.from({ length: gridLines }, (_, i) => (maxVal / (gridLines - 1)) * i);

    return (
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto">
            {/* Grid */}
            {gridValues.map((val, i) => {
                const y = padding.top + chartH - (val / maxVal) * chartH;
                return (
                    <g key={i}>
                        <line x1={padding.left} y1={y} x2={width - padding.right} y2={y}
                            stroke="currentColor" className="text-neutral-300 dark:text-neutral-700" strokeDasharray="4 4" strokeWidth={0.5} />
                        <text x={padding.left - 8} y={y + 4} textAnchor="end"
                            className="fill-neutral-500 dark:fill-neutral-400 text-[10px]">{formatCompact(val)}</text>
                    </g>
                );
            })}

            {/* Bars */}
            {months.map((m, i) => {
                const x = padding.left + (i * chartW / 12) + barGap / 2;
                const recurringValue = m.mrr;
                const mrrHeight = (recurringValue / maxVal) * chartH;
                const setupHeight = (m.setupRevenue / maxVal) * chartH;
                const totalHeight = mrrHeight + setupHeight;
                const y = padding.top + chartH - totalHeight;

                return (
                    <g key={i}>
                        {/* Recorrente (bottom) */}
                        <rect x={x} y={padding.top + chartH - mrrHeight} width={barWidth} height={mrrHeight}
                            rx={3} fill="#10b981" opacity={0.9}>
                            <title>{`${m.monthLabel} - Recorrente: ${formatCurrency(recurringValue)}`}</title>
                        </rect>
                        {/* Setup (top) */}
                        <rect x={x} y={y} width={barWidth} height={setupHeight}
                            rx={3} fill="#3b82f6" opacity={0.8}>
                            <title>{`${m.monthLabel} - Avulsos: ${formatCurrency(m.setupRevenue)}`}</title>
                        </rect>
                        {/* Month label */}
                        <text x={x + barWidth / 2} y={height - 8} textAnchor="middle"
                            className="fill-neutral-500 dark:fill-neutral-400 text-[10px] font-medium">{m.monthLabel}</text>
                    </g>
                );
            })}

            {/* Legend */}
            <rect x={width - 180} y={8} width={10} height={10} rx={2} fill="#10b981" />
            <text x={width - 166} y={17} className="fill-neutral-500 dark:fill-neutral-400 text-[10px]">Recorrente</text>
            <rect x={width - 100} y={8} width={10} height={10} rx={2} fill="#3b82f6" />
            <text x={width - 86} y={17} className="fill-neutral-500 dark:fill-neutral-400 text-[10px]">Avulsos</text>
        </svg>
    );
};

const ConversionFunnelChart: React.FC<{ months: MonthlyMetrics[] }> = ({ months }) => {
    const width = 700;
    const height = 280;
    const padding = { top: 20, right: 20, bottom: 40, left: 60 };
    const chartW = width - padding.left - padding.right;
    const chartH = height - padding.top - padding.bottom;

    const maxVal = Math.max(...months.map(m => Math.max(m.totalProposals, m.acceptedProposals)), 1);
    const barWidth = (chartW / 12) * 0.35;

    return (
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto">
            {months.map((m, i) => {
                const groupX = padding.left + (i * chartW / 12);
                const proposalH = (m.totalProposals / maxVal) * chartH;
                const acceptedH = (m.acceptedProposals / maxVal) * chartH;

                return (
                    <g key={i}>
                        {/* Proposals */}
                        <rect x={groupX + 2} y={padding.top + chartH - proposalH} width={barWidth} height={proposalH}
                            rx={3} fill="#64748b" opacity={0.6}>
                            <title>{`${m.monthLabel} - Propostas: ${m.totalProposals}`}</title>
                        </rect>
                        {/* Accepted */}
                        <rect x={groupX + barWidth + 4} y={padding.top + chartH - acceptedH} width={barWidth} height={acceptedH}
                            rx={3} fill="#10b981" opacity={0.8}>
                            <title>{`${m.monthLabel} - Aceitas: ${m.acceptedProposals}`}</title>
                        </rect>
                        {/* Conversion rate label */}
                        {m.totalProposals > 0 && (
                            <text x={groupX + barWidth + 2} y={padding.top + 12} textAnchor="middle"
                                className="fill-emerald-400 text-[9px] font-bold">{m.conversionRate}%</text>
                        )}
                        {/* Month */}
                        <text x={groupX + barWidth + 2} y={height - 8} textAnchor="middle"
                            className="fill-neutral-500 dark:fill-neutral-400 text-[10px] font-medium">{m.monthLabel}</text>
                    </g>
                );
            })}

            {/* Legend */}
            <rect x={width - 180} y={8} width={10} height={10} rx={2} fill="#64748b" opacity={0.6} />
            <text x={width - 166} y={17} className="fill-neutral-500 dark:fill-neutral-400 text-[10px]">Propostas</text>
            <rect x={width - 100} y={8} width={10} height={10} rx={2} fill="#10b981" />
            <text x={width - 86} y={17} className="fill-neutral-500 dark:fill-neutral-400 text-[10px]">Aceitas</text>
        </svg>
    );
};

const ChurnChart: React.FC<{ months: MonthlyMetrics[] }> = ({ months }) => {
    const width = 700;
    const height = 280;
    const padding = { top: 20, right: 20, bottom: 40, left: 60 };
    const chartW = width - padding.left - padding.right;
    const chartH = height - padding.top - padding.bottom;

    const maxVal = Math.max(...months.map(m => Math.max(m.newContracts, m.churnedContracts)), 1);
    const barWidth = (chartW / 12) * 0.35;

    return (
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto">
            {months.map((m, i) => {
                const groupX = padding.left + (i * chartW / 12);
                const newH = (m.newContracts / maxVal) * chartH;
                const churnH = (m.churnedContracts / maxVal) * chartH;

                return (
                    <g key={i}>
                        {/* New contracts */}
                        <rect x={groupX + 2} y={padding.top + chartH - newH} width={barWidth} height={newH}
                            rx={3} fill="#10b981" opacity={0.8}>
                            <title>{`${m.monthLabel} - Novos: ${m.newContracts}`}</title>
                        </rect>
                        {/* Churned */}
                        <rect x={groupX + barWidth + 4} y={padding.top + chartH - churnH} width={barWidth} height={churnH}
                            rx={3} fill="#ef4444" opacity={0.7}>
                            <title>{`${m.monthLabel} - Churn: ${m.churnedContracts}`}</title>
                        </rect>
                        {/* Month */}
                        <text x={groupX + barWidth + 2} y={height - 8} textAnchor="middle"
                            className="fill-neutral-500 dark:fill-neutral-400 text-[10px] font-medium">{m.monthLabel}</text>
                    </g>
                );
            })}

            {/* Legend */}
            <rect x={width - 180} y={8} width={10} height={10} rx={2} fill="#10b981" />
            <text x={width - 166} y={17} className="fill-neutral-500 dark:fill-neutral-400 text-[10px]">Novos</text>
            <rect x={width - 100} y={8} width={10} height={10} rx={2} fill="#ef4444" />
            <text x={width - 86} y={17} className="fill-neutral-500 dark:fill-neutral-400 text-[10px]">Churn</text>
        </svg>
    );
};

// ─── KPI Card ────────────────────────────────────────────────────────────────

const KPICard: React.FC<{
    title: string;
    value: string;
    change?: number;
    icon: React.ReactNode;
    subtitle?: string;
}> = ({ title, value, change, icon, subtitle }) => (
    <div className="c4-panel p-5 relative overflow-hidden group hover:border-neutral-700 transition-all">
        <div className="flex items-start justify-between mb-3">
            <div className="p-2 bg-neutral-100 dark:bg-neutral-800 rounded-lg transition-colors">
                {icon}
            </div>
            {change !== undefined && (
                <div className={`flex items-center gap-1 text-xs font-bold px-2 py-1 rounded-lg ${change >= 0
                    ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-400/10'
                    : 'text-red-700 dark:text-red-400 bg-red-400/10'
                    }`}>
                    {change >= 0 ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
                    {Math.abs(change)}%
                </div>
            )}
        </div>
        <p className="text-xl font-black text-neutral-900 dark:text-white leading-none mb-1">{value}</p>
        <p className="text-sm font-medium text-slate-600 dark:text-slate-400">{title}</p>
        {subtitle && <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{subtitle}</p>}
    </div>
);

// ─── Chatbot Component ───────────────────────────────────────────────────────

const CommercialChatbot: React.FC<{
    context: CommercialContext | null;
    isGestor: boolean;
}> = ({ context, isGestor }) => {
    const [messages, setMessages] = useState<ChatMessage[]>([]);
    const [input, setInput] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [isOpen, setIsOpen] = useState(false);
    const [isMinimized, setIsMinimized] = useState(false);
    const messagesEndRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages]);

    const handleSend = async () => {
        if (!input.trim() || isLoading || !context) return;

        const userMsg: ChatMessage = { role: 'user', content: input.trim() };
        const updatedMessages = [...messages, userMsg];
        setMessages(updatedMessages);
        setInput('');
        setIsLoading(true);

        try {
            const response = await chatWithDirector(updatedMessages, context);
            setMessages(prev => [...prev, { role: 'assistant', content: response }]);
        } catch (error: any) {
            setMessages(prev => [...prev, {
                role: 'assistant',
                content: `❌ Erro: ${error.message || 'Não foi possível processar sua mensagem.'}`
            }]);
        } finally {
            setIsLoading(false);
        }
    };

    if (!isGestor) return null;

    // Floating button
    if (!isOpen) {
        return (
            <button
                onClick={() => setIsOpen(true)}
                className="fixed bottom-6 right-6 z-50 p-4 bg-gradient-to-br from-indigo-500 to-purple-600 text-white rounded-2xl shadow-2xl shadow-indigo-500/30 hover:shadow-indigo-500/50 transition-all hover:scale-105 group"
                title="Diretor Comercial IA"
            >
                <Bot size={24} className="group-hover:animate-pulse" />
                <span className="absolute -top-1 -right-1 w-3 h-3 bg-emerald-400 rounded-full border-2 border-slate-950 animate-pulse" />
            </button>
        );
    }

    // Minimized bar
    if (isMinimized) {
        return (
            <div className="fixed bottom-6 right-6 z-50 bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl flex items-center gap-3 px-4 py-3 cursor-pointer hover:border-slate-700 transition-all"
                onClick={() => setIsMinimized(false)}>
                <Bot size={18} className="text-indigo-400" />
                <span className="text-sm font-bold text-white">Diretor Comercial IA</span>
                <span className="text-xs text-slate-500">{messages.length} msgs</span>
                <button onClick={(e) => { e.stopPropagation(); setIsOpen(false); setIsMinimized(false); }}
                    className="text-slate-500 hover:text-red-400 ml-2"><X size={14} /></button>
            </div>
        );
    }

    return (
        <div className="fixed bottom-6 right-6 z-50 w-[420px] h-[600px] bg-neutral-950 border border-neutral-800 rounded-c4 shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-bottom-4 duration-300">
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-900/50">
                <div className="flex items-center gap-3">
                    <div className="p-2 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-xl">
                        <Bot size={18} className="text-white" />
                    </div>
                    <div>
                        <h3 className="text-sm font-bold text-white">Diretor Comercial IA</h3>
                        <p className="text-[10px] text-emerald-400 font-medium">● Online</p>
                    </div>
                </div>
                <div className="flex items-center gap-1">
                    <button onClick={() => setIsMinimized(true)}
                        className="p-1.5 text-slate-500 hover:text-slate-300 hover:bg-slate-800 rounded-lg transition-colors">
                        <Minus size={14} />
                    </button>
                    <button onClick={() => { setIsOpen(false); setIsMinimized(false); }}
                        className="p-1.5 text-slate-500 hover:text-red-400 hover:bg-slate-800 rounded-lg transition-colors">
                        <X size={14} />
                    </button>
                </div>
            </div>

            {/* Messages */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar">
                {messages.length === 0 && (
                    <div className="text-center py-8">
                        <Bot size={40} className="mx-auto text-slate-700 mb-3" />
                        <p className="text-sm text-slate-500 mb-1 font-medium">Diretor Comercial IA</p>
                        <p className="text-xs text-slate-600 mb-4">Pergunte sobre métricas, tendências, previsões ou estratégias comerciais.</p>
                        <div className="space-y-2">
                            {['Qual a tendência do MRR?', 'Analise o churn deste ano', 'Previsão para próximo trimestre'].map(q => (
                                <button key={q} onClick={() => { setInput(q); }}
                                    className="block w-full text-left text-xs text-slate-400 hover:text-indigo-400 bg-slate-900 hover:bg-slate-800 border border-slate-800 px-3 py-2 rounded-xl transition-colors">
                                    💬 {q}
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                {messages.map((msg, i) => (
                    <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                        <div className={`max-w-[85%] px-4 py-3 rounded-2xl text-sm leading-relaxed ${msg.role === 'user'
                            ? 'bg-indigo-600 text-white rounded-br-md shadow-lg shadow-indigo-600/20'
                            : 'bg-slate-900 text-slate-200 border border-slate-800 rounded-bl-md'
                            }`}>
                            <div className="whitespace-pre-wrap">{msg.content}</div>
                        </div>
                    </div>
                ))}

                {isLoading && (
                    <div className="flex justify-start">
                        <div className="bg-slate-900 border border-slate-800 px-4 py-3 rounded-2xl rounded-bl-md">
                            <div className="flex items-center gap-2 text-slate-400">
                                <Loader2 size={14} className="animate-spin" />
                                <span className="text-xs">Analisando dados...</span>
                            </div>
                        </div>
                    </div>
                )}

                <div ref={messagesEndRef} />
            </div>

            {/* Input */}
            <div className="p-4 border-t border-slate-800 bg-slate-900/30 backdrop-blur-md">
                <form onSubmit={(e) => { e.preventDefault(); handleSend(); }} className="flex items-center gap-2">
                    <input
                        type="text"
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        placeholder="Pergunte ao Diretor Comercial..."
                        className="flex-1 bg-transparent border border-slate-800 hover:border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/20 outline-none transition-all"
                        disabled={isLoading}
                    />
                    <button
                        type="submit"
                        disabled={isLoading || !input.trim()}
                        className="p-2.5 bg-indigo-600 text-white rounded-xl hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-lg shadow-indigo-600/20"
                    >
                        <Send size={16} />
                    </button>
                </form>
            </div>
        </div>
    );
};

// ─── Main Page Component ─────────────────────────────────────────────────────

const CommercialDashboard: React.FC = () => {
    const { loading: roleLoading, userRole } = useUserRole();

    const currentYear = Number(commercialMonth().slice(0, 4));
    const [params, setParams] = useSearchParams();
    const validYear = (year: number) => Number.isInteger(year) && year <= currentYear && year > currentYear - 5;
    const year = Number(params.get('year'));
    const selectedYear = validYear(year) ? year : currentYear;
    const compare = Number(params.get('compare') ?? currentYear - 1);
    const comparisonYear = validYear(compare) && compare !== selectedYear ? compare : undefined;
    const period = (year: number, comparison?: number) => new URLSearchParams({
        year: String(year), compare: comparison && comparison !== year ? String(comparison) : '',
    });
    const [sending, setSending] = useState(false);
    const [receipt, setReceipt] = useState('');
    const [result, setResult] = useState<CommercialContext | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    const context = result?.year === selectedYear && result.comparisonYear === comparisonYear ? result : null;
    const loading = !context && !error;
    const returnMonth = params.get('month');
    const returnIssue = params.get('issue');
    const matches = (item: {month:string; reason:string}) => item.month === returnMonth && item.reason === returnIssue;
    const returnTarget = React.useRef<HTMLAnchorElement>(null);
    useEffect(() => {
        if (context && returnIssue && returnMonth) returnTarget.current?.focus();
    }, [context, returnIssue, returnMonth]);
    const years = Array.from({ length: 5 }, (_, i) => currentYear - i);

    useEffect(() => {
        let active = true;
        setResult(null);
        setError(null);
        fetchCommercialContext(selectedYear, comparisonYear).then(data => {
            if (active) setResult(data);
        }).catch(reason => {
            if (active) setError(reason instanceof FinancialReadError
                ? reason.message : 'A agenda financeira está indisponível.');
        });
        return () => { active = false; };
    }, [selectedYear, comparisonYear, attempt]);

    if (roleLoading) {
        return (
            <div className="min-h-[60vh] flex items-center justify-center">
                <Loader2 className="w-8 h-8 text-brand-coral animate-spin" />
            </div>
        );
    }

    return (
        <div className="space-y-8">
            <PageHeading section="Comercial" title="Financeiro">
                {/* Year selectors */}
                <div className="flex items-center gap-3">
                    <div className="flex flex-col gap-1">
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Exercício</label>
                        <div className="relative">
                            <select
                                aria-label="Exercício" value={selectedYear}
                                onChange={(e) => {
                                    const next = Number(e.target.value);
                                    setParams(period(next, comparisonYear), { replace: true });
                                }}
                                className="appearance-none bg-white min-h-11 px-4 pr-9 text-sm font-medium cursor-pointer"
                            >
                                {years.map(y => <option key={y} value={y}>{y}</option>)}
                            </select>
                            <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
                        </div>
                    </div>

                    <div className="flex flex-col gap-1">
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Comparar com</label>
                        <div className="relative">
                            <select
                                aria-label="Comparar com" value={comparisonYear || ''}
                                onChange={(e) => setParams(period(selectedYear, Number(e.target.value)), { replace: true })}
                                className="appearance-none bg-white min-h-11 px-4 pr-9 text-sm font-medium cursor-pointer"
                            >
                                <option value="">Nenhum</option>
                                {years.filter(y => y !== selectedYear).map(y => <option key={y} value={y}>{y}</option>)}
                            </select>
                            <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
                        </div>
                    </div>
                </div>
                <button
                    onClick={async () => {
                        if (!context || sending) return;
                        setSending(true);
                        setReceipt('');
                        try {
                            const content = commercialReport(context);
                            await import('../lib/brain').then(m => m.addToBrain(content, {
                                source: 'CommercialDashboard',
                                year: selectedYear,
                                type: 'report'
                            }));
                            setReceipt(`Relatório de ${selectedYear} salvo no Cérebro.`);
                        } catch {
                            setReceipt(`Envio do relatório de ${selectedYear} não confirmado. Tente novamente.`);
                        } finally {
                            setSending(false);
                        }
                    }}
                    className="c4-secondary self-end" disabled={!context || loading || sending}
                >
                    <Bot size={16} />
                    {sending ? 'Enviando relatório…' : 'Salvar no Cérebro'}
                </button>
            </PageHeading>
            {receipt && <p role="status" className="text-sm">{receipt}</p>}

            {loading ? (
                <div className="flex items-center justify-center py-32">
                    <div className="text-center">
                        <Loader2 className="w-10 h-10 text-brand-coral animate-spin mx-auto mb-4" />
                        <p className="text-slate-600 dark:text-slate-400 text-sm">Calculando métricas comerciais...</p>
                    </div>
                </div>
            ) : context ? (
                <>
                    <div className="text-sm text-slate-600 dark:text-slate-400">
                        <p>Agenda financeira de {context.year} por competência. Os valores previstos não comprovam recebimento.</p>
                        <p>A última revisão vale desde o início da cobrança. O histórico de ajustes anteriores não está disponível.</p>
                    </div>
                    {returnIssue && returnMonth && !context.cases?.some(matches) &&
                        <p role="status">O aviso consultado não consta mais na lista deste período.</p>}
                    {context.notices.length > 0 && (
                        <div role="status" className="rounded-c4 border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/20 px-4 py-3 text-sm text-amber-800 dark:text-amber-200">
                            <span className="font-bold">Projeção parcial.</span> {context.notices.map(notice => {
                                const links = context.cases?.filter(item => notice === item.warning || notice.endsWith(' — ' + item.warning));
                                if (!links?.length) return <p key={notice}>{notice}</p>;
                                return <details key={notice} open={links.some(matches)} className="my-2">
                                    <summary className="cursor-pointer font-semibold">{notice} Ver por mês</summary>
                                    <div className="flex flex-wrap gap-2 py-2">
                                        {links.map(({ month, reason, ids }) => <Link key={month + reason}
                                            ref={matches({month,reason}) ? returnTarget : undefined}
                                            aria-current={matches({month,reason}) ? 'location' : undefined}
                                            className="c4-secondary"
                                            to={`/contracts?from=finance&${period(selectedYear, comparisonYear)}&month=${month}&issue=${reason}`}>
                                            {month.slice(5)}/{month.slice(0, 4)} · {ids.length} {ids.length === 1 ? 'contrato' : 'contratos'}
                                        </Link>)}
                                    </div>
                                </details>;
                            })}
                            <div className="mt-3 flex flex-wrap gap-3 items-center">
                                <Link className={userRole === 'comercial' ? 'c4-secondary' : 'c4-primary'}
                                    to={`/contracts?from=finance&${period(selectedYear, comparisonYear)}${context.hasPendingReviews ? '&pending=1' : ''}`}>
                                    {!context.hasPendingReviews ? 'Conferir contratos' :
                                        userRole === 'comercial' ? 'Consultar pendências de valores' : 'Revisar pendências de valores'}
                                </Link>
                                <Link className="c4-secondary" to={`/contracts?from=finance&${period(selectedYear, comparisonYear)}&dates=1`}>Conferir vigências</Link>
                                {userRole === 'comercial' && 'A revisão cabe à gestão ou administração.'}
                            </div>
                        </div>
                    )}

                    {/* KPI Cards */}
                    <div className="c4-finance-grid grid gap-3 mb-8">
                        <KPICard
                            title="MRR previsto"
                            value={formatCurrency(context.currentMRR)}
                            change={context.mrrGrowth}
                            icon={<DollarSign size={18} className="text-emerald-700 dark:text-emerald-400" />}
                            subtitle={`Competência ${context.referenceMonth}`}
                        />
                        <KPICard
                            title="Previsão acumulada"
                            value={formatCurrency(context.accumulatedRevenue)}
                            icon={<DollarSign size={18} className="text-emerald-700 dark:text-emerald-400" />}
                            subtitle={`Até ${context.referenceMonth}`}
                        />
                        <KPICard
                            title="ARR (Run Rate)"
                            value={formatCurrency(context.actualARR)}
                            icon={<TrendingUp size={18} className="text-amber-700 dark:text-amber-400" />}
                            subtitle="Escala Anual (MRR x 12)"
                        />
                        <KPICard
                            title="Previsão Total"
                            value={formatCurrency(context.predictedARR)}
                            icon={<BarChart3 size={18} className="text-blue-700 dark:text-blue-400" />}
                            subtitle="Projeção p/ fim do ano"
                        />
                        <KPICard
                            title="Conversão"
                            value={`${context.averageConversionRate}%`}
                            icon={<Percent size={18} className="text-cyan-700 dark:text-cyan-400" />}
                            subtitle="Média do exercício"
                        />
                        <KPICard
                            title="Churn"
                            value={`${context.averageChurnRate}%`}
                            icon={<TrendingDown size={18} className="text-red-700 dark:text-red-400" />}
                            subtitle="Média mensal"
                        />
                        <KPICard
                            title="Clientes Ativos"
                            value={String(context.currentActiveClients)}
                            icon={<Users size={18} className="text-emerald-700 dark:text-emerald-400" />}
                        />
                    </div>

                    {/* Charts Grid */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
                        {/* MRR Evolution */}
                        <div className="c4-panel p-6">
                            <div className="flex items-center justify-between mb-4">
                                <h3 className="text-base font-semibold text-neutral-900 dark:text-white flex items-center gap-2">
                                    <TrendingUp size={16} className="text-emerald-700 dark:text-emerald-400" />
                                    Evolução do MRR previsto
                                </h3>
                                {comparisonYear && (
                                    <span className="text-xs text-slate-600 dark:text-slate-400 font-medium">
                                        — Linha tracejada: {comparisonYear}
                                    </span>
                                )}
                            </div>
                            <MRRLineChart months={context.months} comparisonMonths={context.comparisonMonths} />
                        </div>

                        {/* Revenue Bars */}
                        <div className="c4-panel p-6">
                            <h3 className="text-base font-semibold text-neutral-900 dark:text-white flex items-center gap-2 mb-4">
                                <BarChart3 size={16} className="text-blue-700 dark:text-blue-400" />
                                Previsão mensal de recorrência e avulsos
                            </h3>
                            <RevenueBarChart months={context.months} />
                        </div>

                        {/* Conversion Funnel */}
                        <div className="c4-panel p-6">
                            <h3 className="text-base font-semibold text-neutral-900 dark:text-white flex items-center gap-2 mb-4">
                                <Percent size={16} className="text-emerald-700 dark:text-emerald-400" />
                                Funil de Conversão
                            </h3>
                            <ConversionFunnelChart months={context.months} />
                        </div>

                        {/* Churn vs New */}
                        <div className="c4-panel p-6">
                            <h3 className="text-base font-semibold text-neutral-900 dark:text-white flex items-center gap-2 mb-4">
                                <Activity size={16} className="text-red-700 dark:text-red-400" />
                                Churn vs. Novas Aquisições
                            </h3>
                            <ChurnChart months={context.months} />
                        </div>
                    </div>

                    {/* Monthly Detail Table */}
                    <div className="c4-panel p-6 overflow-hidden">
                        <h3 className="text-base font-semibold text-neutral-900 dark:text-white flex items-center gap-2 mb-4">
                            <MessageSquare size={16} className="text-slate-600 dark:text-slate-300" />
                            Detalhamento Mensal — {selectedYear}
                        </h3>
                        <p className="mb-4 text-sm text-neutral-600 dark:text-neutral-300">
                            O previsto inclui a mensalidade integral de quem teve vigência no mês. O fechamento considera
                            apenas contratos vigentes no último dia. O total previsto soma mensalidades e avulsos, sem indicar recebimento.
                        </p>
                        <div className="overflow-x-auto focus:ring-2" role="region" aria-label="Relatório financeiro por mês" tabIndex={0}>
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="text-[10px] font-bold text-slate-600 dark:text-slate-400 uppercase tracking-wider border-b border-slate-200 dark:border-slate-800">
                                        <th className="py-3 px-3">Mês</th>
                                        <th className="py-3 px-3 text-right">Origem</th>
                                        <th className="py-3 px-3 text-right">MRR previsto</th>
                                        <th className="py-3 px-3 text-right">MRR no fechamento</th>
                                        <th className="py-3 px-3 text-right">Avulsos</th>
                                        <th className="py-3 px-3 text-right">Total previsto</th>
                                        <th className="py-3 px-3 text-center">Propostas</th>
                                        <th className="py-3 px-3 text-center">Aceitas</th>
                                        <th className="py-3 px-3 text-center">Conversão</th>
                                        <th className="py-3 px-3 text-center">Novos</th>
                                        <th className="py-3 px-3 text-center">Churn</th>
                                        <th className="py-3 px-3 text-center">Ativos</th>
                                    </tr>
                                </thead>
                                <tbody className="text-xs">
                                    {context.months.map((m, i) => (
                                        <tr key={i} className={`border-b border-slate-200 dark:border-slate-800/50 hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors ${m.isForecast ? 'opacity-60' : ''}`}>
                                            <td className="py-3 px-3 font-bold text-neutral-900 dark:text-white">
                                                {m.monthLabel}
                                                {m.isForecast && (
                                                    <span className="ml-2 text-[9px] text-amber-700 dark:text-amber-400 bg-amber-400/10 px-1.5 py-0.5 rounded font-bold">PREV</span>
                                                )}
                                            </td>
                                            <td className="py-3 px-3 text-right text-slate-600 dark:text-slate-400">{m.source}</td>
                                            <td className="py-3 px-3 text-right text-amber-700 dark:text-amber-400 font-medium">
                                                {formatCurrency(m.mrr)}
                                            </td>
                                            <td className="py-3 px-3 text-right">
                                                {formatCurrency(m.closingMrr)}
                                                <span className="block text-xs">{m.closingContracts} contratos</span>
                                            </td>
                                            <td className="py-3 px-3 text-right text-blue-700 dark:text-blue-400 font-medium">
                                                {formatCurrency(m.setupRevenue)}
                                            </td>
                                            <td className="py-3 px-3 text-right text-neutral-900 dark:text-white font-bold">
                                                {formatCurrency(m.totalRevenue)}
                                            </td>
                                            <td className="py-3 px-3 text-center text-slate-600 dark:text-slate-300">{m.isForecast ? '—' : m.totalProposals}</td>
                                            <td className="py-3 px-3 text-center text-emerald-700 dark:text-emerald-400 font-medium">{m.isForecast ? '—' : m.acceptedProposals}</td>
                                            <td className="py-3 px-3 text-center">
                                                {m.isForecast ? '—' : (
                                                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${m.conversionRate >= 50 ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-400/10' :
                                                        m.conversionRate >= 25 ? 'text-amber-700 dark:text-amber-400 bg-amber-400/10' :
                                                            'text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-800'
                                                        }`}>
                                                        {m.conversionRate}%
                                                    </span>
                                                )}
                                            </td>
                                            <td className="py-3 px-3 text-center text-emerald-700 dark:text-emerald-400 font-medium">{m.isForecast ? '—' : m.newContracts}</td>
                                            <td className="py-3 px-3 text-center text-red-700 dark:text-red-400 font-medium">{m.isForecast ? '—' : m.churnedContracts}</td>
                                            <td className="py-3 px-3 text-center text-neutral-900 dark:text-white font-bold">{m.isForecast ? '—' : m.activeClients}</td>
                                        </tr>
                                    ))}
                                    {/* Totals row */}
                                    <tr className="border-t-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/30 font-bold">
                                        <td className="py-3 px-3 text-neutral-900 dark:text-white">TOTAL</td>
                                        <td />
                                        <td className="py-3 px-3 text-right text-amber-700 dark:text-amber-400">
                                            {formatCurrency(context.annualRecurring)}
                                        </td>
                                        <td className="py-3 px-3 text-right text-blue-700 dark:text-blue-400">
                                            {formatCurrency(context.annualSetup)}
                                        </td>
                                        <td className="py-3 px-3 text-right text-neutral-900 dark:text-white">
                                            {formatCurrency(context.predictedARR)}
                                        </td>
                                        <td className="py-3 px-3 text-center text-slate-600 dark:text-slate-300">
                                            {context.months.filter(m => !m.isForecast).reduce((s, m) => s + m.totalProposals, 0)}
                                        </td>
                                        <td className="py-3 px-3 text-center text-emerald-700 dark:text-emerald-400">
                                            {context.months.filter(m => !m.isForecast).reduce((s, m) => s + m.acceptedProposals, 0)}
                                        </td>
                                        <td className="py-3 px-3 text-center text-slate-600 dark:text-slate-400">—</td>
                                        <td className="py-3 px-3 text-center text-emerald-700 dark:text-emerald-400">
                                            {context.months.filter(m => !m.isForecast).reduce((s, m) => s + m.newContracts, 0)}
                                        </td>
                                        <td className="py-3 px-3 text-center text-red-700 dark:text-red-400">
                                            {context.months.filter(m => !m.isForecast).reduce((s, m) => s + m.churnedContracts, 0)}
                                        </td>
                                        <td className="py-3 px-3 text-center text-neutral-900 dark:text-white">{context.currentActiveClients}</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </div>
                </>
            ) : (
                <div className="text-center py-32">
                    <BarChart3 size={48} className="mx-auto text-slate-700 mb-4" />
                    <p role="alert" className="text-slate-600 dark:text-slate-400">{error}</p>
                    <button className="c4-primary mt-4" onClick={() => setAttempt(value => value + 1)}>
                        Tentar novamente
                    </button>
                </div>
            )}
        </div>
    );
};

export default CommercialDashboard;
