import React, { useState } from 'react';
import { reviewRepresentation, representationReasons, type Representation } from '../../modules/operacao/public';

const proofPattern = '^[A-Za-z][A-Za-z0-9_-]{4,99}$';

export default function RepresentationCheck({id}: {id: number}) {
    const [current, setCurrent] = useState<Representation>();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [proof, setProof] = useState('');
    const [organization, setOrganization] = useState('');
    const [verify, setVerify] = useState(false);
    const close = () => {
        setCurrent(undefined);
        setError('');
        setProof('');
        setOrganization('');
        setVerify(false);
    };
    const submit = async (previous?: Representation) => {
        setBusy(true);
        setError('');
        try {
            const receipt = await reviewRepresentation(id, previous ? {
                previous, proof, organization: verify && previous.organization ? organization : '',
                decision: verify ? 'verified' : 'hold',
            } : undefined);
            close();
            setCurrent(receipt);
        } catch {
            setError(previous ? 'Gravação não confirmada. Reabra a conferência para consultar a versão atual.'
                : 'Conferência indisponível. Tente novamente.');
        } finally { setBusy(false); }
    };
    const field = 'mt-1 w-full rounded-md border bg-white px-2 py-2 text-base dark:bg-slate-900';
    return <section className="mt-2 max-w-sm whitespace-normal text-left text-xs">
        <p className="text-amber-800 dark:text-amber-300">Portal sem vínculo · Contrato {id}. Confirme a titularidade antes de liberar o acesso.</p>
        {!current ? <button type="button" disabled={busy} onClick={() => submit()}
            aria-label={'Conferir titularidade do contrato ' + id} className="min-h-11 font-semibold underline">
            {busy ? 'Consultando…' : 'Conferir titularidade'}
        </button> : <form className="mt-2 space-y-3 rounded-lg border p-3" onSubmit={e => {
            e.preventDefault();
            if (!busy && !error) void submit(current);
        }}>
            <p>{representationReasons[current.reason]}</p>
            <p role="status" className="font-semibold">
                {current.decision === 'hold' && 'Pendência registrada. Acesso retido.'}
                {current.decision === 'verified' && 'Evidência registrada. Vínculo ainda não liberado pelo serviço.'}
                {current.decision === 'outdated' && 'Dados alterados. É necessário conferir novamente.'}
            </p>
            {current.reason !== 'linked' && <>
                {current.reason === 'eligible' && <label className="flex items-start gap-2">
                    <input type="checkbox" checked={verify} onChange={e => setVerify(e.target.checked)} />
                    Conferi a representação deste contrato por fonte independente.
                </label>}
                <p>Use códigos de 5 a 100 caracteres, iniciados por letra, sem dados pessoais. Aceitam letras sem acento, números, hífen e sublinhado.</p>
                <label className="block">Referência da conferência
                    <input className={field} autoComplete="off" pattern={proofPattern} required maxLength={100}
                        value={proof} onChange={e => setProof(e.target.value)} />
                </label>
                {verify && current.organization && <label className="block">Documento ou razão social a conferir. Referência distinta da organização
                    <input className={field} autoComplete="off" pattern={proofPattern} required maxLength={100}
                        value={organization} onChange={e => setOrganization(e.target.value)} />
                </label>}
                <button type="submit" disabled={busy || !!error || (verify && current.organization && organization === proof)}
                    className="min-h-11 rounded-lg bg-slate-800 px-3 text-white disabled:opacity-60">
                    {busy ? 'Registrando…' : verify ? 'Registrar evidência' : 'Manter pendente'}
                </button>
            </>}
            <button type="button" disabled={busy} onClick={close} className="min-h-11 px-2 underline">Fechar</button>
        </form>}
        {error && <p role="alert" className="mt-2 text-red-700 dark:text-red-300">{error}</p>}
    </section>;
}
