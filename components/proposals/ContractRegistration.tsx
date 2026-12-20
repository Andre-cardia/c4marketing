import React, { useEffect, useRef, useState } from 'react';
import { saveContractRegistration, type FinancialAcceptance } from '../../modules/comercial/public';
import { isValidCNPJ } from '../../lib/utils';

export function ContractRegistration({ row, close, saved }: {
    row: FinancialAcceptance;
    close: () => void;
    saved: (fields: { email?: string; cnpj?: string }) => void;
}) {
    const dialog = useRef<HTMLDialogElement>(null);
    const [email, setEmail] = useState(row.email ?? '');
    const [cnpj, setCnpj] = useState(row.cnpj ?? '');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const emailChanged = email.trim() !== (row.email ?? '').trim();
    const cnpjChanged = cnpj.trim() !== (row.cnpj ?? '').trim();
    const changed = emailChanged || cnpjChanged;
    const requestClose = () => {
        if (saving) return;
        const edited = email !== (row.email ?? '') || cnpj !== (row.cnpj ?? '');
        if (!edited || window.confirm('Descartar as alterações do cadastro deste contrato?')) close();
    };
    useEffect(() => {
        const element = dialog.current!;
        element.showModal();
        return () => element.close();
    }, []);

    async function submit(event: React.FormEvent) {
        event.preventDefault();
        if (!changed || saving) return;
        if (cnpjChanged && (!/^[0-9./-]+$/.test(cnpj.trim()) || !isValidCNPJ(cnpj.trim()))) {
            setError('Confira o CNPJ e os dígitos verificadores.');
            return;
        }
        setSaving(true);
        setError('');
        try {
            saved(await saveContractRegistration(row, {
                ...(emailChanged && { email: email.trim() }),
                ...(cnpjChanged && { cnpj: cnpj.trim() }),
            }));
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : 'Gravação não confirmada.');
            setSaving(false);
        }
    }

    return <dialog ref={dialog} aria-labelledby="registration-title"
        className="m-auto w-96 max-w-[94vw] rounded-2xl bg-white dark:bg-neutral-900 dark:text-white backdrop:bg-black/60"
        onCancel={event => { event.preventDefault(); requestClose(); }}>
        <form onSubmit={submit} className="space-y-4 p-5 text-sm">
            <h2 id="registration-title" className="font-bold text-lg break-words">Cadastro · Contrato #{row.id} · {row.company_name}</h2>
            <p>Alterar o cadastro não transfere o acesso ao portal. Confira o e-mail antes de salvar.</p>
            <fieldset disabled={saving} className="grid min-w-0 gap-4">
                <label className="grid gap-1">E-mail
                    <input type={emailChanged ? 'email' : 'text'} inputMode="email" required={emailChanged} value={email} className="min-w-0 rounded border p-2 dark:bg-neutral-900"
                        onChange={e => setEmail(e.target.value)} />
                </label>
                <label className="grid gap-1">CNPJ
                    <input value={cnpj} required={!!row.cnpj} className="min-w-0 rounded border p-2 dark:bg-neutral-900"
                        onChange={e => setCnpj(e.target.value)} />
                </label>
                {error && <p role="alert">{error}</p>}
                <div className="flex flex-wrap gap-2">
                    <button type="submit" className="c4-primary" disabled={!changed}>{saving ? 'Salvando…' : 'Salvar cadastro'}</button>
                    <button type="button" className="c4-secondary" onClick={requestClose}>Cancelar</button>
                </div>
            </fieldset>
        </form>
    </dialog>;
}
