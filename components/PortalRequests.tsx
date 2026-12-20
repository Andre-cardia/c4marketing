import { AccessHelp } from './AccessHelp';
import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

const labels = {pending:'Recebido', reviewing:'Em análise', contact:'Aguardando contato', closed:'Atendimento encerrado'};
type Request = {id:string; requested_at:string; updated_at:string; email:string|null; state:keyof typeof labels};
export default function PortalRequests({management=false, compact=false}:{management?:boolean;compact?:boolean}) {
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
    const content = <div role="region" aria-label="Revisões de acesso" className="rounded-xl border border-neutral-300 dark:border-neutral-600 p-4 space-y-2 text-sm">
        <h2 className="font-bold">{management ? 'Pedidos de acesso ao portal' : 'Revisão de acesso'}</h2>
        {error ? <p role="alert">Não foi possível confirmar os pedidos. Atualize antes de continuar.</p>
        : busy ? <p role="status">Consultando pedidos…</p> : <>
            {management && !rows.length && <p>Nenhum pedido em aberto.</p>}
            {rows.map(row=><div key={row.id} className="space-y-2 border-t pt-2 break-words">
                {management && <strong>{row.email || 'Conta indisponível'}</strong>}
                <p role="status">Protocolo {row.id.slice(0,8).toUpperCase()} · {labels[row.state]} · {new Date(row.updated_at).toLocaleString('pt-BR')}</p>
                {management ? <>
                    <p>Confirme o representante por fonte independente. Use “Conferir titularidade” no contrato. Encerrar o pedido não libera acesso.</p>
                    <div className="flex flex-wrap gap-x-4">
                        {row.state==='pending' ? <button className={button} onClick={()=>refresh('reviewing',row)}>Iniciar análise</button> :
                        <>
                            {row.state==='reviewing' && <button className={button} onClick={()=>refresh('contact',row)}>Aguardar contato</button>}
                            <button className={button} onClick={()=>{if(window.confirm('Encerrar este atendimento? Os vínculos permanecem inalterados.')) void refresh('closed',row)}}>Encerrar pedido</button>
                        </>}
                    </div>
                </> : <p>{row.state==='contact' ? 'Escreva para a equipe C4 com o número do protocolo.' : row.state==='closed' ? 'Atualize as entregas. Se precisar, abra outro pedido.' : 'A equipe C4 vai conferir sua conta. Você pode consultar o andamento aqui.'}</p>}
            </div>)}
            {!management && (!rows.length || rows[0].state==='closed') &&
                <button className="c4-primary" onClick={()=>refresh('request')}>Registrar pedido no portal</button>}
        </>}
        <button disabled={busy} className={button} onClick={()=>refresh()}>Atualizar pedidos</button>
        {!management && <AccessHelp portal protocol={rows[0]?.id.slice(0,8).toUpperCase()} />}
    </div>;
    if (!compact || management || error || rows.some(row => row.state !== 'closed')) return content;
    return <details className="my-3">
        <summary className="font-semibold underline cursor-pointer py-3">Falta um contrato ou uma entrega? Revisar acesso</summary>
        {content}
    </details>;
}
