import React from 'react';
import { Link } from 'react-router-dom';
import { serviceLabel, stages, type Progress } from '../../../modules/operacao/public';
import { formPath } from '../../../modules/externalForms/public';

export function DeliverySummary({item,preview}:{item:Progress;preview:boolean}) {
    const service = item.service_id === 'website' ? 'website' : item.service_id === 'traffic_management' ? 'traffic' : null;
    const survey = service && item.survey_status === 'pending' && !item.has_survey;
    const access = service && item.account_setup_status === 'pending' && !item.has_access;
    const link = !service || !item.provisioned ? null :
        survey ? formPath(`${service}-survey`,item.id) : access ? formPath(`${service}-access`,item.id) : null;
    const label = survey ? 'Responder pesquisa inicial' : 'Preencher acessos';
    const next = item.next_action || (!item.provisioned ? 'A equipe está preparando esta entrega.'
        : link ? 'Aguardamos suas informações para iniciar o trabalho.'
        : service && (item.survey_status === 'pending' || item.account_setup_status === 'pending') ?
            'A equipe vai validar as informações recebidas.'
        : item.service_id === 'landing_page' ? 'Confira os passos da página abaixo.'
        : 'A equipe vai confirmar a próxima etapa.');
    return <div className="mb-3 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 md:p-7 break-words">
        <div className="flex flex-wrap items-center gap-3 justify-between">
            <h2 className="text-xl font-bold">{serviceLabel(item.service_id)} · Item {item.item_number}</h2>
            <span className="text-sm font-semibold">{item.version ? stages[item.stage] : 'Aguardando atualização da equipe'}</span>
        </div>
        {item.description && <p className="mt-3 whitespace-pre-wrap">{item.description}</p>}
        <div className="grid gap-4 sm:grid-cols-3 mt-5 text-sm">
            <div><p className="text-neutral-500 dark:text-neutral-400">Responsável</p><strong>{item.owner_name}</strong></div>
            <div className="sm:col-span-2"><p className="text-neutral-500 dark:text-neutral-400">Próxima ação</p><strong>{next}</strong></div>
        </div>
        {item.changed_at && <p className="mt-3 text-sm">Atualizado em {new Date(item.changed_at).toLocaleString('pt-BR')}</p>}
        {link && <div className="mt-4">{preview ? <p>Próxima ação do cliente · {label}</p> :
            <Link className="c4-primary" to={link}>{label}</Link>}</div>}
        {!preview && service && item.provisioned && <div className="mt-3 space-y-2">
            {item.survey_status === 'pending' && item.has_survey &&
                <Link className="block underline" to={formPath(`${service}-survey`,item.id)!}>Revisar pesquisa</Link>}
            {item.account_setup_status === 'pending' && item.has_access &&
                <Link className="block underline" to={formPath(`${service}-access`,item.id)!}>Revisar guia de acessos</Link>}
        </div>}
    </div>;
}
