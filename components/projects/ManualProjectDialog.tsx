import React, { useEffect, useRef, useState } from 'react';
import { createManualProject, transferManualProject, type ManualProject, projectChoices } from '../../modules/operacao/public';

type Props = { project?: ManualProject; close: () => void; created: (title: string, archived: boolean) => void };

export default function ManualProjectDialog({close, created, project}: Props) {
    const dialog = useRef<HTMLDialogElement>(null);
    const intent = useRef({key:'', id:''});
    const [options, setOptions] = useState<Awaited<ReturnType<typeof projectChoices>>>();
    const [error, setError] = useState('');
    const [title, setTitle] = useState('');
    const [organization, setOrganization] = useState('');
    const [name, setName] = useState('');
    const [owner, setOwner] = useState('');
    const [saving, setSaving] = useState(false);
    const [revision, setRevision] = useState(0);
    useEffect(() => {
        dialog.current?.showModal();
        let ignore = false;
        setError('');
        setOptions(undefined);
        projectChoices().then(result => {
            if (ignore) return;
            setOptions(result);
            if (!result.organizations.length) setOrganization('new');
            else if (organization !== 'new' && !result.organizations.some(o => o.id === organization)) setOrganization('');
            if (!result.owners.some(o => o.id === owner)) setOwner('');
        }).catch(() => { if (!ignore) setError('Não foi possível carregar as opções.'); });
        return () => { ignore = true; };
    }, [revision]);

    const ready = owner && options && (project ? owner !== project.owner_id
        : title.trim() && organization && (organization !== 'new' || name.trim()));
    async function submit(event: React.FormEvent) {
        event.preventDefault();
        if (!ready || saving) return;
        const existing = organization === 'new' ? null : organization;
        const newName = existing ? null : name.trim();
        const key = JSON.stringify([title.trim(),existing,newName,owner]);
        if (intent.current.key !== key) intent.current = {key, id: crypto.randomUUID()};
        setSaving(true);
        setError('');
        try {
            if (project) {
                await transferManualProject(project,owner);
                created(project.title,project.archived);
                return;
            }
            const archived = await createManualProject(intent.current.id, title, existing, newName, owner);
            created(title.trim(), archived);
        } catch (e) {
            setError((e as Error).message);
            setSaving(false);
        }
    }

    return <dialog className="c4-panel c4-project-dialog" ref={dialog} aria-labelledby="manual-project-title"
        onCancel={event => { event.preventDefault(); if (!saving) close(); }}>
        <form onSubmit={submit}>
            <h2 id="manual-project-title">{project ? 'Trocar responsável' : 'Projeto interno'}</h2>
            {project ? <p>{project.title} · {project.company_name}<br/>Responsável atual · {project.responsible_name}</p> : <p>Organize uma atividade interna para um cliente. Esta opção não gera contrato, cobrança, convite, portal ou quadro.</p>}
            <fieldset disabled={saving || !options}>
                {!project && <>
                <label>Nome do projeto
                    <input required maxLength={140} placeholder="Ex. Revisão de identidade visual" value={title}
                        onChange={e => setTitle(e.target.value)} />
                </label>
                <label>Cliente
                    <select aria-label="Cliente" required value={organization} onChange={e => setOrganization(e.target.value)}>
                        <option value="">Selecione um cliente</option>
                        {options?.organizations.map(o => <option key={o.id} value={o.id}>{o.name} · {o.id.slice(0,8)}</option>)}
                        <option value="new">Cadastrar novo cliente</option>
                    </select>
                </label>
                {organization === 'new' && <label>Nome do novo cliente
                    <input required maxLength={160} value={name} onChange={e => setName(e.target.value)} />
                </label>}
                </>}
                <label>Responsável da equipe
                    <select aria-label="Responsável da equipe" required value={owner} onChange={e => setOwner(e.target.value)}>
                        <option value="">Selecione o responsável</option>
                        {options?.owners.map(o => <option key={o.id} value={o.id}>{o.name} · {o.email}</option>)}
                    </select>
                </label>
            </fieldset>
            {!options && !error && <p role="status">Carregando opções…</p>}
            {(error || options?.owners.length === 0) && <p role="alert">
                {error || 'Não há responsáveis ativos disponíveis.'}{' '}
                <button type="button" disabled={saving} className="underline" onClick={() => setRevision(v => v + 1)}>Atualizar opções</button>
            </p>}
            <footer>
                <button className="c4-secondary" type="button" disabled={saving} onClick={close}>Cancelar</button>
                <button className="c4-primary" type="submit" disabled={!ready || saving}>{saving ? 'Salvando…' : project ? 'Confirmar troca' : 'Criar projeto'}</button>
            </footer>
        </form>
    </dialog>;
}
