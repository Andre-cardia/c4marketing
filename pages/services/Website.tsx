import { ProjectQueueLink, ProjectService } from '../../components/projects/ProjectQueue';
import { DeliveryCard } from '../../components/projects/DeliveryCard';
import { setReviewedStatus, CopyFormLink } from '../../modules/externalForms/public';
import React, { useEffect, useState } from 'react';
import { useSearchParams, useParams } from 'react-router-dom';
import PageHeading from '../../components/PageHeading';
import { ArrowLeft, Globe, Send, CheckCircle, Settings, Users, Plus, Edit, Eye, MessageSquare, Trash2, PenTool, LayoutTemplate, Share2, Activity } from 'lucide-react';
import { specializedProject, createWebsite, changeWebsite, listWebsites } from '../../modules/operacao/public';
import SurveyAnswersModal from './website/SurveyAnswersModal';
import AccessGuideModal from '../../components/AccessGuideModal';


interface WebsiteProject {
    id: string;
    acceptance_id: string;
    survey_version: number;
    access_version: number;
    survey_status: 'pending' | 'completed';
    account_setup_status: 'pending' | 'completed';
    briefing_status: 'pending' | 'completed';
    survey_data?: any;
    access_guide_data?: any;
}

interface Website {
    id: string;
    name: string;
    status: 'content_received' | 'design' | 'approval' | 'adjustments' | 'delivered';
    created_at: string;
}

const WebsiteManagement: React.FC = () => {
    const { id } = useParams<{ id: string }>();
    const [params] = useSearchParams();
    const delivery = params.get('delivery');
    return <ProjectService><ServiceWorkspace key={id + ':' + delivery} id={id || ''} delivery={delivery} /></ProjectService>;
};

const ServiceWorkspace = ({ id, delivery }: { id: string; delivery: string | null }) => {
    const [unavailable, setUnavailable] = useState(false);
    const [validation, setValidation] = useState<'idle' | 'saving' | 'failed'>('idle');
    const [companyName, setCompanyName] = useState<string>('');
    const [webProject, setWebProject] = useState<WebsiteProject | null>(null);
    const [websites, setWebsites] = useState<Website[]>([]);
    const [loading, setLoading] = useState(true);
    const [showSurveyModal, setShowSurveyModal] = useState(false);
    const [showAccessGuideModal, setShowAccessGuideModal] = useState(false);

    const [pending, setPending] = useState(false);
    const [writeError,setWriteError] = useState('');
    const generation = React.useRef(0);
    const loadProjectData = async () => {
        const seq = ++generation.current;
        setLoading(true);
        setWriteError('');
        setUnavailable(false);
        setPending(false);
        try {
            const result = await specializedProject(id, delivery, 'website');
            if (seq !== generation.current) return false;
            if (result.state === 'unavailable') throw new Error();
            if (result.state === 'pending') { setPending(true); return false; }
            setCompanyName(result.company);
            const sites = await listWebsites(result.project.id);
            if (seq !== generation.current) return false;
            setWebProject(result.project);
            setWebsites(sites);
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

    const handleOpenAccessGuideModal = async () => {
        if (!await loadProjectData()) return;
        setShowAccessGuideModal(true);
    };

    const handleUpdateStatus = async (field: 'survey_status' | 'account_setup_status' | 'briefing_status', value: 'completed' | 'pending') => {
        if (!webProject || validation !== 'idle') return;
        setValidation('saving');
        setShowSurveyModal(false);
        setShowAccessGuideModal(false);
        try {
            const confirmed = await setReviewedStatus('website_projects', webProject, id, field, value);
            setWebProject(prev => prev && { ...prev, ...confirmed });
            setValidation('idle');
        } catch {
            setValidation('failed');
        }
    };

    const handleCreateWebsite = async () => {
        if (!webProject) return;

        const pageName = prompt("Nome do Novo Site (ex: Site Institucional):");
        if (!pageName) return;

        try {
            const site = await createWebsite(webProject.id,pageName.trim());
            setWebsites(old => [site,...old]);
        } catch { setWriteError('Não foi possível confirmar a criação do site.'); }
    };

    const change = async (pageId:string,status?:Website['status']) => {
        const page = websites.find(w => w.id===pageId);
        if (!webProject || !page) return;
        try {
            await changeWebsite(webProject.id,page,status);
            setWebsites(old => status ? old.map(w => w.id===pageId ? {...w,status} : w) : old.filter(w => w.id!==pageId));
        } catch { setWriteError('Alteração do site não confirmada.'); }
    };
    const handleUpdatePageStatus = change;
    const handleDeletePage = (id:string) => {
        if (confirm('Tem certeza que deseja apagar este site?')) void change(id);
    };

    const STATUS_FLOW = [
        { id: 'content_received', label: 'Recebimento de Conteúdos', icon: File },
        { id: 'design', label: 'Design e Template', icon: LayoutTemplate },
        { id: 'approval', label: 'Aprovação', icon: MessageSquare },
        { id: 'adjustments', label: 'Ajustes', icon: Settings },
        { id: 'delivered', label: 'Entrega', icon: CheckCircle }
    ];

    // Helper to get status index
    const getStatusIndex = (status: string) => STATUS_FLOW.findIndex(s => s.id === status);

    const isSetupComplete = webProject?.account_setup_status === 'completed' && webProject?.briefing_status === 'completed';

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
                title="Sites" description={companyName}>
                <button className="c4-primary" onClick={handleCreateWebsite}>
                    <Plus size={17} />Novo site
                </button>
            </PageHeading>
            {writeError && <p role="alert">{writeError}{' '}<button className="underline" onClick={loadProjectData}>Consultar versão atual</button></p>}
            <DeliveryCard contract={id} service="website" delivery={webProject?.id ?? delivery}/>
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
                                <CopyFormLink form="website-survey" project={webProject} acceptanceId={id} />

                                <div className="pt-4 border-t border-slate-200 dark:border-neutral-700">
                                    <div className="flex items-center justify-between mb-3">
                                        <span className="text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">STATUS</span>
                                        {webProject?.survey_status === 'completed' ? (
                                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-emerald-700 dark:text-emerald-400 bg-emerald-400/10 text-xs font-bold border border-emerald-400/20">
                                                <CheckCircle size={12} /> Validado
                                            </span>
                                        ) : (
                                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-amber-700 dark:text-amber-400 bg-amber-400/10 text-xs font-bold border border-amber-400/20">
                                                Pendente
                                            </span>
                                        )}
                                    </div>

                                    {webProject?.survey_data ? (
                                        <div className="flex flex-col gap-2">
                                            <button
                                                onClick={handleOpenSurveyModal}
                                                className="w-full py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-brand-coral bg-transparent border border-slate-200 dark:border-neutral-700 hover:border-brand-coral rounded-lg transition-colors"
                                            >
                                                Ver Respostas Recebidas
                                            </button>

                                            {webProject.survey_status !== 'completed' ? (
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
                                <CopyFormLink form="website-access" project={webProject} acceptanceId={id} />

                                <div className="pt-4 border-t border-slate-200 dark:border-neutral-700">
                                    <div className="flex items-center justify-between mb-3">
                                        <span className="text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">STATUS</span>
                                        {webProject?.account_setup_status === 'completed' ? (
                                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-emerald-700 dark:text-emerald-400 bg-emerald-400/10 text-xs font-bold border border-emerald-400/20">
                                                <CheckCircle size={12} /> Validado
                                            </span>
                                        ) : (
                                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-amber-700 dark:text-amber-400 bg-amber-400/10 text-xs font-bold border border-amber-400/20">
                                                Pendente
                                            </span>
                                        )}
                                    </div>

                                    {webProject?.access_guide_data ? (
                                        <div className="flex flex-col gap-2">
                                            <button
                                                onClick={handleOpenAccessGuideModal}
                                                className="w-full py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-brand-coral bg-transparent border border-slate-200 dark:border-neutral-700 hover:border-brand-coral rounded-lg transition-colors"
                                            >
                                                Ver Respostas Recebidas
                                            </button>

                                            {webProject.account_setup_status !== 'completed' ? (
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
                                    ) : (
                                        <p className="text-xs text-center text-slate-600 dark:text-slate-400 py-2">
                                            Aguardando dados de acesso...
                                        </p>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* 3. Briefing Meeting */}
                    <div className="c4-panel p-5 xl:p-7 flex flex-col">
                        <div className="flex-1">
                            <div className="flex items-center gap-3 mb-4">
                                <div className="c4-service-icon">
                                    <Users className="w-5 h-5" />
                                </div>
                                <h3 className="text-lg">Reunião de Briefing</h3>
                            </div>
                            {webProject?.briefing_status === 'completed' ? (
                                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded text-emerald-700 dark:text-emerald-400 bg-emerald-400/10 text-xs font-bold border border-emerald-400/20">
                                    <CheckCircle size={14} /> Briefing Realizado
                                </span>
                            ) : (
                                <p className="text-sm text-slate-600 dark:text-slate-400 mb-6 leading-relaxed">
                                    Alinhe as expectativas e o design do site.
                                </p>
                            )}
                        </div>

                        <div>
                            {webProject?.briefing_status !== 'completed' ? (
                                <button
                                    onClick={() => handleUpdateStatus('briefing_status', 'completed')}
                                    className="c4-secondary w-full"
                                >
                                    Confirmar Reunião
                                </button>
                            ) : (
                                <button
                                    onClick={() => handleUpdateStatus('briefing_status', 'pending')}
                                    className="flex items-center justify-center gap-1 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-400 transition-colors mt-2 w-full"
                                >
                                    <ArrowLeft size={10} /> Reabrir Briefing
                                </button>
                            )}
                        </div>
                    </div>

            </div>

                <div className="space-y-8">
                    <div className="flex items-center gap-3 mb-6">
                        <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Sites em Produção</h2>
                    </div>

                    {websites.map(page => (
                        <div key={page.id} className="c4-panel">
                            {/* Page Header */}
                            <div className="px-6 py-4 border-b border-slate-200 dark:border-neutral-800 flex flex-wrap gap-3 items-center justify-between bg-slate-50 dark:bg-neutral-800/50">
                                <div className="flex items-center gap-3">
                                    <span className="p-2 bg-cyan-500/10 text-cyan-400 rounded-lg border border-cyan-500/20">
                                        <Globe size={20} />
                                    </span>
                                    <h3 className="text-lg">{page.name}</h3>
                                </div>
                                <div className="flex items-center gap-3">
                                    <span className="text-xs font-mono text-slate-500">{new Date(page.created_at).toLocaleDateString()}</span>
                                    <button
                                        onClick={() => handleDeletePage(page.id)}
                                        className="p-2 text-slate-500 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors"
                                        title="Apagar Site"
                                    >
                                        <Trash2 size={18} />
                                    </button>
                                </div>
                            </div>

                            {/* Status Flow */}
                            <div className="p-6">
                                <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
                                    {STATUS_FLOW.map((step, idx) => {
                                        const currentIndex = getStatusIndex(page.status);
                                        const isCompleted = idx <= currentIndex;
                                        const isCurrent = idx === currentIndex;
                                        const isNext = idx === currentIndex + 1;

                                        return (
                                            <button
                                                key={step.id}
                                                disabled={!isNext && !isCompleted}
                                                onClick={() => {
                                                    if (isNext || (isCompleted && idx !== currentIndex)) {
                                                        handleUpdatePageStatus(page.id, step.id as any);
                                                    }
                                                }}
                                                className={`flex flex-col items-center justify-center p-4 rounded-xl border transition-all group relative overflow-hidden
                                                    ${isCurrent
                                                        ? 'border-brand-coral/50 bg-brand-coral/10'
                                                        : isCompleted
                                                            ? 'border-emerald-500/20 bg-emerald-500/5'
                                                            : 'border-slate-200 dark:border-neutral-800 bg-slate-50 dark:bg-neutral-950/50 cursor-default'
                                                    }
                                                    ${isNext ? 'hover:border-brand-coral hover:bg-slate-800 hover:text-brand-coral cursor-pointer border-dashed hover:shadow-md' : ''}
                                                `}
                                            >
                                                <div className={`mb-3 transition-transform group-hover:scale-110 
                                                    ${isCurrent ? 'text-brand-coral' : isCompleted ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500'}
                                                `}>
                                                    <step.icon size={28} />
                                                </div>
                                                <span className={`text-sm font-bold text-center
                                                    ${isCurrent ? 'text-brand-coral' : isCompleted ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500'}
                                                `}>
                                                    {step.label}
                                                </span>

                                                {isCurrent && <div className="absolute bottom-0 left-0 w-full h-1 bg-brand-coral"></div>}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>
                    ))}

                    {websites.length === 0 && (
                        <div className="text-center py-16 c4-panel">
                            <p className="text-slate-500 mb-4">Nenhum Site criado.</p>
                            <p className="text-slate-600 dark:text-slate-400 text-sm">Clique em "Novo Web Site" acima para começar.</p>
                        </div>
                    )}
                </div>


            {/* Survey Modal */}
            <SurveyAnswersModal
                isOpen={showSurveyModal}
                onClose={() => setShowSurveyModal(false)}
                surveyData={webProject?.survey_data || {}}
                isCompleted={webProject?.survey_status === 'completed'}
                onValidate={() => handleUpdateStatus('survey_status', 'completed')}
                onReopen={() => handleUpdateStatus('survey_status', 'pending')}
            />

            {/* Access Guide Modal */}
            <AccessGuideModal
                isOpen={showAccessGuideModal}
                onClose={() => setShowAccessGuideModal(false)}
                data={webProject?.access_guide_data || {}}
            />
        </div>
    );
};

// Simple Icon Placeholders
const File = (props: any) => <svg {...props} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" /><polyline points="14 2 14 8 20 8" /></svg>;

export default WebsiteManagement;
