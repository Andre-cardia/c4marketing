import { FeedbackReview } from '../components/FeedbackReview';
import { activeProjectNames } from '../modules/operacao/public';
import { personalTasks, type Task } from '../modules/trabalho/public';
import { updateOwnProfile } from '../modules/identidade/public';
import PageHeading from '../components/PageHeading';
import AgendaSettings from '../components/AgendaSettings';
import { canAccess } from '../lib/navigation';
import { formatDeadline, isOverdue } from '../lib/taskMetrics';
import React, { useState, useEffect, useCallback } from 'react';
import { Camera, Save, User, Mail, Shield, AlertCircle, Loader2, Lock, Eye, EyeOff, Key, ClipboardList, Clock, Briefcase, ExternalLink, Activity, CheckCircle, AlertTriangle, Bot, Sparkles, MessageSquare, Trash2 } from 'lucide-react';
import { useUserRole } from '../lib/UserRoleContext';
import { supabase } from '../lib/supabase';
import TaskModal from '../components/projects/TaskModal';
import { markFeedbackRead, generateUserFeedback, latestFeedback, AiFeedback } from '../lib/ai-agent';
import { getCompanyDisplayName } from '../lib/utils';

const Account: React.FC = () => {
    const { email, userRole, profileId, fullName: contextFullName, avatarUrl: contextAvatarUrl, refreshRole } = useUserRole();

    const canManageTasks = canAccess(userRole, '/projects');
    const canViewCalendar = canAccess(userRole, '/meetings');
    const [fullName, setFullName] = useState('');
    const [uploading, setUploading] = useState(false);
    const [saving, setSaving] = useState(false);

    // Password State
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [updatingPassword, setUpdatingPassword] = useState(false);
    const [showPassword, setShowPassword] = useState(false);

    const [message, setMessage] = useState<{ type: 'success' | 'error', text: string } | null>(null);

    // Tasks State
    const [myTasks, setMyTasks] = useState<Task[]>([]);
    const [loadingTasks, setLoadingTasks] = useState(false);
    const [tasksFailed, setTasksFailed] = useState(false);
    const [taskRevision, setTaskRevision] = useState(0);
    const [showTaskModal, setShowTaskModal] = useState(false);
    const [selectedTask, setSelectedTask] = useState<Task | undefined>(undefined);
    const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);

    // AI Agent State
    const [aiMessage, setAiMessage] = useState<AiFeedback | null>(null);
    const [loadingAiMessage, setLoadingAiMessage] = useState(false);
    const [feedbackError, setFeedbackError] = useState<'read' | 'generate' | null>(null);
    const feedbackRequest = React.useRef(0);
    const generating = React.useRef(false);
    const isPersistent = myTasks.some(task => isOverdue(task));

    useEffect(() => {
        if (contextFullName) setFullName(contextFullName);
    }, [contextFullName]);

    useEffect(() => {
        let cancelled = false;
        setMyTasks([]);
        setTasksFailed(false);
        setLoadingTasks(false);
        if (!canManageTasks || !profileId) return;
        const load = async () => {
            setLoadingTasks(true);
            const assigned = await personalTasks(profileId);
            if (cancelled) return;
            if (!assigned.length) return;
            const projects = await activeProjectNames();
            if (cancelled) return;
            const names = new Map(projects.filter(project => project.status === 'Ativo')
                .map(project => [project.id, getCompanyDisplayName(project.company_name, project.company_alias)]));
            setMyTasks(assigned.filter(task => names.has(task.project_id)).map(task => ({
                ...task, project_name: names.get(task.project_id),
            })));
        };
        void load()
            .catch(() => { if (!cancelled) setTasksFailed(true); })
            .finally(() => { if (!cancelled) setLoadingTasks(false); });
        return () => { cancelled = true; };
    }, [canManageTasks, profileId, taskRevision]);

    const initAiFeedback = useCallback(async (generate = false) => {
        if (!canManageTasks || !email || !profileId || generating.current) return;
        const request = ++feedbackRequest.current;
        generating.current = generate;
        setLoadingAiMessage(true);
        setFeedbackError(null);
        try {
            const result = generate
                ? await generateUserFeedback(email, profileId, contextFullName || 'Equipe')
                : await latestFeedback(email, profileId);
            if (request === feedbackRequest.current) setAiMessage(result);
        } catch {
            if (request === feedbackRequest.current) setFeedbackError(generate ? 'generate' : 'read');
        } finally {
            if (request === feedbackRequest.current) {
                generating.current = false;
                setLoadingAiMessage(false);
            }
        }
    }, [canManageTasks, email, profileId, contextFullName]);

    useEffect(() => {
        setAiMessage(null);
        void initAiFeedback();
        return () => {
            feedbackRequest.current++;
            generating.current = false;
        };
    }, [initAiFeedback]);

    const handleMarkRead = async () => {
        if (!aiMessage) return;
        try {
            await markFeedbackRead(aiMessage.id);
            setAiMessage(current => current?.id === aiMessage.id ? { ...current, is_read: true } : current);
        } catch (error) {
            setMessage({ type: 'error', text: 'Leitura do aviso não confirmada.' });
        }
    }

    const handleAvatarUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
        try {
            setUploading(true);
            setMessage(null);

            if (!event.target.files || event.target.files.length === 0) {
                throw new Error('Você deve selecionar uma imagem para upload.');
            }

            // 0. Get User ID for RLS
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) throw new Error('Usuário não autenticado.');

            const file = event.target.files[0];
            const fileExt = file.name.split('.').pop();
            const fileName = `${Math.random()}.${fileExt}`;
            const filePath = `${user.id}/${fileName}`; // Use ID folder for RLS

            // 1. Upload to Storage
            let { error: uploadError } = await supabase.storage
                .from('avatars')
                .upload(filePath, file);

            if (uploadError) {
                throw uploadError;
            }

            // 2. Get Public URL
            const { data: { publicUrl } } = supabase.storage
                .from('avatars')
                .getPublicUrl(filePath);

            // 3. Update User Profile
            await updateOwnProfile(profileId, { avatar_url: publicUrl });
            await refreshRole(); // Refresh context to update Header
            setMessage({ type: 'success', text: 'Foto de perfil atualizada!' });

        } catch (error: any) {
            console.error('Error uploading avatar:', error);
            setMessage({ type: 'error', text: error.message || 'Erro ao atualizar foto.' });
        } finally {
            setUploading(false);
        }
    };

    const handleSaveProfile = async () => {
        try {
            setSaving(true);
            setMessage(null);

            await updateOwnProfile(profileId, { name: fullName, full_name: fullName });

            await refreshRole();

            setMessage({ type: 'success', text: 'Perfil atualizado com sucesso!' });

        } catch (error: any) {
            setMessage({ type: 'error', text: 'Erro ao salvar perfil.' });
        } finally {
            setSaving(false);
        }
    };

    const handleUpdatePassword = async () => {
        if (!password || !confirmPassword) {
            setMessage({ type: 'error', text: 'Preencha os campos de senha.' });
            return;
        }

        if (password !== confirmPassword) {
            setMessage({ type: 'error', text: 'As senhas não coincidem.' });
            return;
        }

        if (password.length < 6) {
            setMessage({ type: 'error', text: 'A senha deve ter pelo menos 6 caracteres.' });
            return;
        }

        try {
            setUpdatingPassword(true);
            setMessage(null);

            const { error } = await supabase.auth.updateUser({
                password: password
            });

            if (error) throw error;

            setMessage({ type: 'success', text: 'Senha alterada com sucesso!' });
            setPassword('');
            setConfirmPassword('');

        } catch (error: any) {
            console.error('Error updating password:', error);
            setMessage({ type: 'error', text: 'Erro ao atualizar senha. Tente novamente.' });
        } finally {
            setUpdatingPassword(false);
        }
    };

    const handleOpenTask = (task: Task) => {
        setSelectedTask(task);
        setSelectedProjectId(task.project_id);
        setShowTaskModal(true);
    };

    const handleCloseTaskModal = () => {
        setShowTaskModal(false);
        setSelectedTask(undefined);
        setSelectedProjectId(null);
    };

    const handleTaskSaved = () => {
        if (fullName) {
            setTaskRevision(current => current + 1);

        }
    };

    const getRoleLabel = (role: string | null) => {
        if (!role) return 'Não definido';
        return role.charAt(0).toUpperCase() + role.slice(1);
    };

    const getPriorityBadge = (priority: string) => {
        const styles = {
            low: 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400',
            medium: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400',
            high: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'
        };
        const labels = { low: 'Baixa', medium: 'Média', high: 'Alta' };
        // @ts-ignore
        return <span className={`px-2 py-1 rounded-full text-xs font-bold ${styles[priority] || styles.low}`}>{labels[priority] || priority}</span>;
    };

    const getStatusBadge = (status: string) => {
        const labels = { backlog: 'Backlog', in_progress: 'Execução', approval: 'Aprovação', done: 'Feito' };
        // @ts-ignore
        return <span className="text-sm text-neutral-600 dark:text-neutral-400 font-medium">{labels[status] || status}</span>
    }

    return (
        <div className="space-y-8">
            <PageHeading section="Configurações" title="Minha Conta" />

            <div className={canViewCalendar ? "grid grid-cols-1 lg:grid-cols-3 gap-8" : "max-w-xl"}>

                {/* Left Column: Profile & Password */}
                <div className="space-y-6">
                    {/* Profile Section */}
                    <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-sm border border-neutral-200 dark:border-neutral-800 overflow-hidden">
                        <div className="px-6 pb-6">
                            <div className="relative flex justify-center pt-6 mb-4">
                                <div className="relative group">
                                    <div className="w-24 h-24 rounded-full border-4 border-white dark:border-neutral-900 bg-neutral-200 overflow-hidden">
                                        {contextAvatarUrl ? (
                                            <img src={contextAvatarUrl} alt="Avatar" className="w-full h-full object-cover" />
                                        ) : (
                                            <div className="w-full h-full flex items-center justify-center bg-neutral-100 dark:bg-neutral-800 text-neutral-400">
                                                <User size={40} />
                                            </div>
                                        )}
                                    </div>
                                    <label className="focus-within:ring-2 absolute bottom-0 right-0 p-2 bg-white dark:bg-neutral-800 rounded-full shadow-lg cursor-pointer hover:bg-neutral-100 dark:hover:bg-neutral-700 transition-colors border border-neutral-200 dark:border-neutral-700">
                                        {uploading ? <Loader2 className="w-3 h-3 animate-spin text-brand-coral" /> : <Camera className="w-3 h-3 text-neutral-600 dark:text-neutral-300" />}
                                        <input type="file" aria-label="Alterar foto" accept="image/*" className="sr-only" onChange={handleAvatarUpload} disabled={uploading} />
                                    </label>
                                </div>
                            </div>

                            {message && (
                                <div className={`mb-4 p-3 rounded-xl flex items-center gap-2 text-sm ${message.type === 'success' ? 'bg-green-50 text-green-700 border border-green-200 dark:bg-green-900/20 dark:text-green-400 dark:border-green-800' : 'bg-red-50 text-red-700 border border-red-200 dark:bg-red-900/20 dark:text-red-400 dark:border-red-800'}`}>
                                    <AlertCircle size={16} />
                                    {message.text}
                                </div>
                            )}

                            <div className="space-y-4">
                                <div>
                                    <label className="block text-sm font-medium mb-1.5" htmlFor="profile-name">Nome Completo</label>
                                    <input id="profile-name"
                                        type="text"
                                        value={fullName}
                                        onChange={(e) => setFullName(e.target.value)}
                                        className="w-full px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white focus:ring-2 focus:ring-brand-coral outline-none text-sm"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium mb-1.5" htmlFor="profile-email">E-mail</label>
                                    <input id="profile-email"
                                        type="text"
                                        value={email || ''}
                                        disabled
                                        className="w-full px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 cursor-not-allowed text-sm"
                                    />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium mb-1.5" htmlFor="profile-role">Função</label>
                                    <input id="profile-role"
                                        type="text"
                                        value={getRoleLabel(userRole)}
                                        disabled
                                        className="w-full px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 cursor-not-allowed text-sm"
                                    />
                                </div>
                                <button
                                    onClick={handleSaveProfile}
                                    disabled={saving}
                                    className="c4-primary w-full"
                                >
                                    {saving ? <Loader2 className="animate-spin" size={16} /> : <Save size={16} />}
                                    Salvar Alterações
                                </button>
                            </div>
                        </div>
                    </div>

                    {/* Password Change Section */}
                    <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm overflow-hidden">
                        <div className="p-5 border-b border-neutral-100 dark:border-neutral-800 flex items-center gap-3">
                            <div className="p-2 bg-neutral-100 dark:bg-neutral-800 rounded-lg">
                                <Key className="text-neutral-500 dark:text-neutral-400" size={18} />
                            </div>
                            <h3 className="font-bold text-neutral-800 dark:text-white">Segurança</h3>
                        </div>
                        <div className="p-5 space-y-3">
                            <div>
                                <input
                                    type={showPassword ? "text" : "password"}
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    className="w-full px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white focus:ring-2 focus:ring-brand-coral outline-none text-sm"
                                    aria-label="Nova Senha" autoComplete="new-password" placeholder="Nova Senha"
                                />
                            </div>
                            <div className="flex gap-2">
                                <input
                                    type={showPassword ? "text" : "password"}
                                    value={confirmPassword}
                                    onChange={(e) => setConfirmPassword(e.target.value)}
                                    className="w-full px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white focus:ring-2 focus:ring-brand-coral outline-none text-sm"
                                    aria-label="Confirmar Senha" autoComplete="new-password" placeholder="Confirmar Senha"
                                />
                                <button
                                    type="button"
                                    aria-label={showPassword ? "Ocultar senhas" : "Mostrar senhas"} aria-pressed={showPassword} onClick={() => setShowPassword(!showPassword)}
                                    className="p-2.5 text-neutral-400 hover:text-brand-coral border border-neutral-200 dark:border-neutral-700 rounded-xl bg-white dark:bg-neutral-800 transition-colors"
                                >
                                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                                </button>
                            </div>

                            <button
                                onClick={handleUpdatePassword}
                                disabled={updatingPassword}
                                className="w-full py-2.5 text-sm font-bold text-neutral-600 dark:text-neutral-300 hover:text-white transition-colors bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-700 dark:hover:bg-neutral-700 rounded-xl border border-neutral-200 dark:border-neutral-700 flex items-center justify-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed"
                            >
                                {updatingPassword ? <Loader2 className="animate-spin" size={16} /> : <Shield size={16} />}
                                Atualizar Senha
                            </button>
                        </div>
                    </div>
                </div>

                {/* Right Column: Meetings & Tasks */}
                <div className="lg:col-span-2 space-y-6">


                    {canViewCalendar && <AgendaSettings/>}

                    {/* AI Manager Section */}
                    {canManageTasks && (
                        <div className="bg-gradient-to-br from-neutral-900 to-neutral-800 rounded-2xl shadow-lg border border-neutral-700 overflow-hidden relative">
                            <div className="absolute top-0 right-0 p-4 opacity-5">
                                <Bot size={140} className="text-white" />
                            </div>

                            <div className="p-6 relative z-10">
                                <div className="flex items-start gap-4">
                                    <div className="p-3 bg-brand-coral/20 rounded-xl text-brand-coral shrink-0">
                                        <Sparkles size={22} />
                                    </div>
                                    <div className="flex-1">
                                        <h2 className="text-base font-bold text-white mb-1 flex items-center gap-2">
                                            Gestor de Projetos IA
                                            {loadingAiMessage && <Loader2 size={14} className="animate-spin text-neutral-400" />}
                                        </h2>

                                        {loadingAiMessage ? (
                                            <div className="animate-pulse space-y-2 mt-3">
                                                <div className="h-2.5 bg-neutral-700 rounded w-full"></div>
                                                <div className="h-2.5 bg-neutral-700 rounded w-3/4"></div>
                                            </div>
                                        ) : aiMessage ? (
                                            <div className="mt-2">
                                                <p className="text-neutral-300 text-xs mb-2">Última mensagem · {new Date(aiMessage.created_at).toLocaleString('pt-BR')}</p>
                                                <div className={`rounded-xl p-4 border text-neutral-200 leading-relaxed text-sm font-medium shadow-sm ${isPersistent
                                                    ? 'border-l-4 border-l-red-500 bg-red-500/10 border-red-500/30'
                                                    : 'bg-white/5 border-white/10'
                                                    }`}>
                                                    "{aiMessage.message}"
                                                </div>
                                                <div className="mt-3 flex justify-end">
                                                    <button
                                                        onClick={handleMarkRead}
                                                        disabled={aiMessage.is_read}
                                                        className={`flex items-center gap-2 text-xs font-bold transition-colors px-3 py-1.5 rounded-lg border ${aiMessage.is_read
                                                            ? 'text-neutral-500 bg-neutral-800/50 border-neutral-700 cursor-default'
                                                            : 'text-brand-coral hover:text-white bg-brand-coral/10 hover:bg-brand-coral border-brand-coral/30'
                                                            }`}
                                                    >
                                                        <CheckCircle size={13} />
                                                        {aiMessage.is_read
                                                            ? (isPersistent ? 'Ciente (Pendências Ativas)' : 'Lido')
                                                            : 'Confirmar Leitura'}
                                                    </button>
                                                </div>
                                            </div>
                                        ) : feedbackError ? null : (
                                            <p className="text-neutral-300 text-sm mt-1">Nenhuma mensagem vinculada ao seu perfil atual. Mensagens antigas sem vínculo precisam de conferência pela gestão.</p>
                                        )}
                                        {feedbackError && <p role="alert" className="text-neutral-200 text-sm">
                                            {feedbackError === 'read' ? 'Não foi possível consultar o histórico.'
                                                : 'Não foi possível confirmar a nova mensagem. Confira o histórico antes de gerar outra.'}
                                        </p>}
                                        <button className="min-h-11 text-sm font-semibold text-white underline" disabled={loadingAiMessage}
                                            onClick={() => initAiFeedback(!feedbackError)}>
                                            {feedbackError ? 'Consultar histórico novamente' : aiMessage ? 'Atualizar feedback' : 'Gerar feedback'}
                                        </button>
                                        {(userRole === 'admin' || userRole === 'gestor') &&
                                            <FeedbackReview key={profileId} />}
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {canManageTasks && (
                        <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm overflow-hidden min-h-[400px] flex flex-col">
                            <div className="p-5 border-b border-neutral-100 dark:border-neutral-800 flex justify-between items-center">
                                <div className="flex items-center gap-3">
                                    <div className="p-2 bg-brand-coral/10 rounded-lg text-brand-coral">
                                        <ClipboardList size={18} />
                                    </div>
                                    <div>
                                        <h2 className="text-base font-bold text-neutral-900 dark:text-white">Minhas Tarefas</h2>
                                        <p className="text-xs text-neutral-500 dark:text-neutral-400">Tarefas atribuídas a você</p>
                                    </div>
                                </div>
                                <span className="text-xs font-bold text-neutral-500 dark:text-neutral-400 bg-neutral-100 dark:bg-neutral-800 px-3 py-1 rounded-full border border-neutral-200 dark:border-neutral-700">
                                    {loadingTasks || tasksFailed ? '—' : myTasks.length} pendentes
                                </span>
                            </div>

                            <div className="p-5 flex-1 overflow-x-auto">
                                {tasksFailed ? (
                                    <div role="alert" className="p-6 text-center">
                                        Não foi possível carregar as tarefas.{' '}
                                        <button onClick={() => setTaskRevision(current => current + 1)} className="underline">Tentar novamente</button>
                                    </div>
                                ) : loadingTasks ? (
                                    <div className="h-full flex items-center justify-center text-neutral-400 gap-2">
                                        <Loader2 className="animate-spin" size={18} /> Carregando tarefas...
                                    </div>
                                ) : myTasks.length === 0 ? (
                                    <div className="h-full flex flex-col items-center justify-center text-neutral-400 gap-4 py-12">
                                        <div className="w-16 h-16 bg-neutral-100 dark:bg-neutral-800 rounded-full flex items-center justify-center">
                                            <CheckCircle size={28} className="text-neutral-300 dark:text-neutral-600" />
                                        </div>
                                        <p className="text-sm">Você não tem tarefas pendentes.</p>
                                    </div>
                                ) : (
                                    <table className="w-full text-left border-collapse">
                                        <thead>
                                            <tr className="text-[11px] font-bold text-neutral-400 uppercase tracking-wider border-b border-neutral-100 dark:border-neutral-800">
                                                <th className="py-3 pl-2">Tarefa</th>
                                                <th className="py-3">Projeto</th>
                                                <th className="py-3">Prazo</th>
                                                <th className="py-3">Prioridade</th>
                                                <th className="py-3">Status</th>
                                                <th className="py-3 text-right pr-2">Ação</th>
                                            </tr>
                                        </thead>
                                        <tbody className="text-sm">
                                            {myTasks.map(task => (
                                                <tr key={task.id} className="border-b border-neutral-50 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors group">
                                                    <td className="py-3 pl-2 font-medium text-neutral-800 dark:text-neutral-100">
                                                        {task.title}
                                                    </td>
                                                    <td className="py-3 text-neutral-500 dark:text-neutral-400">
                                                        <div className="flex items-center gap-2">
                                                            <Briefcase size={13} className="text-neutral-400 shrink-0" />
                                                            {task.project_name}
                                                        </div>
                                                    </td>
                                                    <td className="py-3">
                                                        <div className={`flex items-center gap-1.5 text-sm ${isOverdue(task) ? 'text-red-500 font-bold' : 'text-neutral-500 dark:text-neutral-400'}`}>
                                                            <Clock size={13} />
                                                            {formatDeadline(task.due_date)}
                                                        </div>
                                                    </td>
                                                    <td className="py-3">
                                                        {getPriorityBadge(task.priority)}
                                                    </td>
                                                    <td className="py-3">
                                                        {getStatusBadge(task.status)}
                                                    </td>
                                                    <td className="py-3 text-right pr-2">
                                                        <button
                                                            onClick={() => handleOpenTask(task)}
                                                            className="text-brand-coral hover:text-red-500 font-bold text-xs flex items-center gap-1 ml-auto opacity-0 group-hover:opacity-100 transition-opacity"
                                                        >
                                                            Abrir <ExternalLink size={11} />
                                                        </button>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {canManageTasks && selectedProjectId && (
                <TaskModal
                    isOpen={showTaskModal}
                    onClose={handleCloseTaskModal}
                    projectId={selectedProjectId}
                    task={selectedTask}
                    projectName={selectedTask?.project_name}
                    onSave={handleTaskSaved}
                />
            )}
        </div>
    );
};

export default Account;
