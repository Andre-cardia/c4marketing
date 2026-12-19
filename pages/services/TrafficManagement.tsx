import { ProjectQueueLink, ProjectService } from '../../components/projects/ProjectQueue';
import { DeliveryCard } from '../../components/projects/DeliveryCard';
import { setReviewedStatus, CopyFormLink } from '../../modules/externalForms/public';
import React, { useEffect, useState } from 'react';
import { useLocation, useSearchParams, useParams, useNavigate } from 'react-router-dom';
import PageHeading from '../../components/PageHeading';
import { ArrowLeft, BarChart, Send, CheckCircle, Settings, Users, Plus, Play, FileText, Layers, TrendingUp, Flag, Trash2, Calendar, ChevronDown, ChevronUp, User } from 'lucide-react';
import { specializedProject, campaignBoard, campaignOwners, createCampaign, changeCampaign, saveTimelineStep, transitionStep, initializeTimeline } from '../../modules/operacao/public';
import SurveyAnswersModal from './traffic/SurveyAnswersModal';
import AccessAnswersModal from './traffic/AccessAnswersModal';
import TaskModal from '../../components/projects/TaskModal';


const STEP_CONFIG = {
    planning: { label: 'Planejamento', icon: FileText, color: 'text-blue-500', bg: 'bg-blue-50' },
    creatives: { label: 'Criativos', icon: Layers, color: 'text-purple-500', bg: 'bg-purple-50' },
    execution: { label: 'Execução', icon: Play, color: 'text-green-500', bg: 'bg-green-50' },
    optimization: { label: 'Análise e Otimização', icon: TrendingUp, color: 'text-amber-500', bg: 'bg-amber-50' },
    finalization: { label: 'Finalização', icon: Flag, color: 'text-red-500', bg: 'bg-red-50' }
};

const PLANNING_CHECKLIST_ITEMS = [
    "Seleção de Palavras Chaves",
    "Definição de Títulos",
    "Definição de Descrições",
    "Ajuste de Logos e Imagens",
    "Criação de Site Links",
    "Extensões de Anúncio",
    "Orçamento"
];

const META_ADS_PLANNING_CHECKLIST_ITEMS = [
    "Análise geral da conta",
    "Verificar possibilidade de importação de compradores anteriores",
    "Definir regiões",
    "Definição de público/persona",
    "Definição de copy",
    "Criativo do anúncio",
    "Destino do anúncio"
];

const CREATIVES_CHECKLIST_ITEMS = [
    "Criativos Estáticos",
    "Criativos Animados (Video/Motion)",
    "Logo"
];

const EXECUTION_CHECKLIST_ITEMS = [
    "Configuração das Campanhas",
    "Aprovação pela Plataforma de Anúncios"
];

const OPTIMIZATION_CHECKLIST_ITEMS = [
    "Análise de Campanhas",
    "Otimização de Campanhas"
];

interface TrafficProject {
    id: string;
    acceptance_id: string;
    survey_version: number;
    access_version: number;
    survey_status: 'pending' | 'completed';
    account_setup_status: 'pending' | 'completed';
    strategy_meeting_notes: string | null;
    survey_data?: any;
    access_data?: any;
}

interface Campaign {
    id: string;
    name: string;
    platform: 'google_ads' | 'meta_ads' | 'linkedin_ads' | 'tiktok_ads';
    status: 'active' | 'paused' | 'ended';
    created_at?: string;
}

interface TimelineStep {
    step_version: number;
    id: string;
    campaign_id: string;
    step_key: 'planning' | 'creatives' | 'execution' | 'optimization' | 'finalization';
    status: 'pending' | 'in_progress' | 'completed';
    start_date: string | null;
    end_date: string | null;
    responsible_id: string | null;
    observations: string | null;
    checklist_data?: Record<string, boolean>;
    order_index: number;
}

interface AppUser {
    id: string;
    full_name: string | null;
    email?: string;
    role?: string;
}

const TrafficManagement: React.FC = () => {
    const { id } = useParams<{ id: string }>();
    const [params] = useSearchParams();
    const delivery = params.get('delivery');
    return <ProjectService><ServiceWorkspace key={id + ':' + delivery} id={id || ''} delivery={delivery} /></ProjectService>;
};

const ServiceWorkspace = ({ id, delivery }: { id: string; delivery: string | null }) => {
    const [unavailable, setUnavailable] = useState(false);
    const [validation, setValidation] = useState<'idle' | 'saving' | 'failed'>('idle');
    const navigate = useNavigate();
    const { state } = useLocation();
    const [companyName, setCompanyName] = useState<string>('');
    const [trafficProject, setTrafficProject] = useState<TrafficProject | null>(null);
    const [campaigns, setCampaigns] = useState<Campaign[]>([]);
    const [loading, setLoading] = useState(true);
    const [showCampaignModal, setShowCampaignModal] = useState(false);
    const [showSurveyModal, setShowSurveyModal] = useState(false);
    const [showAccessModal, setShowAccessModal] = useState(false);
    const [newCampaignPlatform, setNewCampaignPlatform] = useState<Campaign['platform']>('google_ads');
    const [newCampaignName, setNewCampaignName] = useState('');
    const [isCreating, setIsCreating] = useState(false);

    // Timeline State
    const [timelineSteps, setTimelineSteps] = useState<Record<string, TimelineStep[]>>({});
    const [expandedStep, setExpandedStep] = useState<string | null>(null); // Format: "campaignId-stepKey"
    const {campaignId,stageId}=useParams();
    const [stageMissing,setStageMissing]=useState(false);
    useEffect(()=>{
        if(!campaignId || loading || !stageId) return;
        const key = /^\d+$/.test(stageId) ? Object.keys(STEP_CONFIG)[Number(stageId)-1] : stageId;
        const step=timelineSteps[campaignId]?.find(s=>s.step_key===key);
        setStageMissing(!step);
        if(!step)return;
        setExpandedStep(campaignId+'-'+step.step_key);
        const frame=requestAnimationFrame(()=>document.getElementById('step-'+step.id)?.scrollIntoView({block:'center'}));
        return ()=>cancelAnimationFrame(frame);
    },[campaignId,stageId,loading,timelineSteps]);
    const [appUsers, setAppUsers] = useState<AppUser[]>([]);
    const [showTaskModal, setShowTaskModal] = useState(false);
    const [taskContext, setTaskContext] = useState<{ campaignName: string, stepLabel: string, deliveryId:string, campaignId:string, stepId:string } | null>(null);

    const [pending, setPending] = useState(false);
    const [ownersUnavailable,setOwnersUnavailable] = useState(false);
    const [stepBusy,setStepBusy] = useState(false);
    const writing = React.useRef(false);
    const [drafts,setDrafts] = useState<Record<string,string>>({});
    const [writeError,setWriteError] = useState('');
    const generation = React.useRef(0);
    const loadProjectData = async () => {
        const seq = ++generation.current;
        setLoading(true);
        setWriteError('');
        setUnavailable(false);
        setPending(false);
        try {
            const result = await specializedProject(id, delivery, 'traffic_management');
            if (seq !== generation.current) return false;
            if (result.state === 'unavailable') throw new Error();
            if (result.state === 'pending') { setPending(true); return false; }
            setCompanyName(result.company);
            const [board,owners] = await Promise.all([campaignBoard(result.project.id),campaignOwners().catch(()=>null)]);
            if (seq !== generation.current) return false;
            setAppUsers(owners ?? []);
            setOwnersUnavailable(!owners);
            setTrafficProject(result.project);
            setCampaigns(board.campaigns);
            setTimelineSteps(board.steps);
            return true;
        } catch {
            if (seq === generation.current) setUnavailable(true);
            return false;
        } finally {
            if (seq === generation.current) setLoading(false);
        }
    };

    useEffect(() => {
        void loadProjectData();
        return () => { ++generation.current; };
    }, [id, delivery]);

    // Handler to refresh data when opening modal
    const handleOpenSurveyModal = async () => {
        if (!await loadProjectData()) return;
        setShowSurveyModal(true);
    };

    const handleOpenAccessModal = async () => {
        if (!await loadProjectData()) return;
        setShowAccessModal(true);
    };

    // Handlers
    const handleUpdateStatus = async (field: 'survey_status' | 'account_setup_status', value: 'pending' | 'completed') => {
        if (!trafficProject || validation !== 'idle') return;
        setValidation('saving');
        setShowSurveyModal(false);
        setShowAccessModal(false);
        try {
            const confirmed = await setReviewedStatus('traffic_projects', trafficProject, id, field, value);
            setTrafficProject(prev => prev && { ...prev, ...confirmed });
            setValidation('idle');
        } catch {
            setValidation('failed');
        }
    };

    const handleDeleteCampaign = async (campaignId: string) => {
        if (!confirm('Tem certeza que deseja excluir esta campanha?')) return;

        if (!trafficProject) return;
        if (!await changeCampaign(trafficProject.id,campaignId)) {
            setWriteError('Exclusão de campanha não confirmada.');
            return;
        }
        {
            setCampaigns(prev => prev.filter(c => c.id !== campaignId));
            const newSteps = { ...timelineSteps };
            delete newSteps[campaignId];
            setTimelineSteps(newSteps);
        }
    };

    const handleCreateCampaign = async () => {
        if (!trafficProject || !isOnboardingComplete || isCreating || !newCampaignName.trim()) return;
        setIsCreating(true);
        try {
            await createCampaign(trafficProject.id,newCampaignPlatform,newCampaignName);
            setNewCampaignName('');
            await loadProjectData();
        } catch {
            setWriteError('Criação sem confirmação. Confira as campanhas e os pré-requisitos antes de repetir.');
        } finally {
            setShowCampaignModal(false);
            setIsCreating(false);
        }
    };

    const formatPlatform = (p: string) => {
        switch (p) {
            case 'google_ads': return 'Google Ads';
            case 'meta_ads': return 'Meta Ads';
            case 'linkedin_ads': return 'LinkedIn Ads';
            case 'tiktok_ads': return 'TikTok Ads';
            default: return p;
        }
    };

    const saveStep = async (stepId:string, changes:Partial<TimelineStep>, reopen?:boolean) => {
        if (writing.current || !trafficProject) return;
        const step=Object.values(timelineSteps).flat().find(s=>s.id===stepId);
        if (!step) return;
        const campaign=step.campaign_id;
        if (reopen!==undefined && Object.keys(drafts).some(id=>timelineSteps[campaign].some(s=>s.id===id))) {
            setWriteError('Salve ou descarte as observações antes de mudar de etapa.');
            return;
        }
        writing.current=true;
        setStepBusy(true);
        setWriteError('');
        try {
            const receipt = reopen===undefined
                ? {current:await saveTimelineStep(stepId,campaign,step.step_version,changes)}
                : await transitionStep(trafficProject.id,campaign,step,reopen);
            setTimelineSteps(prev => ({...prev,[campaign]:prev[campaign].map(s =>
                s.id===stepId ? receipt.current : s.id===receipt.following?.id ? receipt.following : s)}));
            if (reopen!==undefined) setCampaigns(prev=>prev.map(c=>c.id===campaign ? {...c,status:receipt.status} : c));
            if ('observations' in changes && receipt.current.observations===changes.observations) discardDraft(stepId);
        } catch {
            setWriteError('Alteração de etapa sem confirmação. Confira a versão atual antes de repetir.');
        } finally {
            writing.current=false;
            setStepBusy(false);
        }
    };
    const discardDraft = (id:string) => setDrafts(prev=>{const copy={...prev};delete copy[id];return copy;});
    const handleUpdateTimelineStep = (stepId:string, updates:Partial<TimelineStep>) => {
        if (updates.responsible_id==='') updates.responsible_id=null;
        if (updates.start_date==='') updates.start_date=null;
        if (updates.end_date==='') updates.end_date=null;
        return saveStep(stepId,updates);
    };
    const handleToggleChecklist = (stepId:string,item:string,currentData:Record<string,boolean> = {}) =>
        saveStep(stepId,{checklist_data:{...currentData,[item]:!currentData?.[item]}});
    const handleCompleteStep = (step:TimelineStep) => saveStep(step.id,{},false);
    const handleUndoStep = (step:TimelineStep) => saveStep(step.id,{},true);

    const handleInitializeTimeline = async (campaignId: string) => {
        // Prevent manual initialization if stages already exist for this campaign
        if (timelineSteps[campaignId] && timelineSteps[campaignId].length > 0) {
            return;
        }

        const steps = [
            { campaign_id: campaignId, step_key: 'planning', order_index: 0, status: 'in_progress', start_date: new Date().toISOString() },
            { campaign_id: campaignId, step_key: 'creatives', order_index: 1, status: 'pending' },
            { campaign_id: campaignId, step_key: 'execution', order_index: 2, status: 'pending' },
            { campaign_id: campaignId, step_key: 'optimization', order_index: 3, status: 'pending' },
            { campaign_id: campaignId, step_key: 'finalization', order_index: 4, status: 'pending' },
        ];

        const data = await initializeTimeline(steps);
        if (!data) setWriteError('Criação das etapas sem confirmação.');

        if (data) {
            setTimelineSteps(prev => ({
                ...prev,
                [campaignId]: data as any
            }));
        }
    };

    const getPlatformColor = (p: string) => {
        switch (p) {
            case 'google_ads': return 'border-blue-500 text-blue-700 bg-blue-50';
            case 'meta_ads': return 'border-indigo-500 text-indigo-700 bg-indigo-50';
            case 'linkedin_ads': return 'border-sky-600 text-sky-800 bg-sky-50';
            case 'tiktok_ads': return 'border-pink-500 text-pink-700 bg-pink-50';
            default: return 'border-slate-500 text-slate-700 bg-slate-50';
        }
    };

    const isOnboardingComplete = trafficProject?.survey_status === 'completed' && trafficProject?.account_setup_status === 'completed';

    // Renders
    if (loading) return <div className="py-24 text-center">Carregando...</div>;
    if (validation === 'saving') return <div role="status" className="py-24 text-center">Conferindo a alteração…</div>;
    if (validation === 'failed') return <div role="alert" className="c4-panel p-6 space-y-4">
        <p>Não foi possível confirmar a alteração. Confira as respostas atuais antes de validar.</p>
        <button className="c4-secondary" onClick={() => {
            setLoading(true);
            setValidation('idle');
            void loadProjectData();
        }}>Consultar versão atual</button>
    </div>;
    if (pending) return <div className="c4-panel p-6 space-y-4">
        <p role="status">Preparando a entrega. Ainda não há dados para exibir.</p>
        <button className="c4-secondary" onClick={loadProjectData}>Tentar novamente</button>
    </div>;
    if (unavailable) return <div className="c4-panel p-6 space-y-4" role="alert">
        <p>Não foi possível abrir esta entrega. Confira se o projeto está ativo.</p>
        <button className="c4-secondary" onClick={loadProjectData}>Tentar novamente</button>
        <ProjectQueueLink full />
    </div>;

    return (
        <div className="c4-service">
            <PageHeading section={<ProjectQueueLink />}
                title="Gestão de tráfego" description={companyName}>
                <button className="c4-primary" onClick={() => setShowCampaignModal(true)} disabled={!isOnboardingComplete}>
                    <Plus size={17} />Nova campanha
                </button>
            </PageHeading>
            {stageMissing && <p role="status">Etapa não encontrada nesta entrega. Confira as campanhas abaixo ou volte aos projetos.</p>}
            {ownersUnavailable && <p role="alert">Responsáveis indisponíveis.{' '}
                <button className="underline" onClick={loadProjectData}>Recarregar equipe</button></p>}
            {writeError && <p role="alert">{writeError}{' '}<button className="underline" onClick={loadProjectData}>Consultar versão atual</button></p>}
            <DeliveryCard contract={id} service="traffic_management" delivery={trafficProject?.id ?? delivery}/>
            <div className="c4-service-grid">
                    {/* 1. Survey */}
                    <div className="c4-panel p-5 xl:p-7">
                        <div className="flex flex-col h-full justify-between relative z-10">
                            <div>
                                <div className="flex items-center gap-3 mb-4">
                                    <div className="c4-service-icon">
                                        <Send className="w-5 h-5" />
                                    </div>
                                    <h3 className="text-lg">Pesquisa Inicial</h3>
                                </div>
                            </div>

                            <div className="space-y-4">
                                <CopyFormLink form="traffic-survey" project={trafficProject} acceptanceId={id} />

                                <div className="pt-4 border-t border-slate-200 dark:border-neutral-700">
                                    <div className="flex items-center justify-between mb-3">
                                        <span className="text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">STATUS</span>
                                        {trafficProject?.survey_status === 'completed' ? (
                                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-emerald-700 dark:text-emerald-400 bg-emerald-400/10 text-xs font-bold border border-emerald-400/20">
                                                <CheckCircle size={12} /> Validado
                                            </span>
                                        ) : (
                                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-amber-700 dark:text-amber-400 bg-amber-400/10 text-xs font-bold border border-amber-400/20">
                                                Pendente
                                            </span>
                                        )}
                                    </div>

                                    {trafficProject?.survey_data ? (
                                        <div className="flex flex-col gap-2">
                                            <button
                                                onClick={handleOpenSurveyModal}
                                                className="w-full py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-brand-coral bg-transparent border border-slate-200 dark:border-neutral-700 hover:border-brand-coral rounded-lg transition-colors"
                                            >
                                                Ver Respostas Recebidas
                                            </button>

                                            {trafficProject.survey_status !== 'completed' ? (
                                                <button
                                                    onClick={() => handleUpdateStatus('survey_status', 'completed')}
                                                    className="w-full py-2 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline border border-emerald-500/30 hover:bg-emerald-500/10 rounded-lg transition-colors"
                                                >
                                                    Validar Formulário
                                                </button>
                                            ) : (
                                                <button
                                                    onClick={() => handleUpdateStatus('survey_status', 'pending')}
                                                    className="flex items-center justify-center gap-1 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-400 transition-colors mt-1"
                                                >
                                                    <ArrowLeft size={10} /> Desvalidar Formulário
                                                </button>
                                            )}
                                        </div>
                                    ) : (
                                        <p className="text-xs text-center text-slate-600 dark:text-slate-400 py-2">
                                            Aguardando envio...
                                        </p>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* 2. Account Setup */}
                    <div className="c4-panel p-5 xl:p-7">
                        <div className="flex flex-col h-full justify-between relative z-10">
                            <div>
                                <div className="flex items-center gap-3 mb-4">
                                    <div className="c4-service-icon">
                                        <Settings className="w-5 h-5" />
                                    </div>
                                    <h3 className="text-lg">Configuração</h3>
                                </div>
                            </div>

                            <div className="space-y-4">
                                <CopyFormLink form="traffic-access" project={trafficProject} acceptanceId={id} />

                                <div className="pt-4 border-t border-slate-200 dark:border-neutral-700">
                                    <div className="flex items-center justify-between mb-3">
                                        <span className="text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">STATUS</span>
                                        {trafficProject?.account_setup_status === 'completed' ? (
                                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-emerald-700 dark:text-emerald-400 bg-emerald-400/10 text-xs font-bold border border-emerald-400/20">
                                                <CheckCircle size={12} /> Contas Vinculadas
                                            </span>
                                        ) : (
                                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-amber-700 dark:text-amber-400 bg-amber-400/10 text-xs font-bold border border-amber-400/20">
                                                Pendente
                                            </span>
                                        )}
                                    </div>

                                    <div className="flex flex-col gap-2">
                                        <button
                                            onClick={handleOpenAccessModal}
                                            className="w-full py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-brand-coral bg-transparent border border-slate-200 dark:border-neutral-700 hover:border-brand-coral rounded-lg transition-colors"
                                        >
                                            Ver Respostas Recebidas
                                        </button>

                                        {trafficProject?.account_setup_status !== 'completed' ? (
                                            <button
                                                onClick={() => handleUpdateStatus('account_setup_status', 'completed')}
                                                className="w-full py-2 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline border border-emerald-500/30 hover:bg-emerald-500/10 rounded-lg transition-colors"
                                            >
                                                Validar Configuração
                                            </button>
                                        ) : (
                                            <button
                                                onClick={() => handleUpdateStatus('account_setup_status', 'pending')}
                                                className="flex items-center justify-center gap-1 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-400 transition-colors mt-1"
                                            >
                                                <ArrowLeft size={10} /> Desvalidar
                                            </button>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* 3. Strategy Meeting */}
                    <div className="c4-panel p-5 xl:p-7 flex flex-col">
                        <div className="flex-1">
                            <div className="flex items-center gap-3 mb-4">
                                <div className="c4-service-icon">
                                    <Users className="w-5 h-5" />
                                </div>
                                <h3 className="text-lg">Reunião Estratégica</h3>
                            </div>
                            <p className="text-sm text-slate-600 dark:text-slate-400 mb-6 leading-relaxed">
                                Registre os objetivos, KPIs e público-alvo para as campanhas. Defina a rota estratégica.
                            </p>
                        </div>

                        <div>
                            <button
                                onClick={() => navigate(`/projects/${id}/traffic/strategy?delivery=${trafficProject?.id}`, { state })}
                                className="c4-secondary w-full"
                            >
                                Acessar Pauta <ArrowLeft className="rotate-180 w-4 h-4" />
                            </button>
                        </div>
                    </div>

            </div>

                <div className="space-y-8">
                    <div className="flex items-center gap-3 mb-6">
                        <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Campanhas Ativas</h2>
                    </div>

                    {campaigns.length === 0 ? (
                        <div className="text-center py-16 c4-panel">
                            <p className="text-slate-500 mb-4">{isOnboardingComplete ? 'Nenhuma campanha criada ainda.' : 'Aprove a pesquisa e os acessos para criar a primeira campanha.'}</p>
                            <button
                                onClick={() => setShowCampaignModal(true)} disabled={!isOnboardingComplete}
                                className="text-brand-coral font-bold hover:underline disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                Criar primeira campanha
                            </button>
                        </div>
                    ) : (
                        <div className="space-y-8">
                            {campaigns.map(campaign => (
                                <div key={campaign.id} className="c4-panel">
                                    {/* Campaign Header */}
                                    <div className="px-4 py-5 sm:px-7 border-b border-slate-200 dark:border-neutral-800 flex flex-wrap gap-3 items-center justify-between bg-slate-50 dark:bg-neutral-950/50">
                                        <div className="flex items-center gap-4">
                                            <span className={`px-3 py-1 rounded text-[10px] font-bold uppercase tracking-widest border bg-transparent ${campaign.platform === 'google_ads' ? 'border-blue-500/30 text-blue-400' :
                                                campaign.platform === 'meta_ads' ? 'border-indigo-500/30 text-indigo-400' :
                                                    campaign.platform === 'linkedin_ads' ? 'border-sky-500/30 text-sky-400' :
                                                        'border-pink-500/30 text-pink-400'
                                                }`}>
                                                {formatPlatform(campaign.platform)}
                                            </span>
                                            <h3 className="text-xl font-bold flex items-center gap-3">
                                                {campaign.name}
                                                {campaign.status === 'ended' && (
                                                    <span className="px-2 py-0.5 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-[10px] rounded border border-emerald-500/20 flex items-center gap-1 uppercase tracking-wider">
                                                        <CheckCircle size={10} /> Finalizada
                                                    </span>
                                                )}
                                            </h3>
                                        </div>
                                        <div className="flex items-center gap-4">
                                            <span className="text-xs font-mono text-slate-500">CRIADO EM: {new Date(campaign.created_at || new Date()).toLocaleDateString()}</span>
                                            <button
                                                onClick={() => handleDeleteCampaign(campaign.id)}
                                                className="p-2 text-slate-600 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors"
                                                title="Excluir Campanha"
                                            >
                                                <Trash2 size={16} />
                                            </button>
                                        </div>
                                    </div>

                                    {/* Timeline */}
                                    <div className="p-4 sm:p-7">
                                        {!timelineSteps[campaign.id] || timelineSteps[campaign.id].length === 0 ? (
                                            <div className="flex flex-col items-center justify-center p-12 bg-slate-50 dark:bg-neutral-800/30 border border-dashed border-slate-200 dark:border-neutral-700 rounded-xl">
                                                <p className="text-slate-600 dark:text-slate-400 mb-6 text-center text-sm">Esta campanha não possui etapas definidas.</p>
                                                <button
                                                    onClick={() => handleInitializeTimeline(campaign.id)}
                                                    className="px-6 py-3 bg-brand-coral text-white rounded-xl font-bold text-sm hover:bg-brand-coral/90 shadow-lg shadow-brand-coral/20 transition-all transform hover:-translate-y-0.5"
                                                >
                                                    Iniciar Timeline
                                                </button>
                                            </div>
                                        ) : (
                                            <div className="flex flex-col gap-4">
                                                {timelineSteps[campaign.id]
                                                    .sort((a, b) => a.order_index - b.order_index)
                                                    .map((step) => {
                                                        const config = STEP_CONFIG[step.step_key] || { label: step.step_key, icon: FileText, color: 'text-slate-500', bg: 'bg-slate-50' };
                                                        const isExpanded = expandedStep === `${campaign.id}-${step.step_key}`;
                                                        const isActive = step.status === 'in_progress';
                                                        const isCompleted = step.status === 'completed';

                                                        // Determine which checklist to use
                                                        const currentPlanningChecklist = campaign.platform === 'meta_ads'
                                                            ? META_ADS_PLANNING_CHECKLIST_ITEMS
                                                            : PLANNING_CHECKLIST_ITEMS;

                                                        // Progress Bar Calculation for Planning
                                                        const completedCount = currentPlanningChecklist.filter(i => step.checklist_data?.[i]).length;
                                                        const totalCount = currentPlanningChecklist.length;
                                                        const progress = Math.round((completedCount / totalCount) * 100);

                                                        // Progress Bar Calculation for Creatives
                                                        const creativesCompletedCount = CREATIVES_CHECKLIST_ITEMS.filter(i => step.checklist_data?.[i]).length;
                                                        const creativesTotalCount = CREATIVES_CHECKLIST_ITEMS.length;
                                                        const creativesProgress = Math.round((creativesCompletedCount / creativesTotalCount) * 100);

                                                        // Progress Bar Calculation for Execution
                                                        const executionCompletedCount = EXECUTION_CHECKLIST_ITEMS.filter(i => step.checklist_data?.[i]).length;
                                                        const executionTotalCount = EXECUTION_CHECKLIST_ITEMS.length;
                                                        const executionProgress = Math.round((executionCompletedCount / executionTotalCount) * 100);

                                                        // Progress Bar Calculation for Optimization
                                                        const optimizationCompletedCount = OPTIMIZATION_CHECKLIST_ITEMS.filter(i => step.checklist_data?.[i]).length;
                                                        const optimizationTotalCount = OPTIMIZATION_CHECKLIST_ITEMS.length;
                                                        const optimizationProgress = Math.round((optimizationCompletedCount / optimizationTotalCount) * 100);

                                                        return (
                                                            <div
                                                                key={step.id} id={'step-'+step.id}
                                                                className={`rounded-xl transition-all duration-300 overflow-hidden border
                                                                ${isActive
                                                                        ? 'border-brand-coral/30 bg-slate-50 dark:bg-neutral-800'
                                                                        : isCompleted
                                                                            ? 'border-emerald-500/20 bg-emerald-500/5'
                                                                            : 'border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-950/50 hover:bg-slate-100 dark:hover:bg-slate-800/50'}`}
                                                            >
                                                                {/* Step Header */}
                                                                <div
                                                                    role="button" tabIndex={0} aria-expanded={isExpanded}
                                                                    onKeyDown={e=>{if(e.target===e.currentTarget && (e.key==='Enter'||e.key===' ')){e.preventDefault();e.currentTarget.click()}}}
                                                                    onClick={() => setExpandedStep(isExpanded ? null : `${campaign.id}-${step.step_key}`)}
                                                                    className="p-4 sm:px-6 sm:py-5 flex flex-wrap gap-2 items-center justify-between cursor-pointer select-none group"
                                                                >
                                                                    <div className="flex items-center gap-3 min-w-0">
                                                                        {/* Icon Box */}
                                                                        <div className={`w-10 h-10 rounded-lg flex items-center justify-center transition-colors
                                                                            ${isActive ? 'bg-brand-coral text-white shadow-lg shadow-brand-coral/30' :
                                                                                isCompleted ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-400' :
                                                                                    'bg-slate-100 dark:bg-neutral-800 text-slate-500 dark:text-neutral-300'}`}>
                                                                            {isCompleted ? <CheckCircle size={20} /> : <config.icon size={20} />}
                                                                        </div>

                                                                        <div>
                                                                            <h4 className={`text-sm font-bold uppercase tracking-wider ${isActive ? 'text-neutral-900 dark:text-white' : isCompleted ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-400'}`}>
                                                                                {config.label}
                                                                            </h4>

                                                                            <div className="flex items-center flex-wrap gap-3 mt-1.5">
                                                                                {isActive && (
                                                                                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-brand-coral/10 text-brand-coral border border-brand-coral/20">
                                                                                        Em Andamento
                                                                                    </span>
                                                                                )}
                                                                                {isCompleted && (
                                                                                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20">
                                                                                        Concluído
                                                                                    </span>
                                                                                )}
                                                                                {!isActive && !isCompleted && (
                                                                                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                                                                                        Pendente
                                                                                    </span>
                                                                                )}

                                                                                {step.end_date && (isActive || isCompleted) && (
                                                                                    <span className="text-[10px] font-medium text-slate-500">
                                                                                        PREVISÃO: {new Date(step.end_date).toLocaleDateString()}
                                                                                    </span>
                                                                                )}
                                                                            </div>
                                                                        </div>
                                                                    </div>

                                                                    <div className="flex items-center gap-4">
                                                                        {/* Mini Progress Bar in Header (optional, only if expanded is false maybe?) */}
                                                                        {step.step_key === 'planning' && (isActive || isCompleted) && !isExpanded && (
                                                                            <div className="flex flex-col items-end gap-1 mr-4">
                                                                                <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400">{progress}%</span>
                                                                                <div className="w-20 h-1.5 bg-slate-200 dark:bg-neutral-700 rounded-full overflow-hidden">
                                                                                    <div
                                                                                        className="h-full bg-brand-coral transition-all duration-500"
                                                                                        style={{ width: `${progress}%` }}
                                                                                    ></div>
                                                                                </div>
                                                                            </div>
                                                                        )}

                                                                        {step.step_key === 'creatives' && (isActive || isCompleted) && !isExpanded && (
                                                                            <div className="flex flex-col items-end gap-1 mr-4">
                                                                                <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400">{creativesProgress}%</span>
                                                                                <div className="w-20 h-1.5 bg-slate-200 dark:bg-neutral-700 rounded-full overflow-hidden">
                                                                                    <div
                                                                                        className="h-full bg-brand-coral transition-all duration-500"
                                                                                        style={{ width: `${creativesProgress}%` }}
                                                                                    ></div>
                                                                                </div>
                                                                            </div>
                                                                        )}

                                                                        {step.step_key === 'execution' && (isActive || isCompleted) && !isExpanded && (
                                                                            <div className="flex flex-col items-end gap-1 mr-4">
                                                                                <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400">{executionProgress}%</span>
                                                                                <div className="w-20 h-1.5 bg-slate-200 dark:bg-neutral-700 rounded-full overflow-hidden">
                                                                                    <div
                                                                                        className="h-full bg-brand-coral transition-all duration-500"
                                                                                        style={{ width: `${executionProgress}%` }}
                                                                                    ></div>
                                                                                </div>
                                                                            </div>
                                                                        )}

                                                                        {step.step_key === 'optimization' && (isActive || isCompleted) && !isExpanded && (
                                                                            <div className="flex flex-col items-end gap-1 mr-4">
                                                                                <span className="text-[10px] font-bold text-slate-600 dark:text-slate-400">{optimizationProgress}%</span>
                                                                                <div className="w-20 h-1.5 bg-slate-200 dark:bg-neutral-700 rounded-full overflow-hidden">
                                                                                    <div
                                                                                        className="h-full bg-brand-coral transition-all duration-500"
                                                                                        style={{ width: `${optimizationProgress}%` }}
                                                                                    ></div>
                                                                                </div>
                                                                            </div>
                                                                        )}

                                                                        <div className={`transition-transform duration-300 ${isExpanded ? 'rotate-180' : ''}`}>
                                                                            <ChevronDown className="text-slate-500 w-5 h-5" />
                                                                        </div>
                                                                    </div>
                                                                </div>

                                                                {/* Step Body */}
                                                                {isExpanded && (
                                                                    <div className="pb-8 pt-2 border-t border-slate-200 dark:border-neutral-800/50 bg-slate-50 dark:bg-neutral-950/50 animate-in slide-in-from-top-2 p-4 sm:p-6">
                                                                        {/* Top Row: Dates & Responsible */}
                                                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-8">
                                                                            <div className="grid sm:grid-cols-2 gap-4">
                                                                                <div>
                                                                                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-2 tracking-wider">Início</label>
                                                                                    <input
                                                                                        type="date"
                                                                                        value={step.start_date ? step.start_date.split('T')[0] : ''}
                                                                                        disabled={stepBusy || !isActive}
                                                                                        onChange={(e) => handleUpdateTimelineStep(step.id, { start_date: e.target.value })}
                                                                                        className="w-full text-sm py-2.5 px-3 rounded-lg border border-slate-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-slate-800 dark:text-slate-200 focus:ring-1 focus:ring-brand-coral focus:border-brand-coral outline-none transition-colors"
                                                                                    />
                                                                                </div>
                                                                                {/* Removed End Date Input from prominent view as per 'Previsão' concept, but keeping it in state */}
                                                                                <div>
                                                                                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-2 tracking-wider">Fim Previsto</label>
                                                                                    <input
                                                                                        type="date"
                                                                                        value={step.end_date ? step.end_date.split('T')[0] : ''}
                                                                                        disabled={stepBusy || !isActive}
                                                                                        onChange={(e) => handleUpdateTimelineStep(step.id, { end_date: e.target.value })}
                                                                                        className="w-full text-sm py-2.5 px-3 rounded-lg border border-slate-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-slate-800 dark:text-slate-200 focus:ring-1 focus:ring-brand-coral focus:border-brand-coral outline-none transition-colors"
                                                                                    />
                                                                                </div>
                                                                            </div>

                                                                            <div>
                                                                                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-2 tracking-wider">Responsável</label>
                                                                                <div className="relative">
                                                                                    <select
                                                                                        value={step.responsible_id || ''}
                                                                                        onChange={(e) => handleUpdateTimelineStep(step.id, { responsible_id: e.target.value })}
                                                                                        disabled={ownersUnavailable || stepBusy || (!isActive && !isCompleted)}
                                                                                        className="w-full text-sm py-2.5 pl-10 pr-4 rounded-lg border border-slate-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-slate-800 dark:text-slate-200 focus:ring-1 focus:ring-brand-coral focus:border-brand-coral outline-none appearance-none transition-colors cursor-pointer"
                                                                                    >
                                                                                        <option value="">{ownersUnavailable ? 'Equipe indisponível' : 'Selecione...'}</option>
                                                                                    {step.responsible_id && !appUsers.some(u=>u.id===step.responsible_id) &&
                                                                                        <option value={step.responsible_id}>Responsável fora da lista</option>}
                                                                                        {appUsers.map(u => (
                                                                                            <option key={u.id} value={u.id}>{u.full_name || u.email || 'Usuário Sem Nome'}</option>
                                                                                        ))}
                                                                                    </select>
                                                                                    <User className="absolute left-3 top-3 text-slate-500 w-4 h-4 pointer-events-none" />
                                                                                </div>
                                                                            </div>
                                                                        </div>

                                                                        {/* Planning Specific Layout */}
                                                                        {step.step_key === 'planning' ? (
                                                                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                                                                                {/* Left Column: Checklist */}
                                                                                <div className="flex flex-col h-full">
                                                                                    <div className="flex items-center justify-between mb-4">
                                                                                        <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">Checklist de Atividades</label>
                                                                                        <span className="text-[10px] font-bold text-brand-coral">{progress}% Concluído</span>
                                                                                    </div>

                                                                                    {/* Progress Bar */}
                                                                                    <div className="w-full h-2 bg-slate-200 dark:bg-neutral-700 rounded-full mb-6 overflow-hidden">
                                                                                        <div
                                                                                            className="h-full bg-brand-coral transition-all duration-500 ease-out"
                                                                                            style={{ width: `${progress}%` }}
                                                                                        ></div>
                                                                                    </div>

                                                                                    <div className="grid grid-cols-1 gap-3">
                                                                                        {currentPlanningChecklist.map((item) => {
                                                                                            const isChecked = step.checklist_data?.[item] || false;
                                                                                            return (
                                                                                                <label key={item} className={`flex items-center gap-4 p-3 rounded-xl cursor-pointer transition-all border
                                                                                                    ${isChecked
                                                                                                        ? 'bg-brand-coral/10 border-brand-coral/30'
                                                                                                        : 'bg-white dark:bg-neutral-800 border-slate-200 dark:border-neutral-700 hover:border-slate-500'}`}>
                                                                                                    <div className="relative flex items-center justify-center">
                                                                                                        <input
                                                                                                            type="checkbox"
                                                                                                            checked={isChecked}
                                                                                                            disabled={stepBusy || !isActive}
                                                                                                            onChange={() => handleToggleChecklist(step.id, item, step.checklist_data)}
                                                                                                            className="appearance-none w-5 h-5 rounded border-2 border-slate-500 checked:bg-brand-coral checked:border-brand-coral transition-all cursor-pointer"
                                                                                                        />
                                                                                                        {isChecked && <CheckCircle size={12} className="absolute text-white pointer-events-none" />}
                                                                                                    </div>
                                                                                                    <span className={`text-sm ${isChecked ? 'text-neutral-900 dark:text-white font-semibold' : 'text-slate-600 dark:text-slate-400'}`}>
                                                                                                        {item}
                                                                                                    </span>
                                                                                                </label>
                                                                                            );
                                                                                        })}
                                                                                    </div>
                                                                                </div>

                                                                                {/* Right Column: Observations */}
                                                                                <div className="flex flex-col h-full">
                                                                                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-4 tracking-wider">Observações</label>
                                                                                    <textarea
                                                                                        rows={12}
                                                                                        value={drafts[step.id] ?? step.observations ?? ''}
                                                                                        onChange={e => { const text=e.target.value; setDrafts(prev=>({...prev,[step.id]:text})); }}
                                                                                        disabled={stepBusy || (!isActive && !isCompleted)}
                                                                                        placeholder="Adicione notas estratégicas..."
                                                                                        className="flex-1 w-full text-sm p-4 rounded-xl border border-slate-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-slate-800 dark:text-slate-200 focus:ring-1 focus:ring-brand-coral outline-none resize-none placeholder:text-slate-600"
                                                                                    />
                                                                                </div>
                                                                            </div>
                                                                        ) : step.step_key === 'creatives' ? (
                                                                            /* Creatives Layout - Same pattern as Planning */
                                                                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                                                                                {/* Left Column: Checklist */}
                                                                                <div className="flex flex-col h-full">
                                                                                    <div className="flex items-center justify-between mb-4">
                                                                                        <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">Checklist de Atividades</label>
                                                                                        <span className="text-[10px] font-bold text-brand-coral">{creativesProgress}% Concluído</span>
                                                                                    </div>

                                                                                    {/* Progress Bar */}
                                                                                    <div className="w-full h-2 bg-slate-200 dark:bg-neutral-700 rounded-full mb-6 overflow-hidden">
                                                                                        <div
                                                                                            className="h-full bg-brand-coral transition-all duration-500 ease-out"
                                                                                            style={{ width: `${creativesProgress}%` }}
                                                                                        ></div>
                                                                                    </div>

                                                                                    <div className="grid grid-cols-1 gap-3">
                                                                                        {CREATIVES_CHECKLIST_ITEMS.map((item) => {
                                                                                            const isChecked = step.checklist_data?.[item] || false;
                                                                                            return (
                                                                                                <label key={item} className={`flex items-center gap-4 p-3 rounded-xl cursor-pointer transition-all border
                                                                                                    ${isChecked
                                                                                                        ? 'bg-brand-coral/10 border-brand-coral/30'
                                                                                                        : 'bg-white dark:bg-neutral-800 border-slate-200 dark:border-neutral-700 hover:border-slate-500'}`}>
                                                                                                    <div className="relative flex items-center justify-center">
                                                                                                        <input
                                                                                                            type="checkbox"
                                                                                                            checked={isChecked}
                                                                                                            disabled={stepBusy || !isActive}
                                                                                                            onChange={() => handleToggleChecklist(step.id, item, step.checklist_data)}
                                                                                                            className="appearance-none w-5 h-5 rounded border-2 border-slate-500 checked:bg-brand-coral checked:border-brand-coral transition-all cursor-pointer"
                                                                                                        />
                                                                                                        {isChecked && <CheckCircle size={12} className="absolute text-white pointer-events-none" />}
                                                                                                    </div>
                                                                                                    <span className={`text-sm ${isChecked ? 'text-neutral-900 dark:text-white font-semibold' : 'text-slate-600 dark:text-slate-400'}`}>
                                                                                                        {item}
                                                                                                    </span>
                                                                                                </label>
                                                                                            );
                                                                                        })}
                                                                                    </div>
                                                                                </div>

                                                                                {/* Right Column: Observations */}
                                                                                <div className="flex flex-col h-full">
                                                                                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-4 tracking-wider">Observações</label>
                                                                                    <textarea
                                                                                        rows={12}
                                                                                        value={drafts[step.id] ?? step.observations ?? ''}
                                                                                        onChange={e => { const text=e.target.value; setDrafts(prev=>({...prev,[step.id]:text})); }}
                                                                                        disabled={stepBusy || (!isActive && !isCompleted)}
                                                                                        placeholder="Adicione notas estratégicas..."
                                                                                        className="flex-1 w-full text-sm p-4 rounded-xl border border-slate-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-slate-800 dark:text-slate-200 focus:ring-1 focus:ring-brand-coral outline-none resize-none placeholder:text-slate-600"
                                                                                    />
                                                                                </div>
                                                                            </div>
                                                                        ) : step.step_key === 'execution' ? (
                                                                            /* Execution Layout - Same pattern as Planning */
                                                                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                                                                                {/* Left Column: Checklist */}
                                                                                <div className="flex flex-col h-full">
                                                                                    <div className="flex items-center justify-between mb-4">
                                                                                        <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">Checklist de Atividades</label>
                                                                                        <span className="text-[10px] font-bold text-brand-coral">{executionProgress}% Concluído</span>
                                                                                    </div>

                                                                                    {/* Progress Bar */}
                                                                                    <div className="w-full h-2 bg-slate-200 dark:bg-neutral-700 rounded-full mb-6 overflow-hidden">
                                                                                        <div
                                                                                            className="h-full bg-brand-coral transition-all duration-500 ease-out"
                                                                                            style={{ width: `${executionProgress}%` }}
                                                                                        ></div>
                                                                                    </div>

                                                                                    <div className="grid grid-cols-1 gap-3">
                                                                                        {EXECUTION_CHECKLIST_ITEMS.map((item) => {
                                                                                            const isChecked = step.checklist_data?.[item] || false;
                                                                                            return (
                                                                                                <label key={item} className={`flex items-center gap-4 p-3 rounded-xl cursor-pointer transition-all border
                                                                                                    ${isChecked
                                                                                                        ? 'bg-brand-coral/10 border-brand-coral/30'
                                                                                                        : 'bg-white dark:bg-neutral-800 border-slate-200 dark:border-neutral-700 hover:border-slate-500'}`}>
                                                                                                    <div className="relative flex items-center justify-center">
                                                                                                        <input
                                                                                                            type="checkbox"
                                                                                                            checked={isChecked}
                                                                                                            disabled={stepBusy || !isActive}
                                                                                                            onChange={() => handleToggleChecklist(step.id, item, step.checklist_data)}
                                                                                                            className="appearance-none w-5 h-5 rounded border-2 border-slate-500 checked:bg-brand-coral checked:border-brand-coral transition-all cursor-pointer"
                                                                                                        />
                                                                                                        {isChecked && <CheckCircle size={12} className="absolute text-white pointer-events-none" />}
                                                                                                    </div>
                                                                                                    <span className={`text-sm ${isChecked ? 'text-neutral-900 dark:text-white font-semibold' : 'text-slate-600 dark:text-slate-400'}`}>
                                                                                                        {item}
                                                                                                    </span>
                                                                                                </label>
                                                                                            );
                                                                                        })}
                                                                                    </div>
                                                                                </div>

                                                                                {/* Right Column: Observations */}
                                                                                <div className="flex flex-col h-full">
                                                                                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-4 tracking-wider">Observações</label>
                                                                                    <textarea
                                                                                        rows={12}
                                                                                        value={drafts[step.id] ?? step.observations ?? ''}
                                                                                        onChange={e => { const text=e.target.value; setDrafts(prev=>({...prev,[step.id]:text})); }}
                                                                                        disabled={stepBusy || (!isActive && !isCompleted)}
                                                                                        placeholder="Adicione notas estratégicas..."
                                                                                        className="flex-1 w-full text-sm p-4 rounded-xl border border-slate-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-slate-800 dark:text-slate-200 focus:ring-1 focus:ring-brand-coral outline-none resize-none placeholder:text-slate-600"
                                                                                    />
                                                                                </div>
                                                                            </div>
                                                                        ) : step.step_key === 'optimization' ? (
                                                                            /* Optimization Layout - Same pattern as Planning */
                                                                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                                                                                {/* Left Column: Checklist */}
                                                                                <div className="flex flex-col h-full">
                                                                                    <div className="flex items-center justify-between mb-4">
                                                                                        <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider">Checklist de Atividades</label>
                                                                                        <span className="text-[10px] font-bold text-brand-coral">{optimizationProgress}% Concluído</span>
                                                                                    </div>

                                                                                    {/* Progress Bar */}
                                                                                    <div className="w-full h-2 bg-slate-200 dark:bg-neutral-700 rounded-full mb-6 overflow-hidden">
                                                                                        <div
                                                                                            className="h-full bg-brand-coral transition-all duration-500 ease-out"
                                                                                            style={{ width: `${optimizationProgress}%` }}
                                                                                        ></div>
                                                                                    </div>

                                                                                    <div className="grid grid-cols-1 gap-3">
                                                                                        {OPTIMIZATION_CHECKLIST_ITEMS.map((item) => {
                                                                                            const isChecked = step.checklist_data?.[item] || false;
                                                                                            return (
                                                                                                <label key={item} className={`flex items-center gap-4 p-3 rounded-xl cursor-pointer transition-all border
                                                                                                    ${isChecked
                                                                                                        ? 'bg-brand-coral/10 border-brand-coral/30'
                                                                                                        : 'bg-white dark:bg-neutral-800 border-slate-200 dark:border-neutral-700 hover:border-slate-500'}`}>
                                                                                                    <div className="relative flex items-center justify-center">
                                                                                                        <input
                                                                                                            type="checkbox"
                                                                                                            checked={isChecked}
                                                                                                            disabled={stepBusy || !isActive}
                                                                                                            onChange={() => handleToggleChecklist(step.id, item, step.checklist_data)}
                                                                                                            className="appearance-none w-5 h-5 rounded border-2 border-slate-500 checked:bg-brand-coral checked:border-brand-coral transition-all cursor-pointer"
                                                                                                        />
                                                                                                        {isChecked && <CheckCircle size={12} className="absolute text-white pointer-events-none" />}
                                                                                                    </div>
                                                                                                    <span className={`text-sm ${isChecked ? 'text-neutral-900 dark:text-white font-semibold' : 'text-slate-600 dark:text-slate-400'}`}>
                                                                                                        {item}
                                                                                                    </span>
                                                                                                </label>
                                                                                            );
                                                                                        })}
                                                                                    </div>
                                                                                </div>

                                                                                {/* Right Column: Observations */}
                                                                                <div className="flex flex-col h-full">
                                                                                    <label className="block text-[10px] font-bold text-slate-500 uppercase mb-4 tracking-wider">Observações</label>
                                                                                    <textarea
                                                                                        rows={12}
                                                                                        value={drafts[step.id] ?? step.observations ?? ''}
                                                                                        onChange={e => { const text=e.target.value; setDrafts(prev=>({...prev,[step.id]:text})); }}
                                                                                        disabled={stepBusy || (!isActive && !isCompleted)}
                                                                                        placeholder="Adicione notas estratégicas..."
                                                                                        className="flex-1 w-full text-sm p-4 rounded-xl border border-slate-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-slate-800 dark:text-slate-200 focus:ring-1 focus:ring-brand-coral outline-none resize-none placeholder:text-slate-600"
                                                                                    />
                                                                                </div>
                                                                            </div>
                                                                        ) : (
                                                                            /* Standard View for other steps */
                                                                            <div>
                                                                                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-3 tracking-wider">Observações</label>
                                                                                <textarea
                                                                                    rows={4}
                                                                                    value={drafts[step.id] ?? step.observations ?? ''}
                                                                                    onChange={e => { const text=e.target.value; setDrafts(prev=>({...prev,[step.id]:text})); }}
                                                                                    disabled={stepBusy || (!isActive && !isCompleted)}
                                                                                    placeholder="Adicione notas sobre esta etapa..."
                                                                                    className="w-full text-sm p-4 rounded-xl border border-slate-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-slate-800 dark:text-slate-200 focus:ring-1 focus:ring-brand-coral outline-none resize-none placeholder:text-slate-600"
                                                                                />
                                                                            </div>
                                                                        )}

                                                                        {drafts[step.id] !== undefined && <div className="flex items-center gap-2 mt-3">
                                                                                <button className="c4-primary" disabled={stepBusy} onClick={()=>void saveStep(step.id,{observations:drafts[step.id]})}>Salvar observações</button>
                                                                                <button className="c4-secondary" disabled={stepBusy} onClick={()=>discardDraft(step.id)}>Descartar alterações</button>
                                                                            </div>}
                                                                            {/* Footer Actions - Corporate Style */}
                                                                        <div className="flex flex-wrap gap-3 items-center justify-between mt-8 pt-6 border-t border-slate-200 dark:border-neutral-800/50">
                                                                            <div>
                                                                                <button
                                                                                    onClick={(e) => {
                                                                                        e.stopPropagation();
                                                                                        if (!trafficProject) return;
                                                                                        setTaskContext({ campaignName: campaign.name || '', stepLabel: config.label, deliveryId:trafficProject.id, campaignId:campaign.id, stepId:step.id });
                                                                                        setShowTaskModal(true);
                                                                                    }}
                                                                                    className="flex items-center gap-2 px-4 py-2 text-slate-600 dark:text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors text-xs font-bold uppercase tracking-wider"
                                                                                >
                                                                                    <Plus size={16} />
                                                                                    Nova Tarefa
                                                                                </button>
                                                                            </div>

                                                                            <div className="flex gap-3">
                                                                                {isCompleted && !timelineSteps[campaign.id].some(other=>other.order_index>step.order_index && other.status==='completed') && (
                                                                                    <button disabled={stepBusy}
                                                                                        onClick={(e) => {
                                                                                            e.stopPropagation();
                                                                                            void handleUndoStep(step);
                                                                                        }}
                                                                                        className="px-6 py-2.5 border border-slate-600 text-slate-600 dark:text-slate-400 rounded-xl font-bold text-sm hover:bg-slate-800 hover:text-white transition-colors"
                                                                                    >
                                                                                        Reabrir Etapa
                                                                                    </button>
                                                                                )}

                                                                                {isActive && step.step_key !== 'finalization' && (
                                                                                    <button
                                                                                        onClick={(e) => {
                                                                                            e.stopPropagation();
                                                                                            void handleCompleteStep(step);
                                                                                        }}
                                                                                        className="flex items-center gap-2 px-8 py-2.5 bg-emerald-600 text-white rounded-xl font-bold text-sm hover:bg-emerald-500 transition-all shadow-lg shadow-emerald-900/20 transform hover:-translate-y-0.5"
                                                                                    >
                                                                                        <CheckCircle size={16} />
                                                                                        Concluir Etapa
                                                                                    </button>
                                                                                )}

                                                                                {isActive && step.step_key === 'finalization' && (
                                                                                    <button
                                                                                        onClick={(e) => {
                                                                                            e.stopPropagation();
                                                                                            if (confirm('Tem certeza que deseja concluir este projeto? A campanha será marcada como finalizada.')) {
                                                                                                void handleCompleteStep(step);
                                                                                            }
                                                                                        }}
                                                                                        className="c4-primary"
                                                                                    >
                                                                                        <Flag size={16} />
                                                                                        Concluir Projeto
                                                                                    </button>
                                                                                )}
                                                                            </div>
                                                                        </div>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        );
                                                    })}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>


            {/* New Campaign Modal */}
            {showCampaignModal && (
                <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
                    <div className="bg-white dark:bg-slate-800 rounded-3xl p-8 max-w-lg w-full shadow-2xl animate-in zoom-in duration-300">
                        <h3 className="text-2xl font-bold text-slate-900 dark:text-white mb-6">Nova Campanha</h3>

                        <div className="mb-6">
                            <label className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2">
                                Nome da Campanha <span className="text-red-500">*</span>
                            </label>
                            <input
                                type="text"
                                value={newCampaignName}
                                onChange={(e) => setNewCampaignName(e.target.value)}
                                placeholder="Ex: Black Friday 2026 - Captação"
                                className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-600 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white focus:ring-2 focus:ring-brand-coral outline-none transition-all"
                                autoFocus
                            />
                        </div>

                        <p className="text-slate-500 mb-4 font-medium">Selecione a Plataforma</p>

                        <div className="grid grid-cols-2 gap-4 mb-8">
                            {[
                                { id: 'google_ads', label: 'Google Ads', color: 'bg-blue-50 hover:border-blue-500 text-blue-700' },
                                { id: 'meta_ads', label: 'Meta Ads', color: 'bg-indigo-50 hover:border-indigo-500 text-indigo-700' },
                                { id: 'linkedin_ads', label: 'LinkedIn Ads', color: 'bg-sky-50 hover:border-sky-500 text-sky-700' },
                                { id: 'tiktok_ads', label: 'TikTok Ads', color: 'bg-pink-50 hover:border-pink-500 text-pink-700' }
                            ].map(opt => (
                                <button
                                    key={opt.id}
                                    onClick={() => setNewCampaignPlatform(opt.id as any)}
                                    className={`p-4 rounded-xl border-2 transition-all font-bold ${newCampaignPlatform === opt.id
                                        ? 'border-brand-coral ring-1 ring-brand-coral'
                                        : 'border-transparent'
                                        } ${opt.color}`}
                                >
                                    {opt.label}
                                </button>
                            ))}
                        </div>

                        <div className="flex gap-3">
                            <button
                                onClick={() => {
                                    setShowCampaignModal(false);
                                    setNewCampaignName('');
                                }}
                                className="flex-1 py-3 font-bold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-700 rounded-xl transition-colors"
                            >
                                Cancelar
                            </button>
                            <button
                                onClick={handleCreateCampaign}
                                disabled={!isOnboardingComplete || isCreating || !newCampaignName.trim()}
                                className="w-full py-3 bg-brand-coral text-white rounded-xl font-bold hover:bg-red-500 shadow-lg shadow-brand-coral/20 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                            >
                                {isCreating ? (
                                    <>
                                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                                        Criando...
                                    </>
                                ) : (
                                    <>
                                        <Plus size={20} />
                                        Criar Campanha
                                    </>
                                )}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Survey Modal */}
            <SurveyAnswersModal
                isOpen={showSurveyModal}
                onClose={() => setShowSurveyModal(false)}
                surveyData={trafficProject?.survey_data || {}}
                isCompleted={trafficProject?.survey_status === 'completed'}
                onValidate={() => handleUpdateStatus('survey_status', 'completed')}
                onReopen={() => handleUpdateStatus('survey_status', 'pending')}
            />

            {/* Access Modal */}
            <AccessAnswersModal
                isOpen={showAccessModal}
                onClose={() => setShowAccessModal(false)}
                accessData={trafficProject?.access_data || {}}
                isCompleted={trafficProject?.account_setup_status === 'completed'}
                onValidate={() => handleUpdateStatus('account_setup_status', 'completed')}
                onReopen={() => handleUpdateStatus('account_setup_status', 'pending')}
                projectId={trafficProject?.id}
            />
            {/* Task Modal */}
            <TaskModal
                isOpen={showTaskModal}
                onClose={() => {
                    setShowTaskModal(false);
                    setTaskContext(null);
                }}
                trafficOrigin={taskContext ? {deliveryId:taskContext.deliveryId,campaignId:taskContext.campaignId,stepId:taskContext.stepId} : undefined}
                projectId={Number(id)}
                projectName={taskContext ? `[Tráfego] ${taskContext.campaignName} - ${taskContext.stepLabel}` : companyName}
                onSave={() => {
                    alert('Tarefa criada com sucesso! Ela já está disponível no Kanban do projeto.');
                }}
            />
        </div>
    );
};

export default TrafficManagement;
