import { activeProjectNames } from '../modules/operacao/public';
import React, { useEffect, useState } from 'react';
import { CalendarDays, Plus, RefreshCw, Video } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { agenda, Context, Meeting, when, timeOf } from '../lib/agenda';
import { useUserRole } from '../lib/UserRoleContext';
import { crmLeadChoices, crmLeadPath } from '../modules/comercial/public';
import { canAccess } from '../lib/navigation';
import AgendaBooking, { primary, secondary } from './AgendaBooking';

function Association({ item, saving, setSaving, close }: {
    item: Meeting;
    saving: boolean;
    setSaving: (saving: boolean) => void;
    close: (changed: boolean) => void;
}) {
    const { userRole } = useUserRole();
    const projects = canAccess(userRole, '/projects');
    const leads = canAccess(userRole, '/crm');
    const [changed, setChanged] = useState(false);
    const [options, setOptions] = useState<{
        projects: { id: number; company_name: string }[];
        leads: { id: string; name: string; company_name: string }[];
    }>();
    const [error, setError] = useState('');
    useEffect(() => {
        Promise.all([
            projects ? activeProjectNames() : null,
            leads ? crmLeadChoices() : null,
        ])
            .then(([p, l]) => {
                setOptions({ projects: p || [], leads: l || [] });
            })
            .catch(() => setError('Erro ao consultar os vínculos.'));
    }, [projects, leads]);
    return (
        <form
            className="space-y-3 text-sm" data-agenda-dirty={changed} onChange={() => setChanged(true)}
            onSubmit={async (e) => {
                e.preventDefault();
                if (saving) return;
                const form = new FormData(e.currentTarget);
                setSaving(true);
                try {
                    const projectId = Number(form.get('project')) || null;
                    const leadId = form.get('lead') || null;
                    const changedProject = projects && projectId !== (item.project_id ?? null);
                    const changedLead = leads && leadId !== (item.lead_id ?? null);
                    if (!changedProject && !changedLead) return close(false);
                    const { association } = await agenda('associate', {
                        id: item.id, version: item.version,
                        ...(changedProject && { projectId, previousProjectId: item.project_id ?? null }),
                        ...(changedLead && { leadId, previousLeadId: item.lead_id ?? null }),
                    });
                    if (association?.id !== item.id || association.version !== item.version
                        || (changedLead && association.lead_id !== leadId)
                        || (changedProject && association.project_id !== projectId)) {
                        throw new Error('Alteração não confirmada. Atualize a agenda antes de tentar novamente.');
                    }
                    close(true);
                } catch (e) {
                    setError((e as Error).message);
                } finally {
                    setSaving(false);
                }
            }}
        >
            {options && (
                <>
                    {projects && (
                        <label className="grid gap-1">
                            Projeto
                            <select
                                name="project"
                                className="p-2 border rounded-lg dark:bg-neutral-800"
                                defaultValue={item.project_id || ''}
                            >
                                <option value="">Sem projeto</option>
                                {item.project_id && !options.projects.some(p => p.id === item.project_id) && (
                                    <option value={item.project_id}>Manter projeto anterior · #{item.project_id}</option>
                                )}
                                {options.projects.map((p) => (
                                    <option key={p.id} value={p.id}>
                                        {p.company_name} · #{p.id}
                                    </option>
                                ))}
                            </select>
                        </label>
                    )}
                    {leads && (
                        <label className="grid gap-1">
                            Oportunidade no CRM
                            <select
                                name="lead"
                                className="p-2 border rounded-lg dark:bg-neutral-800"
                                defaultValue={item.lead_id || ''}
                            >
                                <option value="">Sem oportunidade</option>
                                {item.lead_id && !options.leads.some(l => l.id === item.lead_id) && (
                                    <option value={item.lead_id}>Manter oportunidade anterior</option>
                                )}
                                {options.leads.map((l) => (
                                    <option key={l.id} value={l.id}>
                                        {l.name} · {l.company_name} · {l.id.slice(0, 8)}
                                    </option>
                                ))}
                            </select>
                        </label>
                    )}
                    <button disabled={saving} className={primary}>
                        Salvar vínculos
                    </button>
                </>
            )}
            {error && <p role="alert">{error}</p>}
            <button disabled={saving} className={secondary} type="button" onClick={() => close(false)}>
                Voltar
            </button>
        </form>
    );
}

export default function AgendaPanel({ context }: { context?: Context }) {
    const { userRole } = useUserRole();
    const [params] = useSearchParams();
    const meeting = context ? null : params.get('meeting');
    const selected = React.useRef<HTMLElement>(null);
    const [team, setTeam] = useState(false);
    const [history, setHistory] = useState(false);
    const [reload, setReload] = useState(0);
    const [list, setList] = useState<Meeting[]>([]);
    const [edit, setEdit] = useState<Meeting | 'new'>();
    const [saving, setSaving] = useState(false);
    const [associate, setAssociate] = useState('');
    const [busy, setBusy] = useState(true);
    const [error, setError] = useState('');
    const refresh = () => setReload((n) => n + 1);
    useEffect(() => {
        let active = true;
        setBusy(true);
        setError('');
        setList([]);
        setAssociate('');
        agenda('list', { team, history, projectId: context?.projectId, leadId: context?.leadId })
            .then((r) => {
                if (active) setList(r.bookings);
            })
            .catch((e) => {
                if (active) setError(e.message);
            })
            .finally(() => {
                if (active) setBusy(false);
            });
        return () => {
            active = false;
        };
    }, [team, history, reload, context?.projectId, context?.leadId]);
    useEffect(() => {
        if (busy || error || !meeting || !selected.current) return;
        selected.current.focus();
        selected.current.scrollIntoView({ block: 'center' });
    }, [busy, error, meeting, list]);
    const cancel = async (item: Meeting) => {
        if (!confirm('Cancelar a reunião com ' + item.guest_name + ' e avisar os participantes?')) return;
        setBusy(true);
        setSaving(true);
        try {
            await agenda('staffCancel', { id: item.id, version: item.version });
            refresh();
        } catch (e) {
            setError((e as Error).message);
            setBusy(false);
        } finally {
            setSaving(false);
        }
    };
    if (edit)
        return (
            <div className="space-y-5 rounded-2xl p-5 border bg-white border-neutral-200 dark:bg-neutral-900 dark:border-neutral-800">
                <div className="flex flex-wrap justify-between gap-2 items-center text-sm">
                    <button
                        onClick={() => {
                            setEdit(undefined);
                            refresh();
                        }}
                        className="underline"
                    >
                        Voltar à lista
                    </button>
                    <Link className="text-brand-coral font-semibold" to="/account#disponibilidade">
                        Configurar disponibilidade
                    </Link>
                </div>
                <AgendaBooking
                    context={context}
                    move={edit === 'new' ? undefined : edit}
                    onDone={() => {
                        setEdit(undefined);
                        setHistory(false);
                        refresh();
                    }}
                />
            </div>
        );
    return (
        <fieldset disabled={saving} aria-busy={saving} className="min-w-0 space-y-4">
            {!context && params.get('from') === 'today' &&
                <Link className="text-sm underline" to="/dashboard" replace>Voltar a Hoje</Link>}
            {!busy && !error && meeting !== null && !list.some(item => item.id === meeting) &&
                <p role="status">A reunião solicitada não está disponível nesta lista. Confira o período ou atualize a agenda.</p>}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex gap-1 bg-neutral-100 dark:bg-neutral-800 p-1 rounded-xl text-sm">
                    {['Próximas', 'Histórico'].map((label, i) => (
                        <button
                            key={label}
                            aria-pressed={history === !!i}
                            className={
                                'px-3 py-2 rounded-lg ' +
                                (history === !!i ? 'bg-white dark:bg-neutral-700 shadow-sm font-bold' : '')
                            }
                            onClick={() => setHistory(!!i)}
                        >
                            {label}
                        </button>
                    ))}
                </div>
                <div className="flex gap-2 flex-wrap items-center">
                    {userRole === 'gestor' && (
                        <label className="text-sm inline-flex gap-2 mr-2">
                            <input type="checkbox" checked={team} onChange={(e) => setTeam(e.target.checked)} />
                            Toda a equipe
                        </label>
                    )}
                    <button className={secondary} aria-label="Atualizar agenda" onClick={refresh}>
                        <RefreshCw size={16} />
                    </button>
                    <button className={primary} onClick={() => setEdit('new')}>
                        <Plus size={16} />
                        Agendar reunião
                    </button>
                </div>
            </div>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
                {team ? 'Equipe C4' : 'Minha agenda'} · Horário de Brasília
            </p>
            {error && (
                <p role="alert">
                    {error}{' '}
                    <button className="underline" onClick={refresh}>
                        Tentar novamente
                    </button>
                </p>
            )}
            {busy ? (
                <p role="status">Consultando agenda…</p>
            ) : !list.length && !error ? (
                <div className="rounded-2xl border border-dashed text-center py-12 text-neutral-500">
                    <CalendarDays className="mx-auto mb-3" />
                    Nenhuma reunião neste período.
                </div>
            ) : (
                list.map((item) => (
                    <article
                        key={item.id}
                        ref={item.id === meeting ? selected : undefined}
                        aria-current={item.id === meeting ? 'true' : undefined}
                        tabIndex={item.id === meeting ? -1 : undefined}
                        className="space-y-4 p-5 rounded-2xl border bg-white dark:bg-neutral-900 dark:border-neutral-800 aria-[current=true]:ring-2 aria-[current=true]:ring-brand-coral"
                    >
                        {item.id === meeting && <p className="text-sm font-bold">Reunião selecionada</p>}
                        <div className="flex flex-wrap justify-between gap-3 items-center">
                            <div className="min-w-0 break-words space-y-1">
                                <p className="font-bold text-sm text-brand-coral">
                                    {when(item.start_at)} até {timeOf(item.end_at)}
                                </p>
                                <h3 className="font-bold text-lg">{item.subject}</h3>
                                <p className="text-sm">
                                    {item.agenda_hosts.label} com {item.guest_name} · {item.guest_email}
                                </p>
                                <p className="text-xs text-neutral-500">
                                    {[
                                        item.cancelled ? 'Cancelada' : history ? 'Encerrada' : 'Confirmada',
                                        item.notice_pending && 'E-mail pendente',
                                        item.sync_pending && 'Google pendente',
                                        item.project_id && 'Projeto #' + item.project_id,
                                    ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                </p>
                            </div>
                            {item.meet_url && !history && (
                                <a href={item.meet_url} target="_blank" rel="noreferrer" className={primary}>
                                    <Video size={16} />
                                    Entrar no Meet
                                </a>
                            )}
                        </div>
                        {associate === item.id ? (
                            <Association
                                item={item}
                                saving={saving}
                                setSaving={setSaving}
                                close={(changed) => {
                                    setAssociate('');
                                    if (changed) refresh();
                                }}
                            />
                        ) : (
                            <div className="flex flex-wrap gap-2">
                                {!saving && item.lead_id && canAccess(userRole, '/crm') && (
                                    <Link className={secondary} to={crmLeadPath(item.lead_id)}>Abrir lead no CRM</Link>
                                )}
                                <button className={secondary} onClick={() => setAssociate(item.id)}>
                                    Vincular
                                </button>
                                {!history && Date.parse(item.start_at) > Date.now() && (
                                    <>
                                        <button className={secondary} onClick={() => setEdit(item)}>
                                            Reagendar
                                        </button>
                                        <button className={secondary} onClick={() => cancel(item)}>
                                            Cancelar reunião
                                        </button>
                                    </>
                                )}
                            </div>
                        )}
                    </article>
                ))
            )}
            {list.length === 200 && <p className="text-sm">Exibindo as primeiras 200 reuniões.</p>}
        </fieldset>
    );
}
