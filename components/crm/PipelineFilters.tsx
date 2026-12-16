import React, { useState } from 'react';
import { Filter, Search } from 'lucide-react';
import { CRMStage, CRMUser, getCRMUserLabel } from '../../lib/crm';

export const emptyFilters = {
    search: '', owner: '', stage: '', source: '', temperature: '', dateFrom: '', dateTo: '',
};

type Filters = typeof emptyFilters;
type Props = {
    compact: boolean;
    filters: Filters;
    onChange: (filters: Filters) => void;
    users: CRMUser[];
    stages: CRMStage[];
};

const field = 'h-9 w-full px-3 text-[11px] rounded-c4 border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-800 dark:text-white outline-none focus:border-brand-coral transition-colors';

export default function PipelineFilters({ compact, filters, onChange, users, stages }: Props) {
    const [open, setOpen] = useState(false);
    const active = Object.entries(filters).some(([key, value]) => key !== 'search' && !!value);
    const bind = (key: keyof Filters) => ({
        value: filters[key],
        onChange: (event: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>) =>
            onChange({ ...filters, [key]: event.target.value }),
    });

    return (
        <section className="c4-panel p-3 space-y-2.5" aria-label="Filtros do pipeline">
            {!compact && <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-[0.16em] text-neutral-400 font-bold">
                <Filter size={12} />Filtros
            </div>}
            <div className={compact ? 'space-y-3' : 'grid gap-2 md:grid-cols-2 xl:grid-cols-4'}>
                <div className={compact ? 'crm-tools' : 'contents'}>
                    <label className={compact ? 'c4-search' : 'relative'}>
                        <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-neutral-400" />
                        <input {...bind('search')} aria-label="Buscar por nome, empresa ou contato"
                            placeholder={compact ? 'Buscar lead' : 'Buscar por nome, empresa ou contato'}
                            className={field + ' pl-8'} />
                    </label>
                    {compact && <button aria-expanded={open} aria-controls="crm-filters" data-active={active}
                        onClick={() => setOpen(current => !current)}>
                        <Filter size={16} />Filtros
                    </button>}
                </div>
                <div id="crm-filters" hidden={compact && !open} className={!compact ? 'contents' : open ? 'grid gap-2' : ''}>
                    <select aria-label="Responsável" {...bind('owner')} className={field}>
                        <option value="">Todos os responsáveis</option>
                        {users.map(user => <option key={user.id} value={user.id}>{getCRMUserLabel(user)}</option>)}
                    </select>
                    <select aria-label="Etapa" {...bind('stage')} className={field}>
                        <option value="">Todos os estágios</option>
                        {stages.map(stage => <option key={stage.id} value={stage.id}>{stage.name}</option>)}
                    </select>
                    <select aria-label="Origem" {...bind('source')} className={field}>
                        <option value="">Todas as origens</option>
                        <option value="indicacao">Indicação</option>
                        <option value="trafego_pago">Tráfego pago</option>
                        <option value="organico">Orgânico</option>
                        <option value="prospeccao">Prospecção</option>
                        <option value="site">Site</option>
                        <option value="evento">Evento</option>
                        <option value="outro">Outro</option>
                    </select>
                    <select aria-label="Temperatura" {...bind('temperature')} className={field}>
                        <option value="">Todas as temperaturas</option>
                        <option value="frio">Frio</option>
                        <option value="morno">Morno</option>
                        <option value="quente">Quente</option>
                    </select>
                    {(['dateFrom', 'dateTo'] as const).map(key => {
                        const label = key === 'dateFrom' ? 'Abertura a partir de' : 'Abertura até';
                        return <label key={key} className="min-w-0">
                            {compact && <span className="text-sm font-semibold">{label}</span>}
                            <input type="date" aria-label={label} {...bind(key)} className={field} />
                        </label>;
                    })}
                    <button onClick={() => onChange(emptyFilters)}
                        className="h-9 px-3 rounded-c4 border border-dashed border-neutral-300 dark:border-neutral-700 text-sm font-bold text-neutral-500 hover:text-brand-coral hover:border-brand-coral">
                        Limpar filtros
                    </button>
                </div>
            </div>
        </section>
    );
}
