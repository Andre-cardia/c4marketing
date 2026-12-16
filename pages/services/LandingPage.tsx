import { ProjectQueueLink, ProjectService } from '../../components/projects/ProjectQueue';
import { DeliveryCard } from '../../components/projects/DeliveryCard';
import { CopyFormLink } from '../../modules/externalForms/public';
import React, { useEffect, useState } from 'react';
import { useSearchParams, useParams } from 'react-router-dom';
import PageHeading from '../../components/PageHeading';
import { ArrowLeft, Layout, Send, CheckCircle, Settings, Users, Plus, Edit, Eye, MessageSquare, Trash2, PenTool, LayoutTemplate, Share2, Activity } from 'lucide-react';
import { loadLandingProject, createLandingPage, updateLandingPage, setLandingStage,
    type LandingPage, type LandingStageField } from '../../modules/operacao/public';
import SurveyAnswersModal from './lp/SurveyAnswersModal';
import AccessGuideModal from '../../components/AccessGuideModal';


const LandingPageManagement: React.FC = () => {
    const { id } = useParams<{ id: string }>();
    const [params] = useSearchParams();
    const delivery = params.get('delivery');
    return <ProjectService><LandingWorkspace key={id + ':' + delivery} id={id || ''} delivery={delivery} /></ProjectService>;
};

const LandingWorkspace = ({ id, delivery }: { id: string; delivery: string | null }) => {
    const [result, setResult] = useState<Awaited<ReturnType<typeof loadLandingProject>> | null>(null);
    const [loading, setLoading] = useState(true);
    const [failed, setFailed] = useState(false);
    const [saving, setSaving] = useState(false);
    const [writeError, setWriteError] = useState(false);
    const [showSurveyModal, setShowSurveyModal] = useState(false);
    const [showAccessGuideModal, setShowAccessGuideModal] = useState(false);
    const request = React.useRef(0);

    const reload = async () => {
        const current = ++request.current;
        setLoading(true);
        setFailed(false);
        setWriteError(false);
        try {
            const next = await loadLandingProject(id, delivery);
            if (current !== request.current) return false;
            setResult(next);
            return next.state === 'ready';
        } catch {
            if (current === request.current) setFailed(true);
            return false;
        } finally {
            if (current === request.current) setLoading(false);
        }
    };

    useEffect(() => {
        void reload();
        return () => { ++request.current; };
    }, [id]);

    if (loading) return <div role="status" className="py-24 text-center">Carregando...</div>;
    if (failed || result?.state !== 'ready') {
        return <div className="c4-service">
            <PageHeading section={<ProjectQueueLink />} title="Landing pages"
                description={!failed && result?.state === 'pending' ? result.company : ''} />
            <div className="c4-panel p-6 space-y-4">
                <p role={failed ? 'alert' : 'status'}>{failed ? 'Não foi possível consultar a entrega.'
                    : result?.state === 'pending' ? 'Preparando a entrega de Landing Page. Se a espera continuar, avise a gestão.'
                    : 'Esta entrega não está disponível entre os projetos ativos.'}</p>
                <button className="c4-secondary" onClick={reload}>Tentar novamente</button>
            </div>
        </div>;
    }

    const { company: companyName, project: lpProject, pages: landingPages } = result;
    const handleOpenSurveyModal = async () => { if (await reload()) setShowSurveyModal(true); };
    const handleOpenAccessGuideModal = async () => { if (await reload()) setShowAccessGuideModal(true); };

    const save = async (action: () => Promise<void>) => {
        if (saving || writeError) return;
        setSaving(true);
        setShowSurveyModal(false);
        setShowAccessGuideModal(false);
        try {
            await action();
            await reload();
        } catch {
            setWriteError(true);
        } finally {
            setSaving(false);
        }
    };
    const handleUpdateStatus = (field: LandingStageField, value: 'completed' | 'pending') =>
        save(() => setLandingStage(lpProject, field, value));
    const handleCreateLandingPage = () => {
        const name = prompt('Nome da nova landing page')?.trim();
        if (name) void save(() => createLandingPage(lpProject.id, name));
    };
    const handleUpdatePageStatus = (page: LandingPage, status: LandingPage['status']) =>
        save(() => updateLandingPage(lpProject.id, page, status));
    const handleDeletePage = (page: LandingPage) => {
        if (confirm('Apagar a página “' + page.name + '”?')) void save(() => updateLandingPage(lpProject.id, page));
    };

    const STATUS_FLOW = [
        { id: 'content_received', label: 'Recebimento de Conteúdos', icon: File },
        { id: 'design', label: 'Design e Template', icon: LayoutTemplate },
        { id: 'approval', label: 'Aprovação', icon: MessageSquare },
        { id: 'adjustments', label: 'Ajustes', icon: Settings },
        { id: 'delivered', label: 'Entrega', icon: CheckCircle }
    ] as const;

    // Helper to get status index
    const getStatusIndex = (status: string) => STATUS_FLOW.findIndex(s => s.id === status);

    const isSetupComplete = lpProject?.account_setup_status === 'completed' && lpProject?.briefing_status === 'completed';

    if (saving) return <div className="py-24 text-center" role="status">Salvando…</div>;
    if (writeError) return <div className="c4-panel p-6 space-y-4" role="alert">
        <p>Não foi possível confirmar a alteração. Confira a versão atual antes de tentar novamente.</p>
        <button className="c4-secondary" onClick={reload}>Consultar versão atual</button>
    </div>;

    return (
        <div className="c4-service">
            <PageHeading section={<ProjectQueueLink />}
                title="Landing pages" description={companyName}>
                <button className="c4-primary" onClick={handleCreateLandingPage}>
                    <Plus size={17} />Nova Landing Page
                </button>
            </PageHeading>
            <DeliveryCard contract={id} service="landing_page" delivery={result.project.id ?? delivery}/>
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
                                <CopyFormLink form="lp-survey" project={lpProject} acceptanceId={id} />

                                <div className="pt-4 border-t border-slate-200 dark:border-neutral-700">
                                    <div className="flex items-center justify-between mb-3">
                                        <span className="text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">STATUS</span>
                                        {lpProject?.survey_status === 'completed' ? (
                                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-emerald-700 dark:text-emerald-400 bg-emerald-400/10 text-xs font-bold border border-emerald-400/20">
                                                <CheckCircle size={12} /> Validado
                                            </span>
                                        ) : (
                                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-amber-700 dark:text-amber-400 bg-amber-400/10 text-xs font-bold border border-amber-400/20">
                                                Pendente
                                            </span>
                                        )}
                                    </div>

                                    {lpProject?.survey_data ? (
                                        <div className="flex flex-col gap-2">
                                            <button
                                                onClick={handleOpenSurveyModal}
                                                className="w-full py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-brand-coral bg-transparent border border-slate-200 dark:border-neutral-700 hover:border-brand-coral rounded-lg transition-colors"
                                            >
                                                Ver Respostas Recebidas
                                            </button>

                                            {lpProject.survey_status !== 'completed' ? (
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

                    {/* 2. Account Setup (Access Guide) */}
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
                                <CopyFormLink form="lp-access" project={lpProject} acceptanceId={id} />

                                <div className="pt-4 border-t border-slate-200 dark:border-neutral-700">
                                    <div className="flex items-center justify-between mb-3">
                                        <span className="text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">STATUS</span>
                                        {lpProject?.account_setup_status === 'completed' ? (
                                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-emerald-700 dark:text-emerald-400 bg-emerald-400/10 text-xs font-bold border border-emerald-400/20">
                                                <CheckCircle size={12} /> Validado
                                            </span>
                                        ) : (
                                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-amber-700 dark:text-amber-400 bg-amber-400/10 text-xs font-bold border border-amber-400/20">
                                                Pendente
                                            </span>
                                        )}
                                    </div>

                                    {lpProject?.access_guide_data ? (
                                        <div className="flex flex-col gap-2">
                                            <button
                                                onClick={handleOpenAccessGuideModal}
                                                className="w-full py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-brand-coral bg-transparent border border-slate-200 dark:border-neutral-700 hover:border-brand-coral rounded-lg transition-colors"
                                            >
                                                Ver Respostas Recebidas
                                            </button>

                                            {lpProject.account_setup_status !== 'completed' ? (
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
                            {lpProject?.briefing_status === 'completed' ? (
                                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded text-emerald-700 dark:text-emerald-400 bg-emerald-400/10 text-xs font-bold border border-emerald-400/20">
                                    <CheckCircle size={14} /> Briefing Realizado
                                </span>
                            ) : (
                                <p className="text-sm text-slate-600 dark:text-slate-400 mb-6 leading-relaxed">
                                    Alinhe as expectativas e o design da página.
                                </p>
                            )}
                        </div>

                        <div>
                            {lpProject?.briefing_status !== 'completed' ? (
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
                        <h2 className="text-2xl font-bold text-slate-900 dark:text-white">Páginas em Produção</h2>
                    </div>

                    {landingPages.map(page => (
                        <div key={page.id} className="c4-panel">
                            {/* Page Header */}
                            <div className="px-6 py-4 border-b border-slate-200 dark:border-neutral-800 flex flex-wrap gap-3 items-center justify-between bg-slate-50 dark:bg-neutral-800/50">
                                <div className="flex items-center gap-3">
                                    <span className="p-2 bg-green-500/10 text-green-400 rounded-lg border border-green-500/20">
                                        <Layout size={20} />
                                    </span>
                                    <h3 className="text-lg">{page.name}</h3>
                                </div>
                                <div className="flex items-center gap-3">
                                    <span className="text-xs font-mono text-slate-500">{new Date(page.created_at).toLocaleDateString()}</span>
                                    <button
                                        onClick={() => handleDeletePage(page)}
                                        className="p-2 text-slate-500 hover:text-red-400 hover:bg-red-500/10 rounded-lg transition-colors"
                                        title="Apagar Landing Page"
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
                                                        handleUpdatePageStatus(page, step.id);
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

                    {landingPages.length === 0 && (
                        <div className="text-center py-16 c4-panel">
                            <p className="text-slate-500 mb-4">Nenhuma Landing Page criada.</p>
                            <p className="text-slate-600 dark:text-slate-400 text-sm">Clique em "Nova Landing Page" acima para começar.</p>
                        </div>
                    )}
                </div>


            {/* Survey Modal */}
            <SurveyAnswersModal
                isOpen={showSurveyModal}
                onClose={() => setShowSurveyModal(false)}
                surveyData={lpProject?.survey_data || {}}
                isCompleted={lpProject?.survey_status === 'completed'}
                onValidate={() => handleUpdateStatus('survey_status', 'completed')}
                onReopen={() => handleUpdateStatus('survey_status', 'pending')}
            />

            {/* Access Guide Modal */}
            <AccessGuideModal
                isOpen={showAccessGuideModal}
                onClose={() => setShowAccessGuideModal(false)}
                data={lpProject?.access_guide_data || {}}
            />
        </div>
    );
};

// Simple Icon Placeholders to avoid missing imports if lucide-react doesn't have them all 
// But I imported them at top. If any fails, we can fallback.
const File = (props: any) => <svg {...props} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" /><polyline points="14 2 14 8 20 8" /></svg>;

export default LandingPageManagement;
