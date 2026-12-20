import PortalRequests from "../../components/PortalRequests";
import { accessPanel, accessPrimary, accessSecondary } from '../../components/AccessHelp';
import { DeliverySummary } from './components/DeliverySummary';
import { loadPortal, serviceLabel, type ProjectSummary } from '../../modules/operacao/public';
import { canAccess } from '../../lib/navigation';
import { ClientContracts, useClientContracts, SignedFiles } from '../../components/proposals/ContractSigning';
import React, { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useUserRole } from '../../lib/UserRoleContext';
import { useTheme } from '../../lib/ThemeContext';
import { LogOut, LayoutDashboard, RefreshCw, Eye, Menu, X, Sun, Moon } from 'lucide-react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { TrafficProjectView } from './components/TrafficProjectView';
import { LandingPageProjectView } from './components/LandingPageProjectView';
import { WebsiteProjectView } from './components/WebsiteProjectView';
import { getCompanyDisplayName } from '../../lib/utils';

const LOGO_URL = '/logo-c4-prancheta-7.png';

const ClientDashboard: React.FC = () => {
    const { acceptanceId } = useParams<{ acceptanceId?: string }>();
    const { email, fullName, userRole } = useUserRole();
    const { darkMode, setDarkMode } = useTheme();
    const navigate = useNavigate();
    const [search, setSearch] = useSearchParams();
    const selected = search.get('delivery');
    const selectDelivery = (id: string) => {
        const next = new URLSearchParams(search);
        if (id) next.set('delivery', id);
        else next.delete('delivery');
        setSearch(next,{replace:true});
        drawer.current?.close();
    };

    const isPreviewMode = !!acceptanceId && canAccess(userRole, '/client/preview/:acceptanceId');
    const documents = useClientContracts(!isPreviewMode && userRole === 'cliente');
    const drawer = useRef<HTMLDialogElement>(null);
    const [mobile, setMobile] = useState(() => !window.matchMedia('(min-width: 768px)').matches);
    useEffect(() => {
        const media = window.matchMedia('(min-width: 768px)');
        const resize = () => {
            drawer.current?.close();
            setMobile(!media.matches);
        };
        media.addEventListener('change', resize);
        return () => media.removeEventListener('change', resize);
    }, []);
    const [revision, setRevision] = useState(0);
    const scope = JSON.stringify([userRole, email, acceptanceId, revision]);
    const [result, setResult] = useState<{ scope: string; projects: ProjectSummary[]; incomplete: boolean }>();
    const retry = () => {
        setRevision(v => v + 1);
        if (!isPreviewMode && userRole === 'cliente') documents.refresh();
    };
    useEffect(() => {
        let active = true;
        loadPortal(isPreviewMode ? acceptanceId : undefined)
            .then(data => { if (active) setResult({ scope, ...data }); })
            .catch(() => { if (active) setResult({ scope, projects: [], incomplete: true }); });
        return () => { active = false; };
    }, [scope, email, isPreviewMode, acceptanceId]);

    const handleLogout = async () => {
        await supabase.auth.signOut();
        navigate('/');
    };



    if (!result || result.scope !== scope) {
        return (
            <div className="min-h-screen bg-neutral-50 dark:bg-neutral-950 flex items-center justify-center text-neutral-500 animate-pulse transition-colors duration-300">
                Carregando escritório virtual...
            </div>
        );
    }

    const { projects: allProjects, incomplete } = result;
    if (allProjects.length === 0) {
        const hasDocuments = !isPreviewMode && documents.contracts.length > 0;
        const checking = !isPreviewMode && (documents.pending || documents.unavailable);
        return <main className="min-h-screen grid place-items-center bg-neutral-50 dark:bg-neutral-950 text-neutral-900 dark:text-white px-4 py-8">
            <section className={accessPanel}>
                <div className="flex items-center gap-2 text-sm font-semibold">
                    <LayoutDashboard size={18} aria-hidden="true" />{isPreviewMode ? 'Prévia do portal' : 'Portal do cliente'}
                </div>
                <h1 className="text-3xl font-bold">{incomplete ? 'Entregas indisponíveis'
                    : hasDocuments ? 'Seus contratos' : 'Nenhuma entrega disponível'}</h1>
                {incomplete ? <div className="space-y-3" role="alert">
                    <p>Não foi possível consultar suas entregas agora.</p>
                    <button className={accessPrimary} onClick={retry}>Tentar novamente</button>
                </div> : isPreviewMode ? <p>Este contrato não tem entregas disponíveis na prévia. Confira os itens e a titularidade em Projetos.</p>
                    : <p className="break-words">Não há entregas visíveis para <strong>{email}</strong>.
                        {hasDocuments ? ' Você pode consultar seus documentos abaixo.'
                            : checking ? '' : ' Confira se entrou com o e-mail usado no contrato. Se estiver correto, peça à equipe C4 para verificar o vínculo.'}</p>}
                {!isPreviewMode && <ClientContracts {...documents} />}
                {!isPreviewMode && <PortalRequests compact={hasDocuments} />}
                <div className="flex flex-wrap gap-3 border-t pt-4 dark:border-neutral-700">
                    {!incomplete && <button className={accessSecondary} onClick={retry}>Atualizar entregas</button>}
                    <button className="underline font-semibold min-h-11" onClick={() => isPreviewMode ? navigate('/contracts',{replace:true}) : handleLogout()}>
                        {isPreviewMode ? 'Voltar para Contratos' : 'Encerrar Sessão'}
                    </button>
                </div>
            </section>
        </main>;
    }

    const firstProject = allProjects[0];
    const visible = selected ? allProjects.filter(p => p.id === selected) : allProjects;
    const clientName = new Set(allProjects.map(p => p.acceptance.id)).size > 1 ? 'Minhas entregas' : getCompanyDisplayName(
        firstProject.acceptance?.company_name,
        firstProject.acceptance?.company_alias
    ) || firstProject.acceptance?.name || 'Cliente';

    const navInactive = 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-neutral-900 dark:hover:text-white border border-transparent';
    const navActive = 'bg-brand-coral/10 text-[#a91b2a] dark:text-rose-300 border border-brand-coral/20';

    const menu = <>
                <div className="p-6 flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800">
                    <div className="w-full flex justify-center md:justify-start">
                        <img src={LOGO_URL} alt="C4 Marketing" className="h-20 w-auto object-contain brightness-0 dark:invert" />
                    </div>
                    {mobile && <button aria-label="Fechar menu do cliente" onClick={() => drawer.current?.close()} className="md:hidden text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-white transition-colors">
                        <X size={24} />
                    </button>}
                </div>

                <nav aria-label="Navegação do cliente" className="flex-1 px-3 py-6 space-y-1 overflow-y-auto">
                    <button
                        onClick={() => selectDelivery('')}
                        className={`w-full flex items-center gap-3 px-4 py-3 rounded-c4 transition-all group ${selected ? navInactive : navActive}`}
                    >
                        <LayoutDashboard size={20} />
                        <span className="font-semibold text-sm font-montserrat">Visão Geral</span>
                    </button>

                {!isPreviewMode && <ClientContracts {...documents} />}
                </nav>

                <div className="px-3 pb-2">
                    <button
                        onClick={() => setDarkMode(!darkMode)}
                        className={`w-full flex items-center gap-3 px-4 py-3 rounded-c4 ${navInactive} transition-all`}
                    >
                        {darkMode ? <Sun size={20} /> : <Moon size={20} />}
                        <span className="font-semibold text-sm font-montserrat">{darkMode ? 'Modo Claro' : 'Modo Escuro'}</span>
                    </button>
                </div>

                <div className="p-4 border-t border-neutral-200 dark:border-neutral-800">
                    <div className="flex items-center gap-3 px-3 py-3 mb-2 bg-neutral-50 dark:bg-neutral-800/50 rounded-c4 border border-neutral-200 dark:border-neutral-700/50">
                        <div className="w-10 h-10 rounded-full bg-brand-coral/10 text-[#a91b2a] dark:text-rose-300 flex items-center justify-center text-sm font-bold border border-brand-coral/20">
                            {(isPreviewMode ? firstProject.acceptance?.name : fullName)?.charAt(0) || '?'}
                        </div>
                        <div className="overflow-hidden">
                            <p className="text-sm font-bold truncate text-neutral-900 dark:text-white">
                                {isPreviewMode ? firstProject.acceptance?.name : (fullName || 'Cliente')}
                            </p>
                            <p className="text-neutral-600 dark:text-neutral-300 text-xs truncate">
                                {isPreviewMode ? 'Prévia do portal' : email}
                            </p>
                        </div>
                    </div>
                    {!isPreviewMode && (
                        <button
                            onClick={handleLogout}
                            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:text-red-800 dark:hover:text-red-200 hover:bg-red-50 dark:hover:bg-red-900/10 rounded-c4 transition-all border border-transparent hover:border-red-200 dark:hover:border-red-500/20"
                        >
                            <LogOut size={14} />
                            Encerrar Sessão
                        </button>
                    )}
                </div>
    </>;

    return (
        <div className="h-screen h-[100dvh] bg-neutral-50 dark:bg-neutral-950 text-neutral-900 dark:text-white font-sans flex relative overflow-hidden transition-colors duration-300">

            {/* Preview Banner */}
            {isPreviewMode && (
                <div className="fixed top-0 left-0 right-0 z-[60] bg-neutral-900 dark:bg-neutral-950 border-b border-neutral-800 text-white py-2 px-4 flex items-center justify-between text-xs md:text-sm font-medium">
                    <div className="flex items-center gap-2">
                        <Eye size={16} className="animate-pulse text-brand-coral" />
                        <span className="truncate">Visualizando como: <strong>{firstProject.acceptance?.name}</strong></span>
                    </div>
                    <button
                        aria-label="Voltar para Contratos" onClick={() => navigate('/contracts',{replace:true})}
                        className="flex-shrink-0 flex items-center gap-1 bg-white/10 hover:bg-white/20 px-3 py-1 rounded-lg transition-colors border border-white/10"
                    >
                        <X size={14} />
                        <span className="hidden sm:inline">Voltar</span>
                    </button>
                </div>
            )}

            {mobile ? (
                <dialog ref={drawer} aria-label="Menu do cliente"
                    className="m-0 h-[100dvh] max-h-none bg-white dark:bg-neutral-900 dark:text-white backdrop:bg-black/70"
                    onClick={e => { if (e.target === e.currentTarget) drawer.current?.close(); }}>
                    <div className="flex flex-col w-64 max-w-[94vw] h-full">{menu}</div>
                </dialog>
            ) : (
                <aside className="flex flex-col w-64 shrink-0 bg-white dark:bg-neutral-900 border-r dark:border-neutral-800">
                    {menu}
                </aside>
            )}


            {/* Main Content Area */}
            <main className={`flex-1 min-w-0 overflow-y-auto bg-neutral-50 dark:bg-neutral-950 relative w-full ${isPreviewMode ? 'pt-10 md:pt-0' : ''} transition-colors duration-300`}>

                {/* Mobile Header */}
                <div className="md:hidden sticky top-0 z-30 bg-neutral-50/90 dark:bg-neutral-950/90 backdrop-blur-md border-b border-neutral-200 dark:border-neutral-800 px-6 py-4 flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <button
                            aria-label="Abrir menu do cliente" aria-haspopup="dialog" onClick={() => drawer.current?.showModal()}
                            className="p-2 bg-white dark:bg-neutral-800 rounded-c4 text-brand-coral border border-neutral-200 dark:border-neutral-700 active:scale-95 transition-transform shadow-sm"
                        >
                            <Menu size={24} />
                        </button>
                        <img src={LOGO_URL} alt="C4 Marketing" className="h-8 w-auto object-contain brightness-0 dark:invert" />
                    </div>
                    <div className="w-8 h-8 rounded-full bg-brand-coral/10 border border-brand-coral/20 flex items-center justify-center">
                        <span className="text-xs font-bold text-[#a91b2a] dark:text-rose-300">
                            {(isPreviewMode ? firstProject.acceptance?.name : fullName)?.charAt(0) || '?'}
                        </span>
                    </div>
                </div>

                <div className="p-6 md:p-10 max-w-7xl mx-auto">

                    {/* Header Section */}
                    <header className="mb-10 flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-neutral-200 dark:border-neutral-800">
                        <div>
                            <h1 className="text-3xl md:text-4xl font-black text-neutral-900 dark:text-white tracking-tight font-montserrat mb-2">
                                {clientName}
                            </h1>
                            <p className="text-neutral-500 dark:text-neutral-400">Entregas e próximas ações</p>
                        </div>
                        <button className="c4-secondary" onClick={retry}>
                            <RefreshCw size={15} />Atualizar entregas
                        </button>
                    </header>
                    {!isPreviewMode && <PortalRequests compact />}
                    {incomplete && (
                        <div role="alert" className="mb-6 text-sm">
                            Algumas entregas estão indisponíveis.{' '}
                            <button className="underline" onClick={retry}>Tentar novamente</button>
                        </div>
                    )}
                    {allProjects.length > 1 && (
                        <label className="block mb-6 text-sm font-semibold">
                            Filtrar entregas
                            <select aria-label="Filtrar entregas" value={visible.length ? selected ?? '' : ''}
                                className="block mt-2 p-3 w-full max-w-xl rounded-xl border bg-white dark:bg-neutral-900 dark:border-neutral-700"
                                onChange={e => selectDelivery(e.target.value)}>
                                <option value="">Todas as entregas ({allProjects.length})</option>
                                {allProjects.map(p => <option key={p.id} value={p.id}>
                                    {serviceLabel(p.data.service_id)} · Item {p.data.item_number} · Contrato #{p.acceptance.id}
                                </option>)}
                            </select>
                        </label>
                    )}
                    {!visible.length && <p role="alert">A entrega selecionada não está disponível.{' '}
                        <button className="underline" onClick={() => selectDelivery('')}>Ver todas as entregas</button>
                    </p>}
                    <div className="space-y-8">
                        {visible.map(project => (
                            <section key={project.type + project.id}>
                                <p className="mb-2 text-sm font-semibold">
                                    {getCompanyDisplayName(project.acceptance.company_name, project.acceptance.company_alias)}
                                    {' · Contrato #'}{project.acceptance.id}
                                </p>
                                {!isPreviewMode && !documents.unavailable &&
                                    documents.contracts.some(c => c.acceptance_id === project.acceptance.id) &&
                                    <details className="mb-3 text-sm">
                                        <summary className="cursor-pointer underline mb-2">Ver contrato #{project.acceptance.id}</summary>
                                        <SignedFiles id={project.acceptance.id} />
                                    </details>}
                                <DeliverySummary item={project.data} preview={isPreviewMode}/>
                                {project.pagesUnavailable && project.type !== 'landing_page' && <p>Detalhes indisponíveis.</p>}
                                {project.type === 'traffic' && !project.pagesUnavailable && <TrafficProjectView campaigns={project.subItems} />}
                                {project.type === 'landing_page' && <LandingPageProjectView project={project.data}
                                    pages={project.subItems} preview={isPreviewMode} unavailable={project.pagesUnavailable} retry={retry} />}
                                {project.type === 'website' && !project.pagesUnavailable && <WebsiteProjectView project={project.data} websites={project.subItems} />}
                            </section>
                        ))}
                    </div>
                    <footer className="mt-20 border-t border-neutral-200 dark:border-neutral-800 pt-8 text-center text-neutral-600 dark:text-neutral-300 text-sm">
                        <p>© {new Date().getFullYear()} C4 Marketing. Todos os direitos reservados.</p>
                        <p className="mt-2 text-xs">Precisa de ajuda? Entre em contato com seu gerente de conta.</p>
                    </footer>
                </div>
            </main>
        </div>
    );
};

export default ClientDashboard;
