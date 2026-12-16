import React, { useState } from 'react';
import { businessDate } from '../../lib/commercialConditions';
import { saveContractPeriod, ReviewConflict, type FinancialAcceptance } from '../../modules/comercial/public';

export function periodWarnings(row: FinancialAcceptance) {
    const warnings = [];
    if (row.expiration_date && row.billing_start_date && row.expiration_date < row.billing_start_date)
        warnings.push('Cobrança começa após a data final.');
    if (row.status === 'Ativo') {
        if (row.expiration_date && row.expiration_date < businessDate()) warnings.push('Ativo com vigência vencida.');
        if (!row.billing_start_date) warnings.push('Confira o início da cobrança na revisão financeira.');
    } else if (!row.expiration_date) warnings.push('Encerramento sem data.');
    return warnings;
}

export function ContractPeriod({ row, canEdit, refresh }: {
    row: FinancialAcceptance; canEdit: boolean; refresh: () => Promise<void>;
}) {
    const [end, setEnd] = useState(row.expiration_date || '');
    const [status, setStatus] = useState(row.status || 'Inativo');
    const [saving, setSaving] = useState(false);
    const [notice, setNotice] = useState('');
    const changed = end !== (row.expiration_date || '') || status !== row.status;
    const invalid = status !== 'Ativo' && !end ? 'Informe a data de encerramento.'
        : end && row.billing_start_date && end < row.billing_start_date ? 'Fim anterior ao início da cobrança.'
        : status === 'Ativo' && end && end < businessDate() ? 'Para reativar, confira a data final.' : '';
    async function save() {
        if (saving || !changed || invalid) return;
        setSaving(true);
        try {
            await saveContractPeriod(row, status, end);
            await refresh();
        } catch (error) {
            setNotice((error as Error).message);
            if (error instanceof ReviewConflict) await refresh();
        } finally {
            setSaving(false);
        }
    }
    return <div className="space-y-2 text-xs">
        <fieldset className="grid gap-2" disabled={!canEdit || saving}>
            <span className="font-semibold">Contrato #{row.id}</span>
            <select aria-label={`Status do contrato ${row.id} · ${row.company_name}`} value={status}
                className="rounded border p-2 dark:bg-neutral-900"
                onChange={e => { setStatus(e.target.value); setNotice(''); }}>
                {['Ativo','Inativo','Suspenso','Cancelado','Finalizado'].map(s => <option key={s}>{s}</option>)}
            </select>
            <label>Data final
                <input type="date" aria-label={`Data final do contrato ${row.id}`} className="block rounded border p-2 dark:bg-neutral-900"
                    value={end} onChange={e => { setEnd(e.target.value); setNotice(''); }} />
            </label>
            {changed && <button type="button" className="c4-secondary" disabled={!!invalid} onClick={save}>
                {saving ? 'Salvando…' : 'Salvar vigência'}
            </button>}
        </fieldset>
        <div role="status" className="max-w-48 text-amber-800 dark:text-amber-300">
            {notice || (changed ? invalid : periodWarnings(row).join(' '))}
        </div>
    </div>;
}
