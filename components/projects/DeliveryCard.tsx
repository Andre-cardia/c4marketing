import React, {useEffect, useState} from 'react';
import {useParams, useSearchParams} from 'react-router-dom';
import {LeaveDelivery, ProjectQueueLink, ProjectService} from './ProjectQueue';
import {deliveryDraftKey, readDraft, storeDraft} from '../../lib/deliverySession';
import {useUserRole} from '../../lib/UserRoleContext';
import PageHeading from '../PageHeading';
import {deliveryProgress, projectChoices, publishProgress, stages, serviceLabel, type Progress} from '../../modules/operacao/public';
import {getCompanyDisplayName} from '../../lib/utils';

export function CommonService({service}: {service: string}) {
    const {id} = useParams();
    const [params] = useSearchParams();
    const delivery = params.get('delivery');
    return <ProjectService><div className="c4-service">
        <PageHeading section={<ProjectQueueLink />} title={serviceLabel(service)} />
        <DeliveryCard key={id + ':' + delivery} contract={id || ''} service={service} delivery={delivery}/>
    </div></ProjectService>;
}

export function DeliveryCard({contract, service, delivery}: {contract:string; service:string; delivery:string | null}) {
    const {profileId} = useUserRole();
    const [record,setRecord] = useState<Progress | null>();
    const [error,setError] = useState(false);
    const [revision,reload] = useState(0);
    useEffect(() => {
        let active = true;
        setRecord(undefined);
        setError(false);
        deliveryProgress(contract,service,delivery)
            .then(p => { if (active) setRecord(p); })
            .catch(() => { if (active) setError(true); });
        return () => { active = false; };
    },[contract,service,delivery,revision]);
    if (error || record === null) return <div className="c4-panel p-5 space-y-3" role="alert">
        <p>{error ? 'Não foi possível consultar a ficha.' : 'Entrega não localizada entre os projetos ativos.'}</p>
        <button className="c4-secondary" onClick={() => reload(n => n+1)}>Recarregar ficha</button>
    </div>;
    if (!record) return <p role="status">Carregando ficha…</p>;
    if (!profileId) return <p role="alert">Perfil indisponível. Entre novamente para consultar a ficha.</p>;
    const draftKey = deliveryDraftKey(profileId, record);
    return <Editor key={draftKey} record={record} draftKey={draftKey}/>;
}

function Editor({record,draftKey}: {record:Progress; draftKey:string}) {
    const leave = React.useContext(LeaveDelivery);
    const [draft] = useState(() => readDraft(draftKey, stages));
    const [baseVersion,setBaseVersion] = useState(draft?.version ?? record.version);
    const [stored,setStored] = useState(true);
    const [item,setItem] = useState(record);
    const [owners,setOwners] = useState<Awaited<ReturnType<typeof projectChoices>>['owners']>();
    const [editing,setEditing] = useState(!!draft);
    const [failure,setFailure] = useState('');
    const [saving,setSaving] = useState(false);
    const [owner,setOwner] = useState(draft?.owner ?? '');
    const [stage,setStage] = useState(draft?.stage ?? item.stage);
    const [next,setNext] = useState(draft?.next ?? '');
    const [compared,setCompared] = useState(!!draft && draft.version !== item.version);
    const dirty = editing && (owner !== (item.owner_id || '') || stage !== item.stage || next !== (item.next_action || ''));
    useEffect(() => {
        setStored(storeDraft(draftKey, dirty ? {owner, stage, next, version:baseVersion} : null));
    }, [draftKey, dirty, owner, stage, next, baseVersion]);
    useEffect(() => {
        if (!dirty || stored) return;
        const warn = (event: BeforeUnloadEvent) => event.preventDefault();
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [dirty, stored]);
    const discard = React.useCallback(() => {
        if (saving) return false;
        if (dirty && !window.confirm('Descartar o rascunho desta entrega? Cancele para continuar editando.')) return false;
        storeDraft(draftKey, null);
        setEditing(false);
        return true;
    }, [draftKey, dirty, saving]);
    useEffect(() => {
        if (!leave) return;
        leave.current = discard;
        return () => { leave.current = null; };
    }, [leave, discard]);
    async function refresh() {
        setSaving(true);
        try {
            const current = await deliveryProgress(String(item.acceptance_id),item.service_id,item.id);
            if (!current) throw new Error();
            setItem(current);
            setCompared(true);
            setFailure('');
        } catch { setFailure('Versão atual indisponível. Seu rascunho foi mantido.'); }
        finally { setSaving(false); }
    }
    const [confirmed,setConfirmed] = useState(false);
    const [attempt, retry] = useState(0);
    useEffect(() => {
        if (!editing) return;
        let active = true;
        setFailure('');
        setOwners(undefined);
        projectChoices().then(({owners}) => {
            if (active) setOwners(owners);
        }).catch(() => { if (active) setFailure('Responsáveis indisponíveis.'); });
        return () => { active = false; };
    },[editing,attempt]);
    const person = owners?.find(o => o.id === owner);
    async function submit(e: React.FormEvent) {
        e.preventDefault();
        if (!person || !next.trim() || saving) return;
        setSaving(true);
        setCompared(false);
        setFailure('');
        try {
            const receipt = await publishProgress(item,owner,stage,next);
            setItem({...item, stage, owner_id:owner, owner_name:person.name, next_action:next.trim(),
                version:receipt.version,changed_at:receipt.changed_at});
            storeDraft(draftKey, null);
            setConfirmed(true);
            setEditing(false);
        } catch(e) { setFailure((e as Error).message); }
        finally { setSaving(false); }
    }
    return <section className="c4-panel c4-delivery-card" aria-label="Ficha da entrega">
        <header>
            <div>
                <p>Contrato #{item.acceptance_id} · Item {item.item_number}</p>
                <h2>{getCompanyDisplayName(item.company_name,item.company_alias)} · {serviceLabel(item.service_id)}</h2>
            </div>
            {!editing && <button className="c4-secondary" onClick={() => {
                setBaseVersion(item.version);
                setStage(item.stage); setOwner(item.owner_id || ''); setNext(item.next_action || '');
                setConfirmed(false); setCompared(false); setEditing(true);
            }}>Atualizar entrega</button>}
        </header>
        <p>Responsável pelo contrato · <strong>{item.contract_owner_name || 'A definir pela gestão'}</strong></p>
        {item.description && <p className="whitespace-pre-wrap">{item.description}</p>}
        {editing ? <form onSubmit={submit}>
            {dirty && <p role="status" className="mb-3 text-sm">{stored
                ? 'Rascunho nesta aba. Você pode sair e retomar a edição antes de publicar.'
                : 'Rascunho em memória. Evite recarregar a página antes de publicar.'}</p>}
            {compared && <div className="mb-4 p-3 rounded-lg border" role="status">
                <strong>Versão publicada · {item.owner_name} · {stages[item.stage]}</strong>
                <p>{item.next_action}</p>
                <p>Seu rascunho foi mantido abaixo. Confira as diferenças antes de publicar.</p>
            </div>}
            <fieldset disabled={saving}>
                <label>Responsável pela próxima ação<select aria-label="Responsável" aria-description="Pessoa encarregada da próxima ação publicada no portal" required value={person?.id || ''} onChange={e => setOwner(e.target.value)}>
                    <option value="">{owners ? 'Selecione um responsável' : 'Buscando equipe…'}</option>
                    {owners?.map(o => <option key={o.id} value={o.id}>{o.name} · {o.email}</option>)}
                </select></label>
                <label>Situação<select aria-label="Situação" value={stage} onChange={e => setStage(e.target.value as Progress['stage'])}>
                    {Object.entries(stages).map(([key,text]) => <option key={key} value={key}>{text}</option>)}
                </select></label>
                <label>Próxima ação visível ao cliente<textarea value={next} required maxLength={320}
                    placeholder="Indique quem deve fazer o quê e até quando." onChange={e => setNext(e.target.value)}/></label>
            </fieldset>
            {owners?.length === 0 && <p role="alert">Nenhum responsável disponível.</p>}
            {failure && <p role="alert">{failure}{' '}
                {owners ? <button type="button" className="underline" disabled={saving} onClick={refresh}>Consultar versão atual</button> :
                    <button type="button" className="underline" onClick={() => retry(n=>n+1)}>Recarregar equipe</button>}</p>}
            <footer><button type="button" disabled={saving} className="c4-secondary" onClick={discard}>{dirty ? 'Descartar rascunho' : 'Cancelar'}</button>
                <button className="c4-primary" disabled={saving || !person || !next.trim()}>{saving ? 'Publicando…' : 'Publicar no portal'}</button>
            </footer>
        </form> : <>
            <dl><div><dt>Situação</dt><dd>{item.version ? stages[item.stage] : 'Aguardando atualização'}</dd></div>
                <div><dt>Responsável pela próxima ação</dt><dd>{item.owner_id ? item.owner_name : 'A definir'}</dd></div>
                <div><dt>Próxima ação</dt><dd>{item.next_action || 'Publicar a primeira atualização da entrega.'}</dd></div>
            </dl>
            {confirmed && <p role="status">Atualização confirmada.</p>}
            {item.changed_at && <p>Atualizado em {new Date(item.changed_at).toLocaleString('pt-BR')}</p>}
        </>}
    </section>;
}
