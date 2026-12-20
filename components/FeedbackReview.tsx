import React, { useState } from 'react';
import { supabase } from '../lib/supabase';

type Entry = {reference: string; created_at: string; matches: number};

export function FeedbackReview() {
    const [entries, setEntries] = useState<Entry[]>();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(false);
    async function load() {
        setBusy(true);
        setError(false);
        try {
            const {data,error} = await supabase.rpc('feedback_history_review');
            if (error || !Array.isArray(data)) throw new Error();
            setEntries(data);
        } catch {
            setEntries(undefined);
            setError(true);
        } finally {
            setBusy(false);
        }
    }
    return <section className="text-sm text-white border-t border-neutral-600">
        <button type="button" className="min-h-11 underline" disabled={busy} onClick={load}>
            {busy ? 'Consultando…' : error ? 'Tentar conferir novamente' : 'Conferir histórico sem vínculo'}
        </button>
        {error && <p role="alert">Não foi possível consultar as referências.</p>}
        {entries && <>
            <p role="status">{entries.length} registros sem vínculo.</p>
            <p>Confira a referência e a titularidade na origem antes de solicitar qualquer vínculo.
                Uma coincidência de e-mail não comprova a identidade. Nenhuma associação é automática.</p>
            {!!entries.length && <ul className="max-h-60 overflow-auto mt-2" tabIndex={0} aria-label="Referências sem vínculo">
                {entries.map(item => <li key={item.reference} className="break-all py-2">
                    {new Date(item.created_at).toLocaleDateString('pt-BR')} · {item.matches === 1
                        ? 'Uma coincidência de e-mail' : item.matches ? 'Vários perfis possíveis' : 'Sem correspondência'}
                    <br/>Ref. {item.reference}
                </li>)}
            </ul>}
        </>}
    </section>;
}
