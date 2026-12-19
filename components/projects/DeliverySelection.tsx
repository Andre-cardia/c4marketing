import React, { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { servicesList } from '../../modules/operacao/public';

type Option = {number:number; delivery?:string; label:string};

// Links anteriores ao identificador de entrega não podem escolher entre itens repetidos.
export function DeliverySelection({children}:{children:React.ReactNode}) {
    const {pathname,search} = useLocation();
    return <DeliveryResolver key={pathname+search}>{children}</DeliveryResolver>;
}
function DeliveryResolver({children}:{children:React.ReactNode}) {
    const {id} = useParams();
    const {pathname,search,state} = useLocation();
    const service = servicesList.find(s=>s.path===pathname.split('/')[3]);
    const [items,setItems] = useState<Option[]|null>();
    const [retry,setRetry] = useState(0);
    const params = new URLSearchParams(search);
    const explicit = params.getAll('delivery').length===1 && !!params.get('delivery')?.trim();
    useEffect(()=>{
        if(explicit || !service || !id) return;
        let active=true;
        async function load(){
            setItems(undefined);
            const {data,error}=await supabase.from('operational_projects').select('services,deliveries')
                .eq('id',id).eq('archived',false).maybeSingle();
            if(!active) return;
            if(error || !Array.isArray(data?.services)) {setItems(null);return;}
            const choices:Option[]=[];
            data.services.forEach((s:any,index:number)=>{
                if((s?.id ?? s)!==service?.id) return;
                const delivery=data.deliveries?.find((d:any)=>d.item_number===index+1 && d.service_id===service?.id);
                choices.push({number:index+1,delivery:delivery?.id,label:typeof s.details==='string'?s.details:service!.label});
            });
            setItems(choices);
        }
        load().catch(()=>{if(active)setItems(null)});
        return ()=>{active=false};
    },[id,service,explicit,retry]);
    if (params.has('delivery') && !explicit) return <Link to={pathname} replace>Escolher uma entrega válida</Link>;
    if(explicit || !service || !id || items?.length===1) return <>{children}</>;
    if(items===undefined)return <p role="status">Conferindo os itens do contrato…</p>;
    return <section className="c4-panel p-6 space-y-4">
        <h1 className="font-bold text-xl">{items?.length ? 'Escolha a entrega' : 'Entrega indisponível'}</h1>
        <p>Contrato #{id} · {service.label}</p>
        {items?.map(item=> <div key={item.number}>
            {item.delivery ? <Link className="c4-secondary" replace state={state}
                to={pathname+'?delivery='+encodeURIComponent(item.delivery)}>Item {item.number} · {item.label}</Link>
                : <p>Item {item.number} · Aguardando preparação</p>}
        </div>)}
        {!items && <button className="c4-secondary" onClick={()=>setRetry(n=>n+1)}>Tentar novamente</button>}
        <Link className="block underline" to="/projects">Voltar aos projetos</Link>
    </section>;
}
