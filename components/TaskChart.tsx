import React, { useMemo } from 'react';
import { ChartColumn } from 'lucide-react';

const series = [
    ['backlog', 'Backlog', '#a6adbd'],
    ['in_progress', 'Em execução', '#ee4851'],
    ['approval', 'Em aprovação', '#e9a22e'],
    ['done', 'Concluídas', '#219868'],
] as const;

type Counts = Record<typeof series[number][0], number>;
type Props = {
    today: string;
    summary?: Record<string, Counts>;
    tasks: { status: string; due_date?: string | null }[];
    loading: boolean;
    error: boolean;
};

export default function TaskChart({ today, summary, tasks, loading, error }: Props) {
    const months = useMemo(() => {
        // taskMetrics already limits this list to dated tasks with chartable statuses.
        const byMonth: Record<string, Counts> = {};
        if (!summary) {
            for (const task of tasks) {
                if (!task.due_date) continue;
                const key = task.due_date.slice(0, 7);
                const counts = byMonth[key] ??= { backlog: 0, in_progress: 0, approval: 0, done: 0 };
                if (Object.hasOwn(counts, task.status)) counts[task.status as keyof Counts]++;
            }
        }
        const [year, month] = today.split('-').map(Number);
        return Array.from({ length: 6 }, (_, i) => {
            const date = new Date(Date.UTC(year, month - 2 + i, 1));
            const key = date.toISOString().slice(0, 7);
            const label = date.toLocaleDateString('pt-BR', { month: 'short', timeZone: 'UTC' }).replace('.', '');
            const counts = (summary ?? byMonth)[key] ?? { backlog: 0, in_progress: 0, approval: 0, done: 0 };
            const total = series.reduce((sum, [status]) => sum + counts[status], 0);
            return { key, label, counts, total };
        });
    }, [today, summary, tasks]);

    const max = Math.max(...months.flatMap(m => series.map(([status]) => m.counts[status])));
    const step = Math.ceil(max / 4);
    const empty = loading ? 'Carregando tarefas...' : error ? 'Gráfico indisponível.' :
        !max ? 'Nenhuma tarefa com vencimento neste período.' : null;

    return (
        <section className="c4-panel c4-block">
            <div className="c4-block-head">
                <h2><ChartColumn size={19} />Tarefas por vencimento</h2>
                <span>{months[0].label} {months[0].key.slice(0, 4)} – {months[5].label} {months[5].key.slice(0, 4)}</span>
            </div>
            <div className="c4-legend">
                {series.map(([key, name, color]) => <span key={key}><i style={{ background: color }} />{name}</span>)}
            </div>
            {empty ? <p className="c4-empty">{empty}</p> : (
                <div className="c4-chart">
                    <div aria-hidden="true" className="c4-axis">
                        {[0, 1, 2, 3, 4].map(n => (
                            <div key={n} style={{ bottom: n * 25 + '%' }} className="c4-tick">
                                <span>{n * step}</span>
                            </div>
                        ))}
                    </div>
                    {months.map(({ key, label, counts, total }) => (
                        <div key={key} className="c4-month" tabIndex={0} role="img"
                            aria-label={label + ' ' + key.slice(0, 4) + ', ' + series.map(([status, name]) => name + ' ' + counts[status]).join(', ')}>
                            {series.map(([status, , color]) => (
                                <i key={status} style={{ height: counts[status] / (4 * step) * 100 + '%', background: color }} />
                            ))}
                            <span>{label}</span>
                            <div className="c4-tooltip">
                                <strong>{label} · {total} {total === 1 ? 'tarefa' : 'tarefas'}</strong>
                                {series.map(([status, name]) => <div key={status}>{name} <b>{counts[status]}</b></div>)}
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </section>
    );
}
