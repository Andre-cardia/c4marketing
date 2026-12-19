import React from 'react';
import { businessDate, hasService, type CommercialConditions, type ServiceList } from '../../lib/commercialConditions';

const field = 'block w-full min-w-0 mt-1 px-3 py-2 border border-slate-300 rounded-lg bg-white text-slate-900';
export function CommercialFields({ services, value, onChange }: {
    services: ServiceList;
    value: CommercialConditions;
    onChange: (value: CommercialConditions) => void;
}) {
    const patch = (change: Partial<CommercialConditions>) => onChange({ ...value, ...change });
    return <fieldset className="space-y-4 text-sm min-w-0">
        <legend className="font-bold text-base">Condições comerciais</legend>
        <p className="text-slate-600 dark:text-slate-300">Visíveis na proposta. Não inclua contatos pessoais, senhas ou dados de acesso.</p>
        <label className="block">Validade da proposta (Brasília)
            <input type="date" required min={businessDate()} className={field} value={value.validUntil}
                onChange={e => patch({validUntil:e.target.value})} />
        </label>
        <label className="block">Entregas e frequência
            <textarea className={field} rows={3} maxLength={600} required value={value.deliveries}
                placeholder="Informe quantidades, formatos, reuniões, relatórios e o que fica de fora."
                onChange={e => patch({ deliveries:e.target.value })} />
        </label>
        {hasService(services, 'landing_page') && <label className="block">Integração e teste da página
            <textarea required maxLength={240} className={field} value={value.landingIntegration ?? ''}
                placeholder="Ex. formulário para o CRM do cliente, com teste de recebimento."
                onChange={e => patch({landingIntegration:e.target.value})} />
        </label>}
        <div className="grid gap-3 sm:grid-cols-2">
            {([['revisions','Revisões por entrega'], ['reviewDays','Resposta do cliente (dias úteis)'],
                ['correctionDays','Correção de descumprimento (dias úteis)'], ['handoverDays','Transição após término (dias úteis)']] as const)
                .map(([key,label]) => <label key={key}>{label}
                    <input type="number" required min={key==='revisions'?0:1} max={key==='revisions'?99:365}
                        className={field} value={Number.isFinite(value[key]) ? value[key] : ''}
                        onChange={e=>patch({[key]:e.target.valueAsNumber})}/>
                </label>)}
        </div>
        {hasService(services, 'traffic_management') && <div className="rounded-xl p-4 bg-slate-50 space-y-3">
            <label className="block font-semibold">Autorização da verba de mídia
                <select className={field} value={value.media?'limits':'pending'}
                    onChange={e=>patch({media:e.target.value==='limits'?{google:0,meta:0}:undefined})}>
                    <option value="pending">Aprovar por escrito antes da ativação</option>
                    <option value="limits">Propor tetos mensais no contrato</option>
                </select>
            </label>
            {value.media ? <>
                <div className="grid gap-3 sm:grid-cols-2">
                    {(['google','meta'] as const).map(k=><label key={k}>Teto {k==='google'?'Google Ads':'Meta Ads'} (R$)
                        <input required type="number" min="0" step="0.01" className={field}
                            value={Number.isFinite(value.media[k])?value.media[k]:''}
                            onChange={e=>patch({media:{...value.media,[k]:e.target.valueAsNumber}})}/>
                    </label>)}
                </div>
                <p>Zero impede a ativação do canal. Os tetos exigem confirmação do cliente e as duas assinaturas.</p>
            </> : <p>A estimativa não autoriza gastos. Aguardar a aprovação dos valores por canal.</p>}
        </div>}
    </fieldset>;
}
