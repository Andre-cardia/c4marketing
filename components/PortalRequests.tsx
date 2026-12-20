import { useUserRole } from '../lib/UserRoleContext';
import { AccessHelp } from './AccessHelp';
import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

const labels = {pending:'Recebido', reviewing:'Em análise', contact:'Aguardando contato', closed:'Atendimento encerrado'};
type Request = {id:string; requested_at:string; updated_at:string; email:string|null; state:keyof typeof labels};
export default function PortalRequests({management=false, compact=false}:{management?:boolean;compact?:boolean}) {
    const {profileId,email} = useUserRole();
    const account = JSON.stringify([profileId,email,management]);
    return <Queue key={account} management={management} compact={compact}/>;
}

function Queue({management,compact}:{management:boolean;compact:boolean}) {
    const [rows,setRows] = useState<Request[]>([]);
    const [busy,setBusy] = useState(true);
    const [error,setError] = useState(false);
    const refresh = async (action='list', row?:Request) => {
        setBusy(true);
        try {
            const {data,error} = await supabase.rpc('portal_access_queue',{
                p_action:action, p_request:row?.id ?? null, p_previous:row?.state ?? null
            });
            if (error || !Array.isArray(data) || data.some(x=>!x?.id || !Object.hasOwn(labels,x.state)) ||
                (action==='request' && !data.length)) throw new Error();
            setRows(data);
            setError(false);
        } catch { setError(true); }
        finally { setBusy(false); }
    };
    useEffect(()=>{void refresh()},[]);
    const button = 'min-h-11 font-semibold underline disabled:opacity-60';
    const feedback = error ? <p role="alert">Não foi possível confirmar os pedidos. Atualize antes de continuar.</p>
        : busy ? <p role="status">Consultando pedidos…</p> : null;
    const update = <button disabled={busy} className={button} onClick={()=>refresh()}>Atualizar pedidos</button>;
    const region = 'rounded-xl border border-neutral-300 dark:border-neutral-600 p-3 space-y-2 text-sm';
    const status = (row:Request) => <p role="status" className="break-words">
        {(busy || error) && 'Último estado confirmado · '}Protocolo {row.id.slice(0,8).toUpperCase()} · <strong>{labels[row.state]}</strong> · {new Date(row.updated_at).toLocaleString('pt-BR')}
    </p>;
    if (!management) {
        const row = rows[0];
        const request = <button className="c4-primary" disabled={busy || error}
            onClick={()=>refresh('request')}>Registrar pedido no portal</button>;
        const panel = <div role="region" aria-label="Revisões de acesso" className={region}>
            <h2 className="font-bold">Revisão de acesso</h2>
            {row && status(row)}
            {feedback}
            {row?.state==='contact' && <p>Escreva para a equipe C4 com o número do protocolo.</p>}
            {row?.state==='closed' && <p>Atualize as entregas para conferir o resultado.</p>}
            {!row && !busy && !error && request}
            <div className="flex flex-wrap items-baseline gap-x-4">
                {update}
                <details>
                    <summary className="cursor-pointer font-semibold underline py-3">
                        {row?.state==='closed' ? 'Ajuda e novo pedido' : 'Ajuda e contato'}
                    </summary>
                    {row && row.state!=='closed' && <p>A equipe C4 vai conferir sua conta. Você pode consultar o andamento aqui.</p>}
                    <AccessHelp portal protocol={row?.id.slice(0,8).toUpperCase()} />
                    {row?.state==='closed' && request}
                </details>
            </div>
        </div>;
        if (!compact || error || row) return panel;
        return <details className="my-3">
            <summary className="font-semibold underline cursor-pointer py-3">Falta um contrato ou uma entrega? Revisar acesso</summary>
            {panel}
        </details>;
    }
    return <div role="region" aria-label="Revisões de acesso" className={region}>
        <h2 className="font-bold">Pedidos de acesso ao portal</h2>
        {feedback}
        {!error && !busy && !rows.length && <p>Nenhum pedido em aberto.</p>}
        {rows.map(row=><div key={row.id} className="space-y-2 border-t pt-2 break-words">
            <strong>{row.email || 'Conta indisponível'}</strong>
            {status(row)}
            {!busy && !error && <>
                    <p>Confirme o representante por fonte independente. Use “Conferir titularidade” no contrato. Encerrar o pedido não libera acesso.</p>
                    <div className="flex flex-wrap gap-x-4">
                        {row.state==='pending' ? <button className={button} onClick={()=>refresh('reviewing',row)}>Iniciar análise</button> :
                        <>
                            {row.state==='reviewing' && <button className={button} onClick={()=>refresh('contact',row)}>Aguardar contato</button>}
                            <button className={button} onClick={()=>{if(window.confirm('Encerrar este atendimento? Os vínculos permanecem inalterados.')) void refresh('closed',row)}}>Encerrar pedido</button>
                        </>}
                    </div>
            </>}
        </div>)}
        {update}
    </div>;
}
