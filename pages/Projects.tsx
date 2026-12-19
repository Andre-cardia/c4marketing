import PortalRequests from "../components/PortalRequests";
import RepresentationCheck from '../components/projects/RepresentationCheck';
import { serviceRoute, serviceLabel } from '../modules/operacao/public';
import ManualProjectDialog from '../components/projects/ManualProjectDialog';
import ProjectInvitation from '../components/projects/ProjectInvitation';
import { assignContractOwner, projectChoices, manualProjects, archiveManualProject, type ManualProject } from '../modules/operacao/public';
import PageHeading from '../components/PageHeading';
import React, { useState, useEffect, useMemo } from 'react';
import { changeArchive, listProjects, saveCompanyAlias, type Project } from '../modules/operacao/public';
import { canAccess } from '../lib/navigation';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Folder, ExternalLink, Activity, Globe, ShoppingCart, BarChart, Server, Layout, ArrowUpDown, ArrowUp, ArrowDown, Calendar, User, Search, LayoutDashboard, Archive, ArchiveRestore, Bot, KeyRound } from 'lucide-react';
import { useUserRole } from '../lib/UserRoleContext';
import KanbanBoardModal from '../components/projects/KanbanBoardModal';
import ProjectCredentialsModal from '../components/projects/ProjectCredentialsModal';
import { getCompanyDisplayName } from '../lib/utils';

type SortKey = 'company_name' | 'created_at' | 'responsible_name';
type SortDirection = 'asc' | 'desc';

interface SortConfig {
    key: SortKey;
    direction: SortDirection;
}

const Projects: React.FC = () => {
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const [loadError, setLoadError] = useState(false);
    const { userRole, profileId } = useUserRole();
    const [projects, setProjects] = useState<Project[]>([]);
    const [manual, setManual] = useState<ManualProject[]>([]);
    const [manualError, setManualError] = useState(false);
    const [creating, setCreating] = useState<boolean | ManualProject>(false);
    const canCreate = userRole === 'admin' || userRole === 'gestor';
    const [loading, setLoading] = useState(true);
    const source = searchParams.get('source');
    const origin = source === 'internal' || source === 'contract' ? source : '';
    const pending = canCreate && origin !== 'internal' ? searchParams.get('pending') : null;
    const byOwner = pending === 'owner' || pending === 'both';
    const byPortal = pending === 'portal' || pending === 'both';
    const pendingOnly = byOwner || byPortal || pending === 'review' || pending === '1';
    const [ownersUnavailable, setOwnersUnavailable] = useState(false);
    const [confirmedAt,setConfirmedAt] = useState<Record<number,string>>({});
    const [ownerConflicts, setOwnerConflicts] = useState<number[]>([]);
    const [owners, setOwners] = useState<{id: string; name: string; email: string}[]>([]);
    const searchTerm = searchParams.get('q') || '';
    const sort = searchParams.get('sort');
    const sortConfig = useMemo<SortConfig>(() => ({
        key: sort === 'company_name' || sort === 'responsible_name' ? sort : 'created_at',
        direction: searchParams.get('dir') === 'asc' ? 'asc' : 'desc',
    }), [sort, searchParams]);
    const archived = searchParams.get('archived') === '1';
    const boardId = searchParams.get('kanban');
    const selectedProjectForKanban = projects.find(p => !p.archived && String(p.id) === boardId) ?? null;
    const kanbanUnavailable = boardId !== null && !loading && !loadError && !selectedProjectForKanban;
    const updateQueue = (values: Record<string, string>) => {
        const params = new URLSearchParams(searchParams);
        for (const [key, value] of Object.entries(values)) {
            if (value) params.set(key, value);
            else params.delete(key);
        }
        setSearchParams(params, { replace: true });
    };
    const closeBoard = () => {
        if (searchParams.get('from') === 'today') navigate('/dashboard', { replace: true });
        else updateQueue({ kanban: '' });
    };
    const [confirming, setConfirming] = useState<Project | (ManualProject & { company_display_name: string }) | null>(null);
    const [saving, setSaving] = useState(false);
    const [notice, setNotice] = useState('');
    const [actionError, setActionError] = useState('');
    const confirmation = React.useRef<HTMLDialogElement>(null);
    useEffect(() => {
        if (confirming) confirmation.current?.showModal();
    }, [confirming]);
    const loadSequence = React.useRef(0);
    const [credentialProject, setCredentialProject] = useState<Project | null>(null);

    useEffect(() => {
        fetchProjects();
    }, [canCreate]);

    const fetchProjects = async () => {
        const request = ++loadSequence.current;
        setLoading(true);
        setLoadError(false);
        setActionError('');
        try {
            const [contracts, independent, choices] = await Promise.allSettled([
                listProjects(), manualProjects(), canCreate ? projectChoices() : null,
            ]);
            if (request !== loadSequence.current) return;
            setConfirmedAt(choices.status === 'fulfilled' ? choices.value?.owner_confirmations ?? {} : {});
            setOwnersUnavailable(choices.status === 'rejected');
            setOwnerConflicts(choices.status === 'fulfilled' ? choices.value?.owner_conflicts ?? [] : []);
            setOwners(choices.status === 'fulfilled' ? choices.value?.owners ?? [] : []);
            if (choices.status === 'rejected') setActionError('Não foi possível carregar os responsáveis da equipe.');
            setManualError(independent.status === 'rejected');
            setManual(independent.status === 'fulfilled' ? independent.value : []);
            setLoadError(contracts.status === 'rejected');
            setProjects(contracts.status === 'fulfilled' ? contracts.value : []);
        } catch {
            if (request === loadSequence.current) setLoadError(true);
        } finally {
            if (request === loadSequence.current) setLoading(false);
        }
    };

    const focusedItem = searchParams.get('item');
    useEffect(() => {
        if (!focusedItem || loading || loadError || boardId !== null) return;
        const opener = document.getElementById('service-' + focusedItem);
        opener?.focus({ preventScroll: true });
        opener?.scrollIntoView({ block: 'center', inline: 'nearest' });
    }, [focusedItem, loading, loadError, boardId]);

    const openService = (route: string, item: string) => {
        const queue = new URLSearchParams(searchParams);
        queue.set('item', item);
        // Both browser Back and the explicit link should restore the same row.
        setSearchParams(queue, { replace: true });
        navigate(route, { state: { queue: queue.toString() } });
    };

    const handleSort = (key: SortKey) => {
        updateQueue({ sort: key, dir: sortConfig.key === key && sortConfig.direction === 'asc' ? 'desc' : 'asc', item: '' });
    };

    const ownerIds = useMemo(() => new Set(owners.map(o => o.id)), [owners]);
    const { sortedProjects, counts } = useMemo(() => {
        const term = searchTerm.trim().toLocaleLowerCase('pt-BR');
        const queue = [...projects, ...manual.map(p => ({...p, company_display_name:p.company_name}))];
        const owner = (p: typeof queue[number]) => 'title' in p ? p.responsible_name : p.staff_name ?? '';
        const matching = queue.filter(p => p.archived === archived &&
            (!origin || (origin === 'internal') === ('title' in p)) &&
            [p.company_display_name, p.company_name, p.responsible_name, 'staff_name' in p ? p.staff_name : '', 'title' in p ? p.title : 'Contrato #' + p.id]
                .some(value => value?.toLocaleLowerCase('pt-BR').includes(term)));
        const counts = { owner: 0, portal: 0, review: 0 };
        const sortedProjects = matching.filter(p => {
            if ('title' in p) return !pendingOnly;
            const owner = !p.staff_id;
            const portal = !p.contact_id;
            const review = !!p.staff_id && !ownersUnavailable && (!ownerIds.has(p.staff_id) || ownerConflicts.includes(p.id));
            if (owner) counts.owner++;
            if (portal) counts.portal++;
            if (review) counts.review++;
            // Conservar os favoritos antigos sem confundir a união com a interseção.
            if (pending === '1') return owner || portal || review;
            if (pending === 'review') return review;
            return (!byOwner || owner) && (!byPortal || portal);
        }).sort((a,b) => {
                const key = sortConfig.key === 'company_name' ? 'company_display_name' : sortConfig.key;
                const diff = key === 'created_at' ? Date.parse(a.created_at) - Date.parse(b.created_at)
                    : key === 'company_display_name' ? a[key].localeCompare(b[key], 'pt-BR')
                    : owner(a).localeCompare(owner(b), 'pt-BR');
                return sortConfig.direction === 'asc' ? diff : -diff;
            });
        return { sortedProjects, counts };
    }, [projects, manual, sortConfig, searchTerm, archived, pendingOnly, pending, byOwner, byPortal,
        origin, ownerIds, ownerConflicts, ownersUnavailable]);

    const togglePending = (key: 'owner' | 'portal' | 'review') => {
        const owner = key === 'owner' ? !byOwner : byOwner;
        const portal = key === 'portal' ? !byPortal : byPortal;
        const next = key === 'review' ? (pending === 'review' ? '' : 'review')
            : owner && portal ? 'both' : owner ? 'owner' : portal ? 'portal' : '';
        updateQueue({ pending: next, item: '' });
    };

    const getSortIcon = (key: SortKey) => {
        if (sortConfig.key !== key) return <ArrowUpDown className="w-4 h-4 opacity-30" />;
        return sortConfig.direction === 'asc' ? <ArrowUp className="w-4 h-4 text-brand-coral" /> : <ArrowDown className="w-4 h-4 text-brand-coral" />;
    };

    const getServiceIcon = (serviceId: string) => {
        switch (serviceId) {
            case 'traffic_management': return <BarChart className="w-4 h-4 text-blue-500" />;
            case 'hosting': return <Server className="w-4 h-4 text-purple-500" />;
            case 'landing_page': return <Layout className="w-4 h-4 text-green-500" />;
            case 'website': return <Globe className="w-4 h-4 text-cyan-500" />;
            case 'ecommerce': return <ShoppingCart className="w-4 h-4 text-orange-500" />;
            case 'consulting': return <Activity className="w-4 h-4 text-red-500" />;
            case 'ai_agents': return <Bot className="w-4 h-4 text-indigo-500" />;
            default: return <Folder className="w-4 h-4 text-slate-400" />;
        }
    };

    const projectLabel = (p: NonNullable<typeof confirming>) => 'title' in p
        ? p.title + ' · ' + p.company_display_name + ' · Projeto interno'
        : p.company_display_name + ' · Contrato #' + p.id;

    const saveOwner = async (project: Project, owner: string) => {
        if (!owner || saving) return;
        const repair = project.staff_id === owner;
        const label = projectLabel(project);
        const prompt = repair
            ? 'Conferir as fichas de ' + label + ' e corrigir as divergências usando ' + project.staff_name + '?'
            : 'Atribuir ' + label + ' e suas entregas ao responsável escolhido?';
        if (!window.confirm(prompt)) return;
        setSaving(true);
        setNotice('');
        setActionError('');
        try {
            const {confirmedAt: date,...update} = await assignContractOwner(project, owner);
            if (date) setConfirmedAt(previous => ({...previous,[project.id]:date}));
            setProjects(rows => rows.map(row => row.id === project.id ? { ...row, ...update } : row));
            setOwnerConflicts(ids => ids.filter(id => id !== project.id));
            setNotice((repair ? 'Fichas conferidas · ' : 'Responsável atualizado · ') + label);
        } catch (error) {
            setActionError((error as Error).message);
        } finally {
            setSaving(false);
        }
    };

    const handleArchive = async (project: NonNullable<typeof confirming>) => {
        if (saving) return;
        setSaving(true);
        setActionError('');
        setNotice('');
        try {
            if ('title' in project) await archiveManualProject(project);
            else await changeArchive(project);
            setNotice(projectLabel(project) + (project.archived
                ? ' voltou para os projetos ativos.'
                : ' foi arquivado. Você pode restaurá-lo em Arquivados.'));
            setConfirming(null);
            await fetchProjects();
        } catch (error) {
            setActionError((error as Error).message);
            setConfirming(null);
        } finally {
            setSaving(false);
        }
    };

    const handleAliasInputChange = (projectId: number, value: string) => {
        setProjects((prev) =>
            prev.map((project) =>
                project.id === projectId
                    ? {
                        ...project,
                        company_alias: value,
                        company_display_name: getCompanyDisplayName(project.company_name, value),
                    }
                    : project
            )
        );
    };

    const handleAliasBlur = async (projectId: number, companyName: string, aliasValue: string) => {
        const sanitizedAlias = (aliasValue || '').trim();
        const aliasToSave = sanitizedAlias.length > 0 ? sanitizedAlias : null;

        try {
            await saveCompanyAlias(projectId, aliasToSave);
        } catch {
            await fetchProjects();
            setActionError('Não foi possível confirmar o apelido. Confira a lista e tente novamente.');
            return;
        }

        setProjects((prev) =>
            prev.map((item) =>
                item.id === projectId
                    ? {
                        ...item,
                        company_alias: aliasToSave,
                        company_display_name: getCompanyDisplayName(companyName, aliasToSave),
                    }
                    : item
            )
        );
    };

    return (
        <div className="space-y-8">
            <PageHeading section="Execução" title="Projetos" description={<>
                Selecione um serviço para abrir a ficha ou use “Ver tarefas” para abrir o quadro.{' '}
                {canAccess(userRole, '/proposals/new') ? (
                    <Link to="/proposals/new" className="underline font-semibold">Nova proposta</Link>
                ) : canAccess(userRole, '/proposals') ? (
                    <Link to="/proposals" className="underline font-semibold">Ver propostas</Link>
                ) : 'Para iniciar um projeto, procure a gestão comercial.'}
            </>}>
                {canCreate && <div className="space-y-1">
                    <button className="c4-secondary" aria-describedby="internal-scope" onClick={() => setCreating(true)}>
                        <Plus size={17} />Projeto interno
                    </button>
                    <p id="internal-scope" className="text-xs text-[var(--muted)]">Sem contrato, cobrança, portal ou quadro.</p>
                </div>}
            </PageHeading>
            {canCreate && <PortalRequests management />}

            <div className="space-y-3">
                <div role="group" aria-label="Origem do projeto" className="flex gap-x-5 flex-wrap border-b dark:border-neutral-700">
                    {([['', 'Todos'], ['contract', 'Com contrato'], ['internal', 'Internos']] as const).map(([value, label]) => (
                        <button key={value} type="button" aria-pressed={origin === value}
                            className="border-b-2 border-transparent min-h-11 text-sm font-semibold"
                            style={origin === value ? { borderColor: 'var(--accent)', color: 'var(--accent)' } : undefined}
                            onClick={() => updateQueue({ source: value, pending: '', item: '' })}>
                            {label}
                        </button>
                    ))}
                </div>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Situação dos projetos">
                    <label className="c4-search">
                        <Search size={17} />
                        <input type="search" aria-label="Buscar empresa ou responsável" placeholder="Empresa, contrato ou responsável"
                            value={searchTerm} onChange={e => updateQueue({ q: e.target.value, item: '' })} />
                    </label>
                    {[false, true].map(value => (
                        <button key={String(value)} aria-pressed={value === archived}
                            disabled={saving} className="c4-secondary" style={value === archived ? { boxShadow: 'inset 0 0 0 2px var(--ink)' } : undefined}
                            onClick={() => { updateQueue({ archived: value ? '1' : '', item: '' }); setConfirming(null); setNotice(''); }}>
                            {value ? 'Arquivados' : 'Ativos'}
                        </button>
                    ))}
                </div>
                {canCreate && origin !== 'internal' && !loadError && (
                    <section className="space-y-2 border-t pt-3 dark:border-neutral-700" aria-label="Pendências dos contratos">
                        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filtrar pendências">
                            {([['owner', 'Sem responsável', byOwner], ['portal', 'Portal sem vínculo', byPortal],
                                ['review', 'Conferir responsáveis', pending === 'review']] as const).map(([key, label, selected]) => {
                                if (key === 'review' && !selected && !counts.review) return null;
                                return <button key={key} type="button" aria-pressed={selected}
                                    className="c4-secondary aria-pressed:underline" disabled={saving || loading || (key === 'review' && ownersUnavailable)}
                                    style={selected ? { boxShadow: 'inset 0 0 0 2px var(--ink)' } : undefined}
                                    onClick={() => togglePending(key)}>
                                    {label}
                                    <span className="tabular-nums font-bold">{loading || (key === 'review' && ownersUnavailable) ? '…' : counts[key]}</span>
                                </button>;
                            })}
                            {pendingOnly && <button type="button" className="min-h-11 text-sm underline"
                                onClick={() => updateQueue({pending: '', item: ''})}>Limpar pendências</button>}
                        </div>
                        {!loading && <p aria-live="polite" className="text-xs text-[var(--muted)]">
                            {pendingOnly && <strong>{sortedProjects.length} {sortedProjects.length === 1 ? 'contrato' : 'contratos'} · </strong>}
                            {pending === '1' ? 'Qualquer pendência de responsável ou portal. Escolha um filtro para separar a lista.'
                                : pending === 'review' ? 'Confira os perfis indisponíveis ou as fichas com responsável divergente.'
                                : byOwner && byPortal ? 'Somente contratos sem responsável interno e sem vínculo no portal.'
                                : byOwner ? 'Escolha o responsável interno na coluna Responsável.'
                                : byPortal ? 'Confira a titularidade antes de liberar o acesso do cliente.'
                                : 'Os totais consideram os contratos da busca. Combine os dois primeiros filtros para ver quem precisa das duas ações.'}
                        </p>}
                    </section>
                )}
            </div>
            {creating && canCreate && <ManualProjectDialog project={typeof creating === 'object' ? creating : undefined} close={() => setCreating(false)}
                created={(title, wasArchived) => {
                    setCreating(false);
                    updateQueue({ archived: wasArchived ? '1' : '', q: '', pending: '', item: '', source: origin === 'contract' ? 'internal' : origin });
                    setNotice('Projeto interno confirmado · ' + title);
                    void fetchProjects();
                }} />}
            {confirming && (
                <dialog ref={confirmation} className="c4-panel p-6 text-sm space-y-4 max-w-md mx-auto my-auto backdrop:bg-black/50 dark:text-white"
                    aria-label={confirming.archived ? 'Restaurar projeto' : 'Arquivar projeto'}
                    onCancel={e => { if (saving) e.preventDefault(); else setConfirming(null); }}>
                    <p>{confirming.archived ? 'Retornar' : 'Retirar'} <strong>{projectLabel(confirming)}</strong>
                        {confirming.archived ? ' para a fila de trabalho?' : ' da fila de trabalho?'}
                        {' '}{'title' in confirming ? 'O histórico deste projeto manual será preservado.' :
                            'O contrato, as parcelas e o histórico permanecem iguais.'}</p>
                    <div className="flex gap-2">
                        <button className="c4-primary" disabled={saving} onClick={() => handleArchive(confirming)}>
                            {saving ? 'Salvando…' : confirming.archived ? 'Confirmar restauração' : 'Confirmar arquivamento'}
                        </button>
                        <button className="c4-secondary" disabled={saving} onClick={() => setConfirming(null)}>Cancelar</button>
                    </div>
                </dialog>
            )}
            {notice && <p role="status" className="text-sm">{notice}</p>}
            {actionError && <div role="alert" className="text-sm">{actionError}{' '}
                <button className="underline" onClick={fetchProjects}>Atualizar lista</button>
            </div>}
            {kanbanUnavailable && (
                <div role="status" className="flex items-center justify-between gap-3 p-4 text-sm">
                    O projeto solicitado não está disponível entre os projetos ativos.
                    <button className="underline" onClick={() => closeBoard()}>Fechar</button>
                </div>
            )}
            {!loading && manualError && <p role="alert">Projetos manuais indisponíveis.{' '}
                <button className="underline" onClick={fetchProjects}>Atualizar projetos</button></p>}
            {!loading && loadError && (
                <div role="alert" className="p-6 text-center">
                    Não foi possível carregar os projetos de contrato.{' '}
                    <button className="underline" onClick={fetchProjects}>Tentar novamente</button>
                </div>
            )}
            {loading ? (
                <div className="p-12 text-center text-slate-400">Carregando projetos...</div>
            ) : pending === 'review' && ownersUnavailable ? (
                <p role="alert">Não foi possível conferir a equipe. <button className="underline" onClick={fetchProjects}>Tentar novamente</button></p>
            ) : sortedProjects.length === 0 ? (loadError && origin !== 'internal') || (manualError && origin !== 'contract' && !pendingOnly) ? null : (
                <div className="p-12 text-center text-[var(--muted)] bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800">
                    <Folder className="w-12 h-12 mb-4 mx-auto opacity-20" />
                    <p>{searchTerm ? 'Nenhum resultado para a busca.' : pendingOnly ? 'Nenhum contrato com essas pendências.' : archived
                        ? 'Nenhum projeto arquivado.' : 'Nenhum projeto ativo encontrado.'}</p>
                </div>
            ) : (
                <div className="bg-white dark:bg-neutral-900 rounded-c4 border border-slate-200 dark:border-neutral-800 shadow-sm overflow-hidden">
                    <div className="overflow-x-auto">
                        <table className="c4-records w-full text-left border-collapse">
                            <thead>
                                <tr className="bg-slate-50 dark:bg-neutral-950/50 border-b border-slate-100 dark:border-neutral-800 text-xs text-slate-400 uppercase tracking-wider">
                                    <th
                                        className="p-5 font-bold cursor-pointer hover:bg-slate-100 dark:hover:bg-neutral-800 transition-colors group"
                                    >
                                        <button className="flex items-center gap-2" onClick={() => handleSort('company_name')}>
                                            Empresa
                                            {getSortIcon('company_name')}
                                        </button>
                                    </th>
                                    <th
                                        className="p-5 font-bold cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors group"
                                    >
                                        <button className="flex items-center gap-2" onClick={() => handleSort('responsible_name')}>
                                            Responsável
                                            {getSortIcon('responsible_name')}
                                        </button>
                                    </th>
                                    <th
                                        className="p-5 font-bold cursor-pointer hover:bg-slate-100 dark:hover:bg-neutral-800 transition-colors group"
                                    >
                                        <button className="flex items-center gap-2" onClick={() => handleSort('created_at')}>
                                            Início
                                            {getSortIcon('created_at')}
                                        </button>
                                    </th>
                                    <th className="p-5 font-bold">Serviços Contratados</th>
                                    <th className="p-5 font-bold text-center">Ações</th>
                                    <th className="p-5 font-bold text-center">Tarefas</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 dark:divide-slate-700 text-sm text-slate-600 dark:text-slate-300">
                                {sortedProjects.map(project => 'title' in project ? (
                                    <tr key={project.id} data-origin="manual">
                                        <td data-label="Empresa" className="p-5">
                                            <strong>{project.company_name}</strong>
                                            <p className="mt-1 break-words">{project.title}</p>
                                        </td>
                                        <td data-label="Responsável" className="p-5">
                                            {project.responsible_name}
                                            {canCreate && <button className="block underline text-xs mt-1" disabled={saving}
                                                onClick={() => setCreating(project)}>Trocar responsável</button>}
                                        </td>
                                        <td data-label="Início" className="p-5">{new Date(project.created_at).toLocaleDateString('pt-BR')}</td>
                                        <td data-label="Origem" className="p-5">Projeto interno · sem contrato</td>
                                        <td data-label="Ações" className="p-5 text-center">
                                            <button className="c4-secondary" disabled={saving}
                                                aria-label={(archived ? 'Restaurar ' : 'Arquivar ') + projectLabel(project)}
                                                onClick={() => { setConfirming(project); setNotice(''); setActionError(''); }}>
                                                {archived ? <ArchiveRestore size={16} /> : <Archive size={16} />}
                                                {archived ? 'Restaurar' : 'Arquivar'}
                                            </button>
                                        </td>
                                        <td data-label="Tarefas" className="p-5 text-center">Sem quadro</td>
                                    </tr>
                                ) : (
                                    <tr key={project.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors">
                                        <td data-label="Empresa" className="p-5">
                                            <strong className="block text-slate-800 dark:text-white">{project.company_display_name}</strong>
                                            <span className="text-xs font-semibold">Contrato #{project.id}</span>
                                            <p className="text-xs text-[var(--muted)]">{project.services.length === 1 ? '1 serviço' : project.services.length + ' serviços'}</p>
                                            <div className="mt-2">
                                                <label className="block text-[10px] uppercase tracking-wider text-slate-400 mb-1">
                                                    Apelido
                                                </label>
                                                <input
                                                    type="text" maxLength={160}
                                                    disabled={archived || saving}
                                                    onFocus={e => { e.currentTarget.dataset.initial = e.currentTarget.value; }}
                                                    value={project.company_alias || ''}
                                                    onChange={(e) => handleAliasInputChange(project.id, e.target.value)}
                                                    onBlur={(e) => e.currentTarget.dataset.initial !== e.currentTarget.value && handleAliasBlur(project.id, project.company_name, e.target.value)}
                                                    aria-label={`Apelido de ${project.company_name} · Contrato #${project.id}`}
                                                    placeholder="Apelido do projeto"
                                                    className="w-full max-w-sm px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-neutral-900 text-slate-700 dark:text-slate-200 placeholder:text-slate-400 focus:border-brand-coral outline-none transition-colors"
                                                />
                                            </div>
                                        </td>
                                        <td data-label="Responsável" className="p-5">
                                            <div className="flex items-center gap-2">
                                                <User className="w-4 h-4 text-slate-300" />
                                                {project.staff_name || 'Sem responsável da equipe'}
                                            </div>
                                            {canCreate && !archived && !ownersUnavailable && <p className="text-xs mt-1">
                                                {confirmedAt[project.id] ? 'Última conferência · ' + new Date(confirmedAt[project.id]).toLocaleString('pt-BR')
                                                    : 'Sem data de conferência registrada'}
                                            </p>}
                                            {canCreate && !archived && !project.staff_id &&
                                                <p className="text-xs mt-1">Confirme quem coordena o contrato antes de atribuir. O contato do portal é independente.</p>}
                                            {canCreate && project.staff_id && owners.length > 0 && !ownerIds.has(project.staff_id)
                                                && <p className="mt-1 text-xs font-semibold">Perfil indisponível. Escolha um responsável ativo.</p>}
                                            {canCreate && ownerConflicts.includes(project.id)
                                                && <p className="mt-1 text-xs font-semibold">Há fichas com responsável divergente. Valide o nome acima antes de usar Conferir fichas.</p>}
                                            {project.responsible_name && <p className="mt-1 text-xs">Contato · {project.responsible_name}</p>}
                                            {canCreate && !archived && <select aria-label={`Responsável interno do contrato ${project.id} · ${project.company_display_name}`}
                                                className="mt-2 max-w-48 rounded border p-2 text-xs dark:bg-neutral-900"
                                                disabled={saving || !owners.length} value={project.staff_id && ownerIds.has(project.staff_id) ? project.staff_id : ''}
                                                onChange={event => saveOwner(project, event.target.value)}>
                                                <option value="" disabled>Escolher responsável</option>
                                                {owners.map(o => <option key={o.id} value={o.id}>{o.name} · {o.email}</option>)}
                                            </select>}
                                            {canCreate && !archived && project.staff_id && ownerIds.has(project.staff_id)
                                                && project.deliveries?.some(item => ['landing_page', 'traffic_management', 'website'].includes(item.service_id))
                                                && <button type="button" disabled={saving}
                                                    aria-label={`Conferir responsável nas fichas do contrato ${project.id}`}
                                                    className="block min-h-11 text-xs font-semibold underline disabled:opacity-50"
                                                    onClick={() => saveOwner(project, project.staff_id!)}>
                                                    Conferir fichas
                                                </button>}
                                        </td>
                                        <td data-label="Início" className="p-5">
                                            <div className="flex items-center gap-2">
                                                <Calendar className="w-4 h-4 text-slate-300" />
                                                {new Date(project.created_at).toLocaleDateString('pt-BR')}
                                            </div>
                                        </td>
                                        <td data-label="Serviços" className="p-5">
                                            <div className="flex flex-wrap gap-2">
                                                {project.services && project.services.length > 0 ? (
                                                    project.services.map((service, index) => {
                                                        const serviceId = typeof service === 'string' ? service : service?.id;
                                                        const delivery = project.deliveries?.find(d => d.item_number === index + 1 && d.service_id === serviceId);
                                                        const repeated = project.services.filter(s => (typeof s === 'string' ? s : s?.id) === serviceId).length > 1;
                                                        const label = serviceLabel(serviceId) + (repeated ? ' · Item ' + (index + 1) : '');
                                                        const route = !delivery && (repeated || project.deliveries) ? null :
                                                            serviceRoute(serviceId, project.id, delivery?.id);
                                                        if (!route || archived) {
                                                            return (
                                                                <span key={index} className="inline-flex items-center gap-1.5 text-xs text-neutral-500">
                                                                    {getServiceIcon(serviceId)}
                                                                    {(typeof service === 'object' && service?.name) || serviceId || 'Serviço'}
                                                                </span>
                                                            );
                                                        }
                                                        return (
                                                            <button
                                                                key={index}
                                                                id={`service-${project.id}-${index + 1}`}
                                                                aria-label={label + ' · ' + projectLabel(project)}
                                                                onClick={() => openService(route, project.id + '-' + (index + 1))}
                                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-c4 bg-slate-100 dark:bg-neutral-800 hover:bg-white dark:hover:bg-neutral-700 border border-slate-200 dark:border-neutral-800 hover:border-brand-coral dark:hover:border-brand-coral transition-all text-xs font-medium group"
                                                                title={label}
                                                            >
                                                                {getServiceIcon(serviceId)}
                                                                <span>{label}</span>
                                                                <ExternalLink className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity text-brand-coral" />
                                                            </button>
                                                        );
                                                    })
                                                ) : (
                                                    <span className="text-slate-500 italic text-xs">Nenhum serviço</span>
                                                )}
                                            </div>
                                        </td>
                                        <td data-label="Ações" className="p-5 text-center">
                                            <div className="flex items-center justify-center gap-2">
                                                <button
                                                    onClick={() => setCredentialProject(project)}
                                                    className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg text-neutral-400 hover:text-brand-coral transition-colors"
                                                    title="Dados de Acesso"
                                                    aria-label={'Dados de acesso · ' + projectLabel(project)}
                                                >
                                                    <KeyRound size={16} />
                                                </button>
                                                <button
                                                    disabled={saving}
                                                    onClick={() => { setConfirming(project); setNotice(''); setActionError(''); }}
                                                    className="inline-flex items-center gap-1 p-2 text-xs font-semibold hover:text-brand-coral"
                                                    aria-label={(archived ? 'Restaurar ' : 'Arquivar ') + projectLabel(project)}
                                                >
                                                    {archived ? <ArchiveRestore size={16} /> : <Archive size={16} />}
                                                    {archived ? 'Restaurar' : 'Arquivar'}
                                                </button>
                                            </div>
                                            {canCreate && !project.contact_id && <RepresentationCheck
                                                key={profileId + '-' + project.id} id={project.id} />}
                                            {canCreate && project.contact_id && project.invitation && (
                                                <ProjectInvitation key={project.invitation.version} project={project}
                                                    refresh={fetchProjects} onReceipt={receipt => setProjects(rows =>
                                                        rows.map(row => row.id === receipt.id &&
                                                            row.invitation?.version === project.invitation?.version
                                                            ? { ...row, invitation: receipt } : row))} />
                                            )}
                                        </td>
                                        <td data-label="Tarefas" className="p-5 text-center">
                                            <button
                                                disabled={archived} aria-label={'Ver tarefas · ' + projectLabel(project)}
                                                onClick={() => updateQueue({ kanban: String(project.id), item: '', from: '' })}
                                                className="inline-flex items-center gap-2 px-4 py-2 bg-brand-coral/10 hover:bg-brand-coral/20 text-brand-coral rounded-lg transition-all font-bold text-xs"
                                            >
                                                <LayoutDashboard size={16} />
                                                <span>Ver tarefas</span>
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
            <KanbanBoardModal
                key={selectedProjectForKanban?.id}
                isOpen={!!selectedProjectForKanban}
                onClose={closeBoard}
                project={selectedProjectForKanban}
            />

            {credentialProject && (
                <ProjectCredentialsModal
                    isOpen={!!credentialProject}
                    onClose={() => setCredentialProject(null)}
                    projectId={credentialProject.id}
                    companyName={projectLabel(credentialProject)}
                />
            )}
        </div>
    );
};

export default Projects;
