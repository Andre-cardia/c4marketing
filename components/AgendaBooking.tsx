import { COMMERCIAL_EMAIL } from '../lib/commercialConditions';
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck, Clock } from 'lucide-react';
import { agenda, Context, dayKey, HostProfile, Meeting, timeOf, when } from '../lib/agenda';

const input =
    'min-w-0 w-full rounded-xl border border-neutral-200 dark:border-neutral-700 bg-transparent p-3 text-sm';
export const primary =
    'inline-flex items-center justify-center gap-2 bg-brand-coral hover:brightness-95 disabled:opacity-50 text-white rounded-xl px-5 py-3 font-semibold text-sm';
export const secondary =
    'inline-flex items-center justify-center gap-2 hover:text-brand-coral rounded-xl px-3 py-2 font-semibold text-sm border dark:border-neutral-700';

export default function AgendaBooking({
    slug,
    token,
    context,
    move,
    onDone,
}: {
    slug?: string;
    token?: string;
    context?: Context;
    move?: Meeting;
    onDone?: () => void;
}) {
    const [date, setDate] = useState(dayKey());
    const [host, setHost] = useState<HostProfile>();
    const [times, setTimes] = useState<string[]>([]);
    const [start, setStart] = useState('');
    const [name, setName] = useState(context?.name || '');
    const [email, setEmail] = useState(context?.email || '');
    const [subject, setSubject] = useState(context?.company ? ('Reunião • ' + context.company).slice(0, 120) : '');
    const [nonce, setNonce] = useState('');
    const [code, setCode] = useState('');
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [retry, setRetry] = useState(0);
    const [result, setResult] = useState<Awaited<ReturnType<typeof agenda>>['booking']>();
    useEffect(() => {
        let active = true;
        setLoading(true);
        setError('');
        setTimes([]);
        setStart('');
        agenda(slug ? 'slots' : 'staffSlots', { slug, date, token, id: move?.id })
            .then((r) => {
                if (active) {
                    setHost(r.host || undefined);
                    setTimes(r.slots);
                }
            })
            .catch((e) => {
                if (active) setError(e.message);
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [slug, date, token, move?.id, retry]);
    const offset = Math.round((Date.parse(date) - Date.parse(dayKey())) / 86400000);
    const validDay = Number.isFinite(offset) && offset >= 0 && offset <= 60;
    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (busy || !start) return;
        setBusy(true);
        setError('');
        try {
            if (slug && !move && !nonce) {
                setNonce((await agenda('code', { slug, email })).nonce);
                return;
            }
            const response = move
                ? await agenda(slug ? 'move' : 'staffMove', {
                      slug,
                      token,
                      id: move.id,
                      version: move.version,
                      start,
                  })
                : await agenda(slug ? 'book' : 'staffBook', {
                      slug,
                      start,
                      name,
                      email,
                      subject,
                      nonce,
                      code,
                      projectId: context?.projectId,
                      leadId: context?.leadId,
                  });
            setResult(response.booking);
        } catch (err) {
            setError((err as Error).message);
        } finally {
            setBusy(false);
        }
    };
    if (result)
        return (
            <div className="space-y-4 py-4">
                <CalendarCheck className="text-brand-coral" size={36} />
                <h2 className="font-bold text-2xl">{move ? 'Reunião reagendada' : 'Reunião confirmada'}</h2>
                <p>
                    {when(result.start_at)} até {timeOf(result.end_at)} · Brasília
                </p>
                <p className="text-sm">
                    {result.google_invite
                        ? 'O Google Agenda envia o convite com o link do Meet para ' + email + '.'
                        : result.notice_pending
                          ? 'A reserva está salva. O envio dos avisos está pendente.'
                          : 'Enviamos a confirmação e o link para gerenciar a reserva ao convidado.'}
                </p>
                {result.google_invite && result.notice_pending && !slug && (
                    <p className="text-sm">O aviso interno da C4 está pendente.</p>
                )}
                {result.sync_pending && <p className="text-sm">O convite do Google está pendente.</p>}
                {slug && !move && result.manage_token && (
                    <div className="space-y-2 text-sm">
                        <p>
                            Guarde este link pessoal para reagendar ou cancelar. Ele não aparece no convite do
                            Google.
                        </p>
                        <Link
                            to={{ hash: 'reserva=' + encodeURIComponent(result.manage_token) }}
                            className={secondary}
                        >
                            Gerenciar minha reserva
                        </Link>
                    </div>
                )}
                {result.meet_url && (
                    <a className={primary} href={result.meet_url} target="_blank" rel="noreferrer">
                        Abrir Google Meet
                    </a>
                )}
                {onDone && (
                    <button className={secondary} onClick={onDone}>
                        Voltar à agenda
                    </button>
                )}
            </div>
        );
    return (
        <form onSubmit={submit} aria-busy={busy}
            data-agenda-dirty={!!start || date !== dayKey() || name !== (context?.name || '') ||
                email !== (context?.email || '') || subject !== (context?.company ? ('Reunião • ' + context.company).slice(0, 120) : '')}>
            <fieldset disabled={busy} className="min-w-0 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-xl font-bold break-words">
                        {move ? 'Reagendar reunião' : host?.label || 'Agendar reunião'}
                    </h2>
                    <span className="flex gap-2 items-center text-sm">
                        <Clock size={15} />
                        {host && host.duration + ' min · '}Brasília
                    </span>
                </div>
                <div className="flex flex-wrap gap-2 items-center text-sm">
                    <label className="font-semibold" htmlFor="agenda-date">
                        Data
                    </label>
                    <input
                        className={input + ' max-w-[11rem]'}
                        id="agenda-date"
                        type="date"
                        required
                        min={dayKey()}
                        max={dayKey(60)}
                        value={date}
                        onChange={(e) => setDate(e.target.value)}
                    />
                    <button
                        type="button"
                        className={secondary}
                        disabled={!validDay || offset === 0}
                        onClick={() => setDate(dayKey(offset - 1))}
                    >
                        Anterior
                    </button>
                    <button
                        type="button"
                        className={secondary}
                        disabled={!validDay || offset === 60}
                        onClick={() => setDate(dayKey(offset + 1))}
                    >
                        Próximo dia
                    </button>
                </div>
                {loading ? (
                    <p role="status">Consultando horários…</p>
                ) : !times.length && !error ? (
                    <p className="text-sm">Nenhum horário livre nesse dia. Escolha outra data.</p>
                ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                        {times.map((t) => (
                            <button
                                type="button"
                                key={t}
                                aria-pressed={start === t}
                                className={t === start ? primary : secondary}
                                onClick={() => setStart(t)}
                            >
                                {timeOf(t)}
                            </button>
                        ))}
                    </div>
                )}
                {start && (
                    <>
                        <p className="font-semibold text-sm">{when(start)} · Brasília</p>
                        {!move && (
                            <div className="grid gap-3 text-sm sm:grid-cols-2">
                                <label>
                                    Nome do convidado
                                    <input
                                        className={input}
                                        autoComplete="name"
                                        required
                                        minLength={2}
                                        maxLength={100}
                                        value={name}
                                        onChange={(e) => setName(e.target.value)}
                                    />
                                </label>
                                <label>
                                    E-mail do convidado
                                    <input
                                        className={input}
                                        autoComplete="email"
                                        required
                                        type="email"
                                        maxLength={254}
                                        value={email}
                                        onChange={(e) => {
                                            setEmail(e.target.value);
                                            setNonce('');
                                            setCode('');
                                        }}
                                    />
                                </label>
                                <label className="sm:col-span-2">
                                    Assunto (opcional)
                                    <input
                                        className={input}
                                        minLength={2}
                                        maxLength={120}
                                        value={subject}
                                        onChange={(e) => setSubject(e.target.value)}
                                    />
                                </label>
                            </div>
                        )}
                        {nonce && (
                            <div className="space-y-2 text-sm">
                                <p>
                                    Enviamos um código para {email}. Ele vale por 10 minutos. O horário fica
                                    reservado após a confirmação.
                                </p>
                                <label>
                                    Código de 6 dígitos
                                    <input
                                        className={input}
                                        required
                                        inputMode="numeric"
                                        autoComplete="one-time-code"
                                        pattern="[0-9]{6}"
                                        maxLength={6}
                                        value={code}
                                        onChange={(e) => setCode(e.target.value)}
                                    />
                                </label>
                                <button
                                    type="button"
                                    className="underline"
                                    onClick={() => {
                                        setNonce('');
                                        setCode('');
                                    }}
                                >
                                    Solicitar outro código
                                </button>
                            </div>
                        )}
                        <button className={primary}>
                            {busy
                                ? 'Aguarde…'
                                : move
                                  ? 'Confirmar novo horário'
                                  : slug && !nonce
                                    ? 'Receber código por e-mail'
                                    : 'Confirmar reunião'}
                        </button>
                    </>
                )}
                {error && (
                    <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                        {error}{' '}
                        <button type="button" className="underline" onClick={() => setRetry((n) => n + 1)}>
                            Atualizar horários
                        </button>
                        {slug && <a className="block py-2 font-semibold underline" href={`mailto:${COMMERCIAL_EMAIL}?subject=Agendar%20reuni%C3%A3o`}>Pedir um horário à C4 por e-mail</a>}
                    </p>
                )}
            </fieldset>
        </form>
    );
}
