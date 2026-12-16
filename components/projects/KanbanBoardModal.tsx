import { ProjectDialog } from './ProjectDialog';
import { activeStatuses, formatDeadline, isOverdue } from '../../lib/taskMetrics';
import React, { useEffect, useState } from 'react';
import { X, Plus, Calendar, User, AlertCircle, CheckCircle, PauseCircle, Clock, PlayCircle, Briefcase } from 'lucide-react';
import { assigneeLabel, projectTasks, writeTask, type Task } from '../../modules/trabalho/public';
import TaskModal from './TaskModal';
import BookingModal from './BookingModal';

interface Project {
    id: number;
    company_name: string;
    company_display_name?: string;
    responsible_name?: string;
    email?: string;
}

interface KanbanBoardModalProps {
    isOpen: boolean;
    onClose: () => void;
    project: Project | null;
}

const COLUMNS = [
    {
        id: 'backlog',
        title: 'Backlog',
        icon: AlertCircle,
        iconColor: 'text-neutral-400',
        borderColor: '#6b7280',
        badgeBg: 'bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400',
    },
    {
        id: 'in_progress',
        title: 'Em Execução',
        icon: PlayCircle,
        iconColor: 'text-blue-500',
        borderColor: '#3b82f6',
        badgeBg: 'bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400',
    },
    {
        id: 'approval',
        title: 'Aprovação',
        icon: Clock,
        iconColor: 'text-violet-500',
        borderColor: '#8b5cf6',
        badgeBg: 'bg-violet-50 dark:bg-violet-900/20 text-violet-600 dark:text-violet-400',
    },
    {
        id: 'done',
        title: 'Finalizado',
        icon: CheckCircle,
        iconColor: 'text-emerald-500',
        borderColor: '#10b981',
        badgeBg: 'bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400',
    },
    {
        id: 'paused',
        title: 'Pausado',
        icon: PauseCircle,
        iconColor: 'text-amber-500',
        borderColor: '#f59e0b',
        badgeBg: 'bg-amber-50 dark:bg-amber-900/20 text-amber-600 dark:text-amber-400',
    },
];

const PRIORITY_DOT: Record<string, string> = {
    high: 'bg-red-500',
    medium: 'bg-amber-400',
    low: 'bg-emerald-400',
};

const KanbanBoardModal: React.FC<KanbanBoardModalProps> = props => props.isOpen && props.project
    ? <ProjectBoard key={props.project.id} {...props} /> : null;

const ProjectBoard: React.FC<KanbanBoardModalProps> = ({ isOpen, onClose, project }) => {
    const [compact, setCompact] = useState(() => window.matchMedia('(max-width: 767px)').matches);
    const [stage, setStage] = useState('');
    useEffect(() => {
        const media = window.matchMedia('(max-width: 767px)');
        const resize = () => setCompact(media.matches);
        media.addEventListener('change', resize);
        return () => media.removeEventListener('change', resize);
    }, []);
    const [moving, setMoving] = useState(false);
    const [tasks, setTasks] = useState<Task[]>([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(false);
    const [showTaskModal, setShowTaskModal] = useState(false);
    const [editingTask, setEditingTask] = useState<Task | undefined>(undefined);
    const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null);
    const [dragOverColumn, setDragOverColumn] = useState<string | null>(null);
    const [showBookingModal, setShowBookingModal] = useState(false);

    useEffect(() => {
        if (isOpen && project) {
            fetchTasks();
        }
    }, [isOpen, project]);

    const fetchTasks = async () => {
        if (!project) return;
        setLoading(true);
        setLoadError(false);
        try {
            setTasks(await projectTasks([project.id]));
        } catch {
            setLoadError(true);
        } finally {
            setLoading(false);
        }
    };

    const handleCreateTask = () => {
        setEditingTask(undefined);
        setShowTaskModal(true);
    };

    const handleEditTask = (task: Task) => {
        setEditingTask(task);
        setShowTaskModal(true);
    };

    // Drag and Drop
    const handleDragStart = (e: React.DragEvent, taskId: string) => {
        setDraggedTaskId(taskId);
        e.dataTransfer.effectAllowed = 'move';
    };

    const handleDragOver = (e: React.DragEvent, colId: string) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        setDragOverColumn(colId);
    };

    const handleDragLeave = () => {
        setDragOverColumn(null);
    };

    const handleDrop = async (e: React.DragEvent, targetStatus: string) => {
        e.preventDefault();
        setDragOverColumn(null);

        if (!draggedTaskId) return;

        const taskToMove = tasks.find(t => t.id === draggedTaskId);
        setDraggedTaskId(null);
        if (taskToMove) await moveTask(taskToMove, targetStatus);
    };

    const moveTask = async (taskToMove: Task, targetStatus: string) => {
        if (!project || moving || taskToMove.status === targetStatus) return;
        setMoving(true);
        try {
            const saved = await writeTask(project.id, taskToMove, { status: targetStatus as Task['status'] });
            setTasks(current => current.map(t => t.id === saved.id ? saved : t));
        } catch {
            alert('Mudança de coluna não confirmada. O quadro será atualizado.');
            await fetchTasks();
        } finally {
            setMoving(false);
        }
    };

    if (!isOpen || !project) return null;
    const displayCompanyName = project.company_display_name || project.company_name;

    const label = displayCompanyName + ' · Contrato #' + project.id;
    const active = tasks.filter(task => activeStatuses.includes(task.status)).length;
    const byDeadline = (a: Task, b: Task) =>
        Number(isOverdue(b)) - Number(isOverdue(a)) ||
        Number(activeStatuses.includes(b.status)) - Number(activeStatuses.includes(a.status)) ||
        (a.due_date || '9999').localeCompare(b.due_date || '9999');
    const visible = compact ? tasks.filter(task => !stage || task.status === stage).sort(byDeadline) : [];

    const taskCard = (task: Task) => (
        <article key={task.id} draggable={!compact && !moving}
            onDragStart={e => handleDragStart(e, task.id)} onDragEnd={() => setDraggedTaskId(null)}
            className="bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 hover:border-brand-coral p-3 rounded-xl space-y-2">
            <button type="button" disabled={moving} onClick={() => handleEditTask(task)}
                className="block w-full text-left space-y-1.5 text-xs cursor-pointer md:cursor-grab [overflow-wrap:anywhere]">
                <span className="block font-bold text-sm text-neutral-800 dark:text-white">
                    <span aria-hidden="true" title={'Prioridade · ' + task.priority}
                        className={`inline-block mr-2 w-2 h-2 rounded-full ${PRIORITY_DOT[task.priority] || 'bg-neutral-300'}`} />
                    {task.title}
                </span>
                {task.description && <span className="line-clamp-2 text-[var(--muted)]">{task.description}</span>}
                <span className="flex items-center gap-1.5 text-[var(--muted)]">
                    <Briefcase size={12} /><span className="truncate">{label}</span>
                </span>
                <span className="flex items-center gap-1.5 text-[var(--muted)]">
                    <User size={12} /><span className="truncate" title={assigneeLabel(task)}>{assigneeLabel(task)}</span>
                </span>
                <span className={`flex items-center gap-1.5 ${isOverdue(task) ? 'text-[var(--accent)] font-bold' : ''}`}>
                    <Calendar size={12} />{isOverdue(task) && 'Em atraso · '}<span>{formatDeadline(task.due_date)}</span>
                </span>
            </button>
            <select value={task.status} disabled={moving} aria-label={'Mover tarefa · ' + task.title}
                className="w-full rounded-lg border p-2 text-xs bg-white dark:bg-neutral-900 dark:border-neutral-600"
                onChange={event => {
                    const target = COLUMNS.find(c => c.id === event.target.value);
                    if (target && window.confirm(`Mover “${task.title}” de ${label} para ${target.title}?`)) {
                        void moveTask(task, target.id);
                    }
                }}>
                {COLUMNS.map(col => <option key={col.id} value={col.id}>{col.title}</option>)}
            </select>
        </article>
    );

    return (
        <ProjectDialog label={'Quadro de Tarefas · ' + label} close={onClose}
            className="w-[96vw] h-[92dvh] max-w-[96vw] max-h-[92dvh] bg-neutral-50 dark:bg-neutral-950">
            <div className="bg-neutral-50 dark:bg-neutral-950 w-full h-full rounded-c4 overflow-hidden flex flex-col shadow-2xl border border-neutral-200 dark:border-neutral-800">

                {/* Header */}
                <div className="bg-white dark:bg-neutral-900 px-3 sm:px-6 py-3 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap gap-2 items-center justify-between flex-shrink-0">
                    <div className="min-w-0">
                        <h2 className="text-lg font-extrabold text-neutral-900 dark:text-white leading-tight truncate">{displayCompanyName}</h2>
                        <p className="text-xs text-[var(--muted)] font-medium">
                            <span>Quadro de Tarefas</span> · Contrato #{project.id}
                        </p>
                    </div>

                    <div className="flex items-center gap-2">
                        <button
                            disabled={moving || loading || loadError} onClick={handleCreateTask}
                            className="flex items-center gap-1.5 text-xs font-bold text-brand-coral hover:text-white bg-brand-coral/10 hover:bg-brand-coral border border-brand-coral/20 hover:border-brand-coral px-3 py-1.5 rounded-c4 transition-all duration-150"
                        >
                            <Plus size={14} />
                            Nova Tarefa
                        </button>
                        <button
                            aria-label="Agendar" onClick={() => setShowBookingModal(true)}
                            className="flex items-center gap-1.5 text-xs font-bold text-neutral-500 dark:text-neutral-400 hover:text-white bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-500 dark:hover:bg-neutral-600 border border-neutral-200 dark:border-neutral-700 px-3 py-1.5 rounded-c4 transition-all duration-150"
                        >
                            <Calendar size={14} />
                            <span className="hidden sm:inline">Agendar</span>
                        </button>
                        <button
                            aria-label="Fechar Kanban"
                            onClick={onClose}
                            className="p-2 rounded-c4 text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-all"
                        >
                            <X size={20} />
                        </button>
                    </div>
                </div>

                {/* Board */}
                {!loading && !loadError && <div className="flex flex-wrap items-center justify-between gap-2 px-3 pt-3 sm:px-6 text-sm">
                    <strong role="status">{active} {active === 1 ? 'tarefa aberta' : 'tarefas abertas'}</strong>
                    {compact && <select aria-label="Etapa das tarefas" value={stage} onChange={event => setStage(event.target.value)}
                        className="rounded-lg border p-2 text-xs bg-white dark:bg-neutral-900 dark:border-neutral-600">
                        <option value="">Todas ({tasks.length})</option>
                        {COLUMNS.map(col => <option key={col.id} value={col.id}>
                            {col.title} ({tasks.filter(task => task.status === col.id).length})
                        </option>)}
                    </select>}
                </div>}
                <div className={compact ? 'flex-1 overflow-y-auto p-3 space-y-3' : 'flex-1 overflow-x-auto overflow-y-hidden p-5'}>
                    {loadError ? (
                        <div role="alert" className="p-6 text-center">
                            Não foi possível carregar o quadro.{' '}
                            <button className="underline" onClick={fetchTasks}>Tentar novamente</button>
                        </div>
                    ) : loading ? (
                        <div className="flex items-center justify-center h-full text-neutral-400 text-sm">
                            Carregando tarefas...
                        </div>
                    ) : compact ? (
                        visible.length ? visible.map(taskCard) :
                            <p className="p-4 text-sm text-[var(--muted)]">{stage ? 'Nenhuma tarefa nesta etapa.' : 'Nenhuma tarefa neste quadro.'}</p>
                    ) : (
                        <div className="flex gap-4 h-full min-w-max">
                            {COLUMNS.map(col => {
                                const colTasks = tasks.filter(t => t.status === col.id).sort(byDeadline);
                                const isOver = dragOverColumn === col.id;

                                return (
                                    <div
                                        key={col.id}
                                        onDragOver={(e) => handleDragOver(e, col.id)}
                                        onDragLeave={handleDragLeave}
                                        onDrop={(e) => handleDrop(e, col.id)}
                                        className={`w-72 flex flex-col h-full rounded-c4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 transition-all duration-200 ${isOver ? 'ring-2 ring-brand-coral/50 scale-[1.01]' : ''}`}
                                        style={{ borderTop: `3px solid ${col.borderColor}` }}
                                    >
                                        {/* Column Header */}
                                        <div className="px-4 py-3 border-b border-neutral-100 dark:border-neutral-800 flex items-center justify-between flex-shrink-0">
                                            <div className="flex items-center gap-2">
                                                <col.icon size={16} className={col.iconColor} />
                                                <span className="text-sm font-bold text-neutral-700 dark:text-neutral-200">
                                                    {col.title}
                                                </span>
                                            </div>
                                            <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${col.badgeBg}`}>
                                                {colTasks.length}
                                            </span>
                                        </div>

                                        {/* Tasks List */}
                                        <div className="flex-1 overflow-y-auto p-3 space-y-2.5 custom-scrollbar">
                                            {colTasks.length === 0 ? (
                                                <div className="flex flex-col items-center justify-center h-24 text-[var(--muted)] text-xs text-center gap-1">
                                                    <col.icon size={20} className="opacity-30" />
                                                    <span>Nenhuma tarefa nesta etapa.</span>
                                                </div>
                                            ) : (
                                                colTasks.map(taskCard)
                                            )}
                                        </div>

                                        {/* Add task shortcut */}
                                        <div className="p-2 border-t border-neutral-100 dark:border-neutral-800 flex-shrink-0">
                                            <button
                                                disabled={moving || loading || loadError} onClick={handleCreateTask}
                                                className="w-full flex items-center justify-center gap-1.5 py-1.5 text-xs text-neutral-400 hover:text-brand-coral hover:bg-brand-coral/5 rounded-lg transition-all"
                                            >
                                                <Plus size={13} />
                                                Adicionar tarefa
                                            </button>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>

                {/* Modals */}
                <TaskModal
                    isOpen={showTaskModal}
                    onClose={() => setShowTaskModal(false)}
                    projectId={project.id}
                    task={editingTask}
                    projectName={label}
                    onSave={fetchTasks}
                />

                <BookingModal
                    isOpen={showBookingModal}
                    onClose={() => setShowBookingModal(false)}
                    projectId={project.id}
                    company={displayCompanyName}
                    name={project.responsible_name}
                    email={project.email}
                />
            </div>
        </ProjectDialog>
    );
};

export default KanbanBoardModal;
