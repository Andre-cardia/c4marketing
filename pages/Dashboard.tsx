import { dashboardDirectory, monthlyAccess, recentAccess, type AccessLog } from '../modules/identidade/public';
import { activeProjectNames, manualProjects } from '../modules/operacao/public';
import { taskIndicators, type Indicators, assigneeLabel, profileNotices, projectTasks, postNotice, removeNotice, type Task, type Notice } from '../modules/trabalho/public';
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
import { ProjectDialog } from '../components/projects/ProjectDialog';
import TaskModal from '../components/projects/TaskModal';
import NoticeModal from '../components/NoticeModal';
import { useLocation, useNavigate } from 'react-router-dom';
import {
    Users, FileText, Calendar, ExternalLink, Plus, Bell, LayoutDashboard, ListTodo,
    Briefcase, AlertTriangle, Clock, Activity, Target, X, ArrowRight, ChevronRight, type LucideIcon,
} from 'lucide-react';
import { useUserRole } from '../lib/UserRoleContext';
import { getCompanyDisplayName } from '../lib/utils';

function Indicator({ icon: Icon, tone, title, value, detail, action }: {
    icon: LucideIcon; tone: string; title: string; value: number | null; detail: string; action?: () => void;
}) {
    return (
        <div className="c4-panel c4-indicator">
            <h2><span data-tone={tone}><Icon size={21} /></span>{title}</h2>
            {action && <button className="text-xs font-semibold underline" onClick={action}>Ver tarefas a vencer</button>}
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

const Dashboard: React.FC = () => {
    const navigate = useNavigate();
    const location = useLocation();
    const { userRole, profileId, fullName, email, avatarUrl, loading: roleLoading } = useUserRole();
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
    const [usersByAuthId, setUsersByAuthId] = useState<Map<string, any>>(new Map());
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
    const [taskList, setTaskList] = useState<'upcoming' | 'critical' | null>(null);
    const listedTasks = taskList === 'upcoming' ? metrics.upcoming : criticalTasks;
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

    const [accessError, setAccessError] = useState(false);
    const [manualCount, setManualCount] = useState<number | null>(null);

    useEffect(() => {
        let current = true;
        setManualCount(null);
        setAccessError(false);
        setAccessLogs([]);
        if (userRole === 'gestor') {
            recentAccess().then(rows => { if (current) setAccessLogs(rows); })
                .catch(() => { if (current) setAccessError(true); });
        }
        if (canViewProjects) {
            manualProjects().then(rows => { if (current) setManualCount(rows.filter(p => !p.archived).length); })
                .catch(() => { if (current) setManualCount(null); });
        }
        return () => { current = false; };
    }, [userRole, profileId, canViewProjects]);

    useEffect(() => {
        void loadWork();
        void fetchUsers();
        void fetchNotices();
        void fetchUpcomingBookings();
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
            const rows = await monthlyAccess(today.slice(0, 7), () => cancelled);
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
                // access_logs registra Auth. A chave do perfil pertence a outro domínio.
                const user = usersByAuthId.get(log.user_id);
                return {
                    ...log,
                    user
                };
            })
            .filter(log => {
                const userIdentifier = log.user_id;
                if (uniqueUsers.has(userIdentifier)) {
                    return false;
                }
                uniqueUsers.add(userIdentifier);
                return true;
            })
            .slice(0, 8); // Show top 8 unique recent users
    }, [accessLogs, usersByAuthId]);

    const loadWork = async () => {
        setLoading(true);
        setLoadError(false);
        try {
            if (!canViewProjects) {
                setSummary(await taskIndicators());
                return;
            }
            const data = await activeProjectNames();
            const projects: Acceptance[] = data.filter(p => p.status === 'Ativo').map(project => ({
                ...project, company_display_name: getCompanyDisplayName(project.company_name, project.company_alias),
            }));
            const names = new Map(projects.map(project => [project.id, project.company_display_name]));
            const rows = await projectTasks([...names.keys()]);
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
        const { data, error } = await dashboardDirectory(userRole);
        setDirectoryError(!!error || !data);

        // Build Avatar Map & Users Map
        if (data) {
            const map: { [email: string]: string } = {};
            const uMap = new Map();
            const byAuth = new Map();
            data.forEach((u: any) => {
                if (u.email && u.avatar_url) {
                    map[u.email] = u.avatar_url;
                }
                if (userRole !== 'gestor') return;
                uMap.set(u.id, { ...u, full_name: u.full_name || u.name });
                if (u.auth_id) byAuth.set(u.auth_id, uMap.get(u.id));
            });
            setUserAvatars(map);
            setUsersMap(uMap);
            setUsersByAuthId(byAuth);
        }
    };



    const fetchNotices = async () => {
        try {
            if (!profileId) throw new Error();
            setNotices(await profileNotices(profileId));
            setNoticesError(false);
        } catch {
            setNoticesError(true);
        }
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

        try {
            await removeNotice(id);
            setNotices(current => current.filter(n => n.id !== id));
        } catch {
            alert('Não foi possível confirmar a exclusão do aviso.');
        }
    };

    const handleCreateNotice = async (message: string, priority: Notice['priority']) => {
        const notice = await postNotice(message, priority, email, fullName);
        setNotices(current => [notice, ...current]);
        setNoticesCollapsed(false);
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
            <PageHeading section="Rotina" title="Hoje">
                {userRole === 'comercial'
                    ? <button className="c4-primary" onClick={() => navigate('/crm')}>Retomar oportunidades</button>
                    : canViewProjects && <button className="c4-primary" onClick={() => navigate('/projects')}>Abrir projetos</button>}
                {canAccess(userRole, '/contracts') && userRole !== 'comercial' &&
                    <button className="c4-secondary" onClick={() => navigate('/contracts?pending=1')}>Revisar contratos</button>}
                <DigitalClock />
                {userRole === 'gestor' && (
                    <button className="c4-secondary" onClick={() => setShowNoticeModal(true)} title="Novo Aviso">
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
                        value={workReady ? (canViewProjects ? (manualCount === null ? null : acceptances.length + manualCount) : summary?.active ?? null) : null}
                        detail={canViewProjects ? (manualCount === null ? 'Total indisponível' : 'em andamento, incluindo manuais') : 'em andamento com contrato'} />
                    <Indicator icon={Target} tone="green" title="Tarefas a vencer"
                        action={canViewProjects && workReady ? () => setTaskList('upcoming') : undefined}
                        value={workReady ? (canViewProjects ? metrics.deliveries : summary?.deliveries ?? null) : null} detail="nos próximos 7 dias" />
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
                                        canDelete={userRole === 'gestor' && notice.visibility === 'team'} onDelete={handleDeleteNotice} />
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
                                                            <td><span>{project.company_display_name}</span> · Contrato #{project.id}</td>
                                                            <td>{stats.active}</td>
                                                            <td><span className="c4-status" data-tone={stats.late ? 'red' : stats.near || stats.undated ? 'orange' : 'green'}>
                                                                {alertText}
                                                            </span></td>
                                                            <td>
                                                                <button onClick={() => navigate(`/projects?kanban=${project.id}&from=today`)} aria-label={`Ver tarefas de ${project.company_display_name} · Contrato #${project.id}`} title="Ver Kanban">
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
                                    <button disabled={!workReady} onClick={() => setTaskList('critical')}>Ver todas <ArrowRight size={15} /></button>
                                </div>
                                {!workReady || !criticalTasks.length ? (
                                    <p className="c4-empty">{loading ? 'Carregando tarefas...' : loadError ?
                                        'Prioridades indisponíveis.' : 'Nenhuma tarefa crítica pendente.'}</p>
                                ) : criticalTasks.slice(0, 5).map(task => (
                                    <button key={task.id} className="c4-item" onClick={() => handleOpenTask(task)}>
                                        <span><strong>{task.title}</strong><small>{task.project_name} · Contrato #{task.project_id}</small></span>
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
                                <button key={booking.id} className="c4-item" title="Ver na Agenda" onClick={() => navigate(`/meetings?meeting=${encodeURIComponent(booking.id)}&from=today`)}>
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
                                {accessError && <p role="alert">Acessos recentes indisponíveis.</p>}
                                {!accessError && enrichedAccessLogs.length === 0 && <p className="c4-empty">Nenhum acesso registrado.</p>}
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
                {canViewProjects && taskList && (
                    <ProjectDialog label={taskList === 'upcoming' ? 'Tarefas a vencer' : 'Tarefas críticas'}
                        close={() => setTaskList(null)} className="w-[94vw] max-w-2xl bg-transparent">
                        <div className="bg-neutral-50 dark:bg-neutral-950 w-full max-w-2xl max-h-[80vh] rounded-c4 overflow-hidden flex flex-col shadow-2xl animate-in fade-in zoom-in duration-200 border border-neutral-800">
                            <div className="bg-white dark:bg-neutral-900 px-8 py-5 border-b border-slate-200 dark:border-neutral-800 flex justify-between items-center">
                                <h2 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-3">
                                    <AlertTriangle className="text-red-500" />
                                    {taskList === 'upcoming' ? 'Tarefas a vencer em 7 dias' : 'Tarefas Críticas'}
                                </h2>
                                <button
                                    aria-label="Fechar lista de tarefas" onClick={() => setTaskList(null)}
                                    className="p-2 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-full text-slate-400 transition-colors"
                                >
                                    <X size={24} />
                                </button>
                            </div>
                            <div className="p-6 overflow-y-auto">
                                {!workReady ? (
                                    <p>{loading ? 'Atualizando tarefas...' : 'Prioridades indisponíveis.'}</p>
                                ) : listedTasks.length === 0 ? (
                                    <p className="text-center text-slate-400">Nenhuma tarefa neste recorte.</p>
                                ) : (
                                    <div className="space-y-4">
                                        {listedTasks.map(task => (
                                            <div key={task.id} className="bg-white dark:bg-neutral-900 p-4 rounded-c4 shadow-sm border border-slate-200 dark:border-neutral-800 flex justify-between items-center group">
                                                <div>
                                                    <h4 className="font-bold text-slate-800 dark:text-slate-200 text-lg">{task.title}</h4>
                                                    <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4 text-sm text-slate-500 mt-1">
                                                        <span className="font-bold text-brand-coral">{task.project_name} · Contrato #{task.project_id}</span>
                                                        <span className="hidden sm:inline">•</span>
                                                        <div className="flex items-center gap-1">
                                                            <Clock size={14} />
                                                            Prazo: {formatDeadline(task.due_date)}
                                                        </div>
                                                        <span className="hidden sm:inline">•</span>
                                                        <div className="flex items-center gap-1">
                                                            <Users size={14} />
                                                            {assigneeLabel(task)}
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
                    </ProjectDialog>
                )}

                {/* Edit Task Modal */}
                {canViewProjects && selectedProjectId && (
                    <TaskModal
                        isOpen={showTaskModal}
                        onClose={handleCloseTaskModal}
                        projectId={selectedProjectId}
                        task={selectedTaskForEdit}
                        projectName={`${selectedTaskForEdit?.project_name || 'Projeto'} · Contrato #${selectedProjectId}`}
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
                                                const userLogs = monthlyLogs.filter(l =>
                                                    l.user_id && l.user_id === user.auth_id).length;
                                                const userTasks = tasks.filter(t => isAssignedTo(t.assignee_profile_id, user.id));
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
