import React, { useSyncExternalStore } from 'react';
import { ArrowLeft, ChevronRight, Clock, RefreshCw } from 'lucide-react';
import { CRMLead, CRMStage, CRM_STAGE_STYLES, formatCRMDateTime } from '../../lib/crm';
import './compact.css';

const narrow = window.matchMedia('(max-width: 1023px)');
function subscribe(onChange: () => void) {
    narrow.addEventListener('change', onChange);
    return () => narrow.removeEventListener('change', onChange);
}

export function useCompactCRM() {
    return useSyncExternalStore(subscribe, () => narrow.matches);
}

export function LeadList({ leads, stages, onOpen }: {
    leads: CRMLead[];
    stages: Map<string, CRMStage>;
    onOpen: (id: string) => void;
}) {
    return (
        <section aria-label="Oportunidades" className="c4-panel crm-list">
            {!leads.length && <p role="status">Nenhuma oportunidade encontrada.</p>}
            {leads.map(lead => {
                const stage = stages.get(lead.stage_id);
                return (
                    <button key={lead.id} onClick={() => onOpen(lead.id)} data-lead={lead.id}>
                        <span>
                            <strong>{lead.company_name}</strong>
                            {lead.name}
                            <small>
                                {stage && <i style={{ backgroundColor: CRM_STAGE_STYLES[stage.key]?.borderColor }} />}
                                {stage?.name || 'Sem etapa'}
                                {lead.next_follow_up_at && <><Clock size={14} />{formatCRMDateTime(lead.next_follow_up_at)}</>}
                            </small>
                        </span>
                        <ChevronRight size={18} aria-hidden />
                    </button>
                );
            })}
        </section>
    );
}

export type LeadPanel = 'actions' | 'contact' | 'history';

export function LeadNavigation({ onBack, onRefresh, conversation }: { onBack: () => void; onRefresh: () => void; conversation?: React.ReactNode }) {
    return (
        <nav className="crm-return" aria-label="Navegação da oportunidade">
            <button onClick={onBack}><ArrowLeft size={18} />Voltar ao pipeline</button>
            {conversation}
            <button aria-label="Atualizar oportunidade" onClick={onRefresh}><RefreshCw size={18} /></button>
        </nav>
    );
}

export function LeadSections({ panel, onChange }: { panel: LeadPanel; onChange: (panel: LeadPanel) => void }) {
    const sections = [['actions', 'Atividades'], ['contact', 'Dados'], ['history', 'Histórico']] as const;
    return (
        <div className="crm-sections" role="group" aria-label="Seções da oportunidade">
            {sections.map(([id, label]) => (
                <button key={id} aria-pressed={panel === id} onClick={() => onChange(id)}>{label}</button>
            ))}
        </div>
    );
}
