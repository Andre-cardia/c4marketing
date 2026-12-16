import PageHeading from '../components/PageHeading';
import DigitalClock from '../components/DigitalClock';
import TaskChart from '../components/TaskChart';
import './dashboard.css';
import { agenda, type Meeting, timeOf, zone } from '../lib/agenda';
import { businessDate } from '../lib/commercialConditions';
import { formatDeadline, isAssignedTo, isOverdue, taskMetrics } from '../lib/taskMetrics';
import { canAccess } from '../lib/navigation';
import React, { useEffect, useState, useMemo } from 'react';
import NoticeCard from '../components/NoticeCard';
import TaskModal from '../components/projects/TaskModal';
import NoticeModal from '../components/NoticeModal';
import { supabase } from '../lib/supabase';
import { useLocation, useNavigate } from 'react-router-dom';
import {
    Users, FileText, Calendar, ExternalLink, Plus, Bell, LayoutDashboard, ListTodo,
    Briefcase, AlertTriangle, Clock, Activity, Target, X, ArrowRight, ChevronRight, type LucideIcon,
} from 'lucide-react';
import { useUserRole } from '../lib/UserRoleContext';
import { getCompanyDisplayName } from '../lib/utils';

function Indicator({ icon: Icon, tone, title, value, detail }: {
    icon: LucideIcon; tone: string; title: string; value: number | null; detail: string;
}) {
    return (
        <div className="c4-panel c4-indicator">
            <h2><span data-tone={tone}><Icon size={21} /></span>{title}</h2>
            <p><strong>{value ?? '—'}</strong> {detail}</p>
        </div>
    );
}

interface Acceptance {
    id: number;
    company_name: string;
    company_alias?: string | null;
    company_display_name?: string;
    status: string;
}

interface Notice {
    id: string;
    message: string;
    author_name: string;
    author_email: string;
    priority: 'normal' | 'importante' | 'urgente';
    created_at: string;
}

interface Task {
    id: string;
    title: string;
    status: 'backlog' | 'in_progress' | 'approval' | 'done' | 'paused';
    priority: 'low' | 'medium' | 'high';
    due_date: string;
    project_id: number;
    description?: string;
    assignee?: string;
    attachment_url?: string;
    attachments?: { name: string; url: string }[];
    // Enriched field
    project_name?: string;
}

type MonthlyCounts = { backlog: number; in_progress: number; approval: number; done: number };
type Indicators = { active: number; deliveries: number; months: Record<string, MonthlyCounts> };

interface AccessLog {
    id: string;
    user_id: string;
    accessed_at: string;
    user_email?: string;
    user?: {
        full_name: string;
        avatar_url?: string;
        email: string;
    };
}

const Dashboard: React.FC = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const { userRole, fullName, email, avatarUrl, loading: roleLoading } = useUserRole();
    const canViewProjects = canAccess(userRole, '/projects');

    const [summary, setSummary] = useState<Indicators | null>(null);
    const [calendarLoading, setCalendarLoading] = useState(true);
    const [calendarError, setCalendarError] = useState(false);
    const [acceptances, setAcceptances] = useState<Acceptance[]>([]);
    const [noticesError, setNoticesError] = useState(false);
    const [notices, setNotices] = useState<Notice[]>([]);
    const [tasks, setTasks] = useState<Task[]>([]);
    const [upcomingBookings, setUpcomingBookings] = useState<Meeting[]>([]);
    const [accessLogs, setAccessLogs] = useState<AccessLog[]>([]);
    const [usersMap, setUsersMap] = useState<Map<string, any>>(new Map());
    const [usersEmailMap, setUsersEmailMap] = useState<Map<string, any>>(new Map());
    const [loading, setLoading] = useState(true);

    const [loadError, setLoadError] = useState(false);
    const [taskUnavailable, setTaskUnavailable] = useState(false);
    const [directoryError, setDirectoryError] = useState(false);
    const [monthlyLogs, setMonthlyLogs] = useState<AccessLog[] | null>(null);
    const [reportError, setReportError] = useState(false);
    const today = businessDate();
    const metrics = useMemo(
        () => taskMetrics(tasks, acceptances.map(project => project.id), today),
        [tasks, acceptances, today]
    );
    const criticalTasks = metrics.critical;
    const workReady = !loading && !loadError;

    // Modal States
    const [showCriticalListModal, setShowCriticalListModal] = useState(false);
    const [selectedTaskForEdit, setSelectedTaskForEdit] = useState<Task | undefined>(undefined);
    const [showTaskModal, setShowTaskModal] = useState(false);
    const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);
    // Notice Modal
    const [showNoticeModal, setShowNoticeModal] = useState(false);
    const [showAccessReportModal, setShowAccessReportModal] = useState(false);
    const [noticesCollapsed, setNoticesCollapsed] = useState(() => {
        const saved = localStorage.getItem('notices-collapsed');
        return saved === 'true';
    });

    // User Avatar Map
    const [userAvatars, setUserAvatars] = useState<{ [email: string]: string }>({});

    const fetchAccessLogs = async () => {
        const { data } = await supabase.from('access_logs').select('id, user_id, user_email, accessed_at').order('accessed_at', { ascending: false }).limit(100);
        if (data) {
            setAccessLogs(data);
        }
    };

    useEffect(() => {
        void loadWork();
        void fetchUsers();
        void fetchNotices();
        void fetchUpcomingBookings();
        if (userRole === 'gestor') void fetchAccessLogs();
    }, [userRole]);

    useEffect(() => {
        const params = new URLSearchParams(location.search);
        const id = params.get('task_id');
        if (!id || loading || loadError) return;
        const task = canViewProjects && tasks.find(item => String(item.id) === id);
        setTaskUnavailable(!task);
        if (task) handleOpenTask(task);
        params.delete('task_id');
        navigate({ pathname: location.pathname, search: params.toString() }, { replace: true });
    }, [canViewProjects, loading, loadError, tasks, location.pathname, location.search, navigate]);

    // O resumo de acessos recentes é limitado. O relatório lê o mês inteiro por páginas.
    useEffect(() => {
        if (!showAccessReportModal || userRole !== 'gestor') return;
        let cancelled = false;
        const loadMonth = async () => {
            setMonthlyLogs(null);
            setReportError(false);
            const month = today.slice(0, 7);
            const rows: AccessLog[] = [];
            const first = month + '-01T00:00:00-03:00';
            const next = new Date(first);
            next.setUTCMonth(next.getUTCMonth() + 1);
            while (!cancelled) {
                const { data, error, count } = await supabase.from('access_logs')
                    .select('id, user_id, user_email, accessed_at', { count: 'exact' })
                    .gte('accessed_at', first).lt('accessed_at', next.toISOString())
                    .order('accessed_at').order('id').range(rows.length, rows.length + 499);
                if (cancelled) return;
                if (error || !data || count === null || (!data.length && rows.length < count)) {
                    setReportError(true);
                    return;
                }
                rows.push(...data);
                if (rows.length >= count) break;
            }
            if (!cancelled) setMonthlyLogs(rows);
        };
        void loadMonth().catch(() => { if (!cancelled) setReportError(true); });
        return () => { cancelled = true; };
    }, [showAccessReportModal, userRole, today]);

    // Re-enrich access logs when usersMap changes
    const enrichedAccessLogs = useMemo(() => {
        const uniqueUsers = new Set();
        return accessLogs
            .map(log => {
                // Try finding user by ID (if app_users.id matches auth.id)
                let user = usersMap.get(log.user_id);
                // If not found, try by email (if log has email)
                if (!user && log.user_email) {
                    user = usersEmailMap.get(log.user_email);
                }
                return {
                    ...log,
                    user
                };
            })
            .filter(log => {
                const userIdentifier = log.user?.id || log.user_email || log.user_id;
                if (uniqueUsers.has(userIdentifier)) {
                    return false;
                }
                uniqueUsers.add(userIdentifier);
                return true;
            })
            .slice(0, 8); // Show top 8 unique recent users
    }, [accessLogs, usersMap, usersEmailMap]);

    const loadWork = async () => {
        setLoading(true);
        setLoadError(false);
        try {
            if (!canViewProjects) {
                const { data, error } = await supabase.rpc('dashboard_task_indicators');
                if (error || !data?.months || !Number.isInteger(data.active) || !Number.isInteger(data.deliveries)) {
                    throw new Error('Indicadores indisponíveis');
                }
                setSummary(data);
                return;
            }
            const { data, error } = await supabase.from('acceptances')
                .select('id, company_name, company_alias, status').eq('status', 'Ativo');
            if (error || !data) throw error;
            const projects: Acceptance[] = data.filter(p => p.status === 'Ativo').map(project => ({
                ...project, company_display_name: getCompanyDisplayName(project.company_name, project.company_alias),
            }));
            const names = new Map(projects.map(project => [project.id, project.company_display_name]));
            const rows: Task[] = [];
            if (projects.length) {
                for (;;) {
                    const result = await supabase.from('project_tasks')
                        .select('*', { count: 'exact' }).in('project_id', [...names.keys()])
                        .order('id').range(rows.length, rows.length + 499);
                    if (result.error || !result.data) throw result.error;
                    const batch = result.data;
                    rows.push(...batch);
                    if (result.count == null || rows.length >= result.count) break;
                    if (!batch.length) throw new Error('Lista incompleta');
                }
            }
            setAcceptances(projects);
            setTasks(rows.filter(task => names.has(task.project_id)).map(task => ({
                ...task, project_name: names.get(task.project_id),
            })));
        } catch {
            setLoadError(true);
        } finally {
            setLoading(false);
        }
    };

    const fetchUsers = async () => {
        const fields = userRole === 'gestor' ? 'id, name, full_name, email, avatar_url' : 'email, avatar_url';
        const { data, error } = await supabase.from('app_users').select(fields);
        setDirectoryError(!!error || !data);

        // Build Avatar Map & Users Map
        if (data) {
            const map: { [email: string]: string } = {};
            const uMap = new Map();
            const eMap = new Map();
            data.forEach((u: any) => {
                if (u.email && u.avatar_url) {
                    map[u.email] = u.avatar_url;
                }
                if (userRole !== 'gestor') return;
                uMap.set(u.id, { ...u, full_name: u.full_name || u.name });
                if (u.email) eMap.set(u.email, uMap.get(u.id));
            });
            setUserAvatars(map);
            setUsersMap(uMap);
            setUsersEmailMap(eMap);
        }
    };



    const fetchNotices = async () => {
        const { data, error } = await supabase.from('notices').select('*').order('created_at', { ascending: false }).limit(10);
        setNoticesError(!!error);
        if (data) setNotices(data);
    };

    const fetchUpcomingBookings = async () => {
        setCalendarLoading(true);
        setCalendarError(false);
        try {
            const { bookings: rows } = await agenda('list');
            const start = Date.now();
            const end = start + 7 * 86400000;
            setUpcomingBookings(rows.filter(row => {
                const time = Date.parse(row.start_at);
                return time >= start && time <= end;
            }).sort((a, b) => Date.parse(a.start_at) - Date.parse(b.start_at)));
        } catch {
            setCalendarError(true);
        } finally {
            setCalendarLoading(false);
        }
    };

    const handleDeleteNotice = async (id: string) => {
        if (userRole !== 'gestor') return;

        if (!confirm('Tem certeza que deseja excluir este aviso?')) return;

        const { error, count } = await supabase.from('notices').delete({ count: 'exact' }).eq('id', id);
        if (error) {
            console.error('Erro ao excluir aviso:', error);
            alert('Erro ao excluir aviso. Tente novamente.');
            return;
        }
        if (count === 0) {
            alert('Não foi possível excluir o aviso. Verifique suas permissões.');
            return;
        }
        setNotices(notices.filter(n => n.id !== id));
    };

    const handleCreateNotice = async (message: string, priority: 'normal' | 'importante' | 'urgente') => {
        if (!email || !fullName) return;

        const { data, error } = await supabase.from('notices').insert([{
            message,
            priority,
            author_name: fullName,
            author_email: email,
            created_at: new Date().toISOString()
        }]).select();

        if (data) {
            setNotices([data[0], ...notices]);
            setShowNoticeModal(false);
            setNoticesCollapsed(false); // Auto-open when a new notice is created
        }
    };

    const handleOpenTask = (task: Task) => {
        if (!canViewProjects) return;
        setTaskUnavailable(false);
        setSelectedTaskForEdit(task);
        setSelectedProjectId(task.project_id);
        setShowTaskModal(true);
    };

    const handleCloseTaskModal = () => {
        setShowTaskModal(false);
        setSelectedTaskForEdit(undefined);
        setSelectedProjectId(null);
    };

    if (roleLoading) return (
        <div className="min-h-screen bg-neutral-50 dark:bg-neutral-950 flex items-center justify-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand-coral"></div>
        </div>
    );

    const toggleNotices = () => {
        const newState = !noticesCollapsed;
        setNoticesCollapsed(newState);
        localStorage.setItem('notices-collapsed', String(newState));
    };

    return (
        <div>
            <PageHeading section="Dashboard" title="Visão geral">
                <DigitalClock />
                {userRole === 'gestor' && (
                    <button className="c4-primary" onClick={() => setShowNoticeModal(true)} title="Novo Aviso">
                        <Plus size={17} />Novo aviso
                    </button>
                )}
            </PageHeading>

            {taskUnavailable && (
                <div role="status" className="flex justify-between p-3 text-sm">
                    A tarefa solicitada não está disponível nos projetos ativos.
                    <button className="underline" onClick={() => setTaskUnavailable(false)}>Fechar</button>
                </div>
            )}
            {loadError && (
                <div role="alert" className="p-4 text-center">
                    Não foi possível atualizar os indicadores.{' '}
                    <button className="underline" onClick={loadWork}>Tentar novamente</button>
                </div>
            )}
            <div className="c4-overview">
                <div className="c4-indicators">
                    <Indicator icon={Briefcase} tone="blue" title="Projetos ativos"
                        value={workReady ? summary?.active ?? acceptances.length : null} detail="em andamento" />
                    <Indicator icon={Target} tone="green" title="Entregas"
                        value={workReady ? summary?.deliveries ?? metrics.deliveries : null} detail="nos próximos 7 dias" />
                    {canViewProjects && (
                        <Indicator icon={ListTodo} tone="orange" title="Tarefas críticas"
                            value={workReady ? criticalTasks.length : null} detail="de alta prioridade" />
                    )}
                    <Indicator icon={Calendar} tone="purple" title="Reuniões"
                        value={calendarError || calendarLoading ? null : upcomingBookings.length} detail="nos próximos 7 dias" />
                </div>

                <section className="c4-panel c4-notices">
                    <button className="c4-notice-trigger" onClick={toggleNotices} aria-expanded={!noticesCollapsed}>
                        <Bell size={17} />Avisos da equipe
                        <span>{noticesError ? '—' : notices.length}</span>
                        <ChevronRight size={17} className={noticesCollapsed ? '' : 'rotate-90'} />
                    </button>
                    {!noticesCollapsed && (
                        noticesError ? <p>Avisos indisponíveis. <button className="underline" onClick={fetchNotices}>Tentar novamente</button></p> :
                        notices.length === 0 ? <p>Nenhum aviso importante</p> : (
                            <div className="c4-notice-list">
                                {notices.map(notice => (
                                    <NoticeCard key={notice.id} id={notice.id} message={notice.message}
                                        authorName={notice.author_name} authorAvatar={userAvatars[notice.author_email]}
                                        timestamp={notice.created_at} priority={notice.priority}
                                        canDelete={userRole === 'gestor'} onDelete={handleDeleteNotice} />
                                ))}
                            </div>
                        )
                    )}
                </section>

                <div className="c4-overview-grid">
                    <div className="c4-stack">
                        <TaskChart today={today} summary={summary?.months} tasks={metrics.chart} loading={loading} error={loadError} />
                        {canViewProjects && (
                            <section className="c4-panel c4-project-list">
                                <div className="c4-block-head c4-table-title">
                                    <h2><Briefcase size={19} />Tarefas por projeto</h2>
                                    <button onClick={() => navigate('/projects')}>Ver todos os projetos <ArrowRight size={15} /></button>
                                </div>
                                {!workReady || !metrics.byProject.size ? (
                                    <p className="c4-empty">{loading ? 'Carregando projetos...' : loadError ?
                                        'Indicadores indisponíveis.' : 'Nenhum projeto com tarefas ativas.'}</p>
                                ) : (
                                    <div className="overflow-x-auto">
                                        <table className="c4-projects">
                                            <thead>
                                                <tr><th>Cliente</th><th>Tarefas ativas</th><th>Prazo</th><th>Ação</th></tr>
                                            </thead>
                                            <tbody>
                                                {acceptances.map(project => {
                                                    const stats = metrics.byProject.get(project.id);
                                                    if (!stats) return null;
                                                    const alertText = stats.late ? `${stats.late} Atrasada${stats.late > 1 ? 's' : ''}`
                                                        : stats.near ? 'Prazo próximo' : stats.undated ? 'Prazo pendente' : 'Em dia';
                                                    return (
                                                        <tr key={project.id}>
                                                            <td>{project.company_display_name}</td>
                                                            <td>{stats.active}</td>
                                                            <td><span className="c4-status" data-tone={stats.late ? 'red' : stats.near || stats.undated ? 'orange' : 'green'}>
                                                                {alertText}
                                                            </span></td>
                                                            <td>
                                                                <button onClick={() => navigate(`/projects?kanban=${project.id}`)} title="Ver Kanban">
                                                                    <LayoutDashboard size={16} />
                                                                </button>
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </div>
                                )}
                            </section>
                        )}
                    </div>

                    <div className="c4-stack">
                        {canViewProjects && (
                            <section className="c4-panel c4-block">
                                <div className="c4-block-head">
                                    <h2><ListTodo size={19} />Prioridades</h2>
                                    <button disabled={!workReady} onClick={() => setShowCriticalListModal(true)}>Ver todas <ArrowRight size={15} /></button>
                                </div>
                                {!workReady || !criticalTasks.length ? (
                                    <p className="c4-empty">{loading ? 'Carregando tarefas...' : loadError ?
                                        'Prioridades indisponíveis.' : 'Nenhuma tarefa crítica pendente.'}</p>
                                ) : criticalTasks.slice(0, 5).map(task => (
                                    <button key={task.id} className="c4-item" onClick={() => handleOpenTask(task)}>
                                        <span><strong>{task.title}</strong><small>{task.project_name}</small></span>
                                        <time title={isOverdue(task, today) ? 'Prazo vencido' : undefined} className={isOverdue(task, today) ? 'c4-late' : ''}>
                                            <Clock size={13} />{formatDeadline(task.due_date)}
                                        </time>
                                    </button>
                                ))}
                            </section>
                        )}

                        <section className="c4-panel c4-block">
                            <div className="c4-block-head">
                                <h2><Calendar size={19} />Agenda</h2>
                                <button onClick={() => navigate('/meetings')}>Ver agenda completa <ArrowRight size={15} /></button>
                            </div>
                            {calendarError ? (
                                <p className="c4-empty">Agenda indisponível. <button className="underline" onClick={fetchUpcomingBookings}>Tentar novamente</button></p>
                            ) : calendarLoading || !upcomingBookings.length ? (
                                <p className="c4-empty">{calendarLoading ? 'Carregando agenda...' : 'Nenhuma reunião prevista para esta semana.'}</p>
                            ) : upcomingBookings.slice(0, 5).map(booking => (
                                <button key={booking.id} className="c4-item" title="Ver na Agenda" onClick={() => navigate('/meetings')}>
                                    <span className="c4-day">
                                        {new Date(booking.start_at).toLocaleDateString('pt-BR', { timeZone: zone, weekday: 'short' }).slice(0, 3)}
                                        <b>{new Date(booking.start_at).toLocaleDateString('pt-BR', { timeZone: zone, day: '2-digit' })}</b>
                                    </span>
                                    <span>
                                        <strong>{booking.subject}</strong>
                                        <small>{timeOf(booking.start_at)} – {timeOf(booking.end_at)}</small>
                                    </span>
                                    <ChevronRight size={16} />
                                </button>
                            ))}
                        </section>

                        {userRole === 'gestor' && (
                            <section className="c4-panel c4-block c4-access-list">
                                <div className="c4-block-head">
                                    <h2><Activity size={19} />Acessos recentes</h2>
                                    <button onClick={() => setShowAccessReportModal(true)}><FileText size={15} /> Relatório</button>
                                </div>
                                {enrichedAccessLogs.length === 0 && <p className="c4-empty">Nenhum acesso registrado.</p>}
                                {enrichedAccessLogs.map(log => {
                                    const date = new Date(log.accessed_at);
                                    const mins = Math.floor((Date.now() - date.getTime()) / 60000);
                                    return (
                                        <div key={log.id} className="c4-item">
                                            {log.user?.avatar_url ? (
                                                <img src={log.user.avatar_url} alt="" className="w-8 h-8 rounded-full object-cover" />
                                            ) : <Users size={17} />}
                                            <strong>{log.user?.full_name || log.user_email || 'Usuário'}</strong>
                                            <time dateTime={log.accessed_at}>
                                                {mins < 60 ? `${mins} min atrás` : mins < 1440 ? `${Math.floor(mins / 60)} h atrás`
                                                    : date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: zone })}
                                            </time>
                                        </div>
                                    );
                                })}
                            </section>
                        )}
                    </div>
                </div>

                {/* Critical Tasks List Modal */}
                {canViewProjects && showCriticalListModal && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
                        <div className="bg-neutral-50 dark:bg-neutral-950 w-full max-w-2xl max-h-[80vh] rounded-c4 overflow-hidden flex flex-col shadow-2xl animate-in fade-in zoom-in duration-200 border border-neutral-800">
                            <div className="bg-white dark:bg-neutral-900 px-8 py-5 border-b border-slate-200 dark:border-neutral-800 flex justify-between items-center">
                                <h2 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-3">
                                    <AlertTriangle className="text-red-500" />
                                    Tarefas Críticas
                                </h2>
                                <button
                                    onClick={() => setShowCriticalListModal(false)}
                                    className="p-2 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-full text-slate-400 transition-colors"
                                >
                                    <X size={24} />
                                </button>
                            </div>
                            <div className="p-6 overflow-y-auto">
                                {!workReady ? (
                                    <p>{loading ? 'Atualizando tarefas...' : 'Prioridades indisponíveis.'}</p>
                                ) : criticalTasks.length === 0 ? (
                                    <p className="text-center text-slate-400">Nenhuma tarefa crítica encontrada.</p>
                                ) : (
                                    <div className="space-y-4">
                                        {criticalTasks.map(task => (
                                            <div key={task.id} className="bg-white dark:bg-neutral-900 p-4 rounded-c4 shadow-sm border border-slate-200 dark:border-neutral-800 flex justify-between items-center group">
                                                <div>
                                                    <h4 className="font-bold text-slate-800 dark:text-slate-200 text-lg">{task.title}</h4>
                                                    <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4 text-sm text-slate-500 mt-1">
                                                        <span className="font-bold text-brand-coral">{task.project_name}</span>
                                                        <span className="hidden sm:inline">•</span>
                                                        <div className="flex items-center gap-1">
                                                            <Clock size={14} />
                                                            Prazo: {formatDeadline(task.due_date)}
                                                        </div>
                                                        <span className="hidden sm:inline">•</span>
                                                        <div className="flex items-center gap-1">
                                                            <Users size={14} />
                                                            {task.assignee || 'Sem responsável'}
                                                        </div>
                                                    </div>
                                                </div>
                                                <button
                                                    onClick={() => handleOpenTask(task)}
                                                    className="px-4 py-2 bg-neutral-100 dark:bg-neutral-800 hover:bg-brand-coral hover:text-white text-slate-600 dark:text-neutral-300 rounded-c4 font-bold text-sm transition-all flex items-center gap-2 whitespace-nowrap"
                                                >
                                                    Visualizar <ExternalLink size={16} />
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                )}

                {/* Edit Task Modal */}
                {canViewProjects && selectedProjectId && (
                    <TaskModal
                        isOpen={showTaskModal}
                        onClose={handleCloseTaskModal}
                        projectId={selectedProjectId}
                        task={selectedTaskForEdit}
                        projectName={selectedTaskForEdit?.project_name}
                        onSave={loadWork}
                    />
                )}

                {/* Create Notice Modal */}
                <NoticeModal
                    isOpen={showNoticeModal}
                    onClose={() => setShowNoticeModal(false)}
                    onSave={handleCreateNotice}
                    authorName={fullName}
                    authorAvatar={avatarUrl}
                />

                {/* Monthly Access Report Modal */}
                {userRole === 'gestor' && showAccessReportModal && (
                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
                        <div className="bg-neutral-50 dark:bg-neutral-950 w-full max-w-4xl max-h-[90vh] rounded-c4 overflow-hidden flex flex-col shadow-2xl animate-in fade-in zoom-in duration-200 border border-neutral-800">
                            <div className="bg-white dark:bg-neutral-900 px-8 py-5 border-b border-slate-200 dark:border-neutral-800 flex justify-between items-center">
                                <div>
                                    <h2 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-3">
                                        <FileText className="text-brand-coral" />
                                        Relatório de acessos e tarefas
                                    </h2>
                                    <p className="text-sm text-slate-500 mt-1">Acessos deste mês e tarefas dos projetos ativos</p>
                                </div>
                                <button
                                    onClick={() => setShowAccessReportModal(false)}
                                    className="p-2 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-full text-slate-400 transition-colors"
                                >
                                    <X size={24} />
                                </button>
                            </div>
                            <div className="p-8 overflow-y-auto">
                                <table className="w-full text-left border-collapse">
                                    <thead>
                                        <tr className="border-b border-slate-200 dark:border-slate-700 text-xs uppercase text-slate-500 tracking-wider">
                                            <th className="pb-4 pl-2 font-bold">Colaborador</th>
                                            <th className="pb-4 text-center font-bold">Acessos (Mês)</th>
                                            <th className="pb-4 text-center font-bold">Tarefas Atribuídas</th>
                                            <th className="pb-4 text-center font-bold text-emerald-500">Concluídas</th>
                                            <th className="pb-4 text-center font-bold text-red-500">Atrasadas</th>
                                        </tr>
                                    </thead>
                                    <tbody className="text-sm font-medium">
                                        {(() => {
                                            // Calculate Stats
                                            if (directoryError || !workReady || reportError || !monthlyLogs) return (
                                                <tr><td colSpan={5} className="py-6 text-center">
                                                    {reportError || directoryError || loadError ? 'Não foi possível carregar o relatório completo.' : 'Carregando acessos...'}
                                                </td></tr>
                                            );
                                            const stats = (Array.from(usersMap.values()) as any[]).map(user => {
                                                const userLogs = monthlyLogs.filter(l => {
                                                    const matchesId = l.user_id === user.id;
                                                    const matchesEmail = l.user_email && user.email && l.user_email === user.email;
                                                    return matchesId || matchesEmail;
                                                }).length;
                                                const userTasks = tasks.filter(t => isAssignedTo(t.assignee, user.name || user.full_name));
                                                const totalTasks = userTasks.length;
                                                const completed = userTasks.filter(t => t.status === 'done').length;
                                                const overdue = userTasks.filter(t => isOverdue(t, today)).length;
                                                return { user, userLogs, totalTasks, completed, overdue };
                                            }).sort((a, b) => b.userLogs - a.userLogs); // Sort by visibility

                                            return stats.map(({ user, userLogs, totalTasks, completed, overdue }) => (
                                                <tr key={user.id} className="border-b border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                                                    <td className="py-4 pl-2">
                                                        <div className="flex items-center gap-3">
                                                            {user.avatar_url ? (
                                                                <img src={user.avatar_url} alt={user.full_name} className="w-10 h-10 rounded-full object-cover" />
                                                            ) : (
                                                                <div className="w-10 h-10 rounded-full bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center text-slate-500 font-bold">
                                                                    {user.full_name?.charAt(0) || '?'}
                                                                </div>
                                                            )}
                                                            <div>
                                                                <div className="font-bold text-slate-800 dark:text-white">{user.full_name}</div>
                                                                <div className="text-xs text-slate-400">{user.email}</div>
                                                            </div>
                                                        </div>
                                                    </td>
                                                    <td className="py-4 text-center text-slate-600 dark:text-neutral-300">
                                                        <span className="px-3 py-1 bg-neutral-100 dark:bg-neutral-800 rounded-full font-bold">
                                                            {userLogs}
                                                        </span>
                                                    </td>
                                                    <td className="py-4 text-center text-slate-600 dark:text-neutral-300">{totalTasks}</td>
                                                    <td className="py-4 text-center font-bold text-emerald-500">{completed}</td>
                                                    <td className="py-4 text-center font-bold text-red-500">{overdue}</td>
                                                </tr>
                                            ));
                                        })()}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

export default Dashboard;
