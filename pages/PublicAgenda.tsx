import React, { useEffect, useState } from 'react';
import { useParams, useLocation } from 'react-router-dom';
import { CalendarDays } from 'lucide-react';
import AgendaBooking, { primary, secondary } from '../components/AgendaBooking';
import { agenda, Meeting, timeOf, when } from '../lib/agenda';

function Reservation({ token, slug }: { token: string; slug: string }) {
    const [booking, setBooking] = useState<Meeting>();
    const [label, setLabel] = useState('');
    const [move, setMove] = useState(false);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const refresh = () => {
        setBusy(true);
        setError('');
        agenda('manage', { token })
            .then((r) => {
                setBooking(r.booking);
                setLabel(r.host!.label);
                setMove(false);
            })
            .catch((e) => setError(e.message))
            .finally(() => setBusy(false));
    };
    useEffect(refresh, [token]);
    const cancel = async () => {
        if (!booking || !confirm('Cancelar esta reserva e avisar o responsável?')) return;
        setBusy(true);
        try {
            await agenda('cancel', { token, version: booking.version });
            refresh();
        } catch (e) {
            setError((e as Error).message);
            setBusy(false);
        }
    };
    return (
        <div className="space-y-4">
            {busy && <p>Consultando reserva…</p>}
            {error && (
                <p role="alert">
                    {error}{' '}
                    <button onClick={refresh} className="underline">
                        Atualizar
                    </button>
                </p>
            )}
            {booking && !busy && (
                <>
                    <p className="text-sm">{label}</p>
                    <h2 className="font-bold text-xl break-words">{booking.subject}</h2>
                    <p>
                        {when(booking.start_at)} até {timeOf(booking.end_at)} · Brasília
                    </p>
                    {booking.cancelled ? (
                        <p>Reunião cancelada.</p>
                    ) : move ? (
                        <AgendaBooking slug={slug} token={token} move={booking} onDone={refresh} />
                    ) : (
                        <div className="flex gap-2 flex-wrap">
                            {booking.meet_url && Date.parse(booking.end_at) > Date.now() && (
                                <a href={booking.meet_url} className={primary} rel="noreferrer" target="_blank">
                                    Abrir Google Meet
                                </a>
                            )}
                            {Date.parse(booking.start_at) > Date.now() && (
                                <>
                                    <button className={secondary} onClick={() => setMove(true)}>
                                        Reagendar
                                    </button>
                                    <button className={secondary} onClick={cancel}>
                                        Cancelar reunião
                                    </button>
                                </>
                            )}
                        </div>
                    )}
                </>
            )}
            {move && (
                <button className="underline text-sm" onClick={refresh}>
                    Ver reserva atual
                </button>
            )}
        </div>
    );
}

export default function PublicAgenda() {
    const { slug } = useParams();
    const { hash } = useLocation();
    const token = new URLSearchParams(hash.slice(1)).get('reserva');
    return (
        <main className="min-h-screen bg-neutral-100 dark:bg-neutral-950 dark:text-white text-neutral-900 pb-12">
            <header className="bg-neutral-900 px-6 pt-12 pb-24 text-white">
                <div className="mx-auto max-w-2xl space-y-5">
                    <div className="flex items-center gap-3 uppercase tracking-widest text-sm font-bold">
                        <CalendarDays className="text-brand-coral" />
                        Agenda C4 Marketing
                    </div>
                    <h1 className="text-3xl sm:text-4xl font-bold">
                        {token ? 'Sua reserva' : 'Escolha o melhor horário'}
                    </h1>
                </div>
            </header>
            <div className="max-w-2xl mx-auto px-3 sm:px-0 -mt-14">
                <section className="rounded-2xl bg-white dark:bg-neutral-900 p-5 sm:p-8 shadow-lg">
                    {token ? (
                        <Reservation key={token} token={token} slug={slug!} />
                    ) : (
                        <AgendaBooking key={slug} slug={slug!} />
                    )}
                </section>
                <p className="p-5 text-sm text-neutral-700 dark:text-neutral-200">
                    Usamos seus dados para organizar a reunião e enviar avisos. Guarde o link de gerenciamento em
                    sigilo.{' '}
                    <a href="/privacidade-agenda.html" target="_blank" rel="noopener noreferrer" className="underline">
                        Política de privacidade
                    </a>
                </p>
            </div>
        </main>
    );
}
