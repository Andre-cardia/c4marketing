import React from 'react';

const steps = [
    ['planning','Planejamento'],['creatives','Criativos'],['execution','Execução'],
    ['optimization','Otimização'],['finalization','Finalização'],
];
const state:Record<string,string> = {active:'Ativa',paused:'Pausada',ended:'Encerrada'};
const stage:Record<string,string> = {pending:'Pendente',in_progress:'Em andamento',completed:'Concluída'};
const channels:Record<string,string> = {google_ads:'Google Ads',meta_ads:'Meta Ads',linkedin_ads:'LinkedIn Ads',tiktok_ads:'TikTok Ads'};

export function TrafficProjectView({campaigns}:{campaigns:any[]}) {
    return <div className="p-5 rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <h3 className="font-bold">Campanhas ativas · {campaigns.filter(c => c.status === 'active').length}</h3>
        {!campaigns.length && <p className="mt-2 text-sm">Nenhuma campanha criada.</p>}
        {campaigns.map(campaign =>
            <details key={campaign.id} className="mt-4 border-t border-neutral-200 dark:border-neutral-800 pt-3">
                <summary className="cursor-pointer break-words">
                    {campaign.name} · {channels[campaign.platform] || campaign.platform} · {state[campaign.status] || 'Situação indisponível'}
                </summary>
                <ul className="mt-3 space-y-2 text-sm">
                    {steps.map(([key,label]) => {
                        const step = campaign.timeline?.find((s:{step_key:string})=>s.step_key === key);
                        return <li key={key} className="flex flex-wrap justify-between gap-3">
                            <span>{label}</span><strong>{stage[step?.status] || 'Sem registro'}</strong>
                        </li>;
                    })}
                </ul>
            </details>
        )}
    </div>;
}
