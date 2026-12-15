import React, { useState } from 'react';
import { Booking, upcomingBookings, cancelBooking } from '../lib/teamCalendar';
import { when } from '../lib/agenda';
import { Link } from 'react-router-dom';
import { ExternalLink, Settings } from 'lucide-react';
import AgendaPanel from '../components/AgendaPanel';
import { secondary } from '../components/AgendaBooking';

function PreviousCalendar() {
    const [rows, setRows] = useState<Booking[]>();
    const [message, setMessage] = useState('');
    const [busy, setBusy] = useState(false);
    const load = async (cancel?: Booking) => {
        if (cancel && !confirm('Cancelar a reunião ' + cancel.title + ' no Cal.com?')) return;
        setBusy(true);
        setMessage('');
        try {
            if (cancel) await cancelBooking(cancel.uid);
            setRows(await upcomingBookings());
        } catch {
            setMessage('Não foi possível acessar a agenda anterior. Consulte o Cal.com diretamente.');
        } finally {
            setBusy(false);
        }
    };
    return (
        <div className="space-y-2">
            <button disabled={busy} className="underline" onClick={() => load()}>
                {busy ? 'Consultando…' : 'Consultar reservas anteriores no Cal.com'}
            </button>
            {message && <p role="status">{message}</p>}
            {rows?.length === 0 && <p>Sem reservas futuras no Cal.com.</p>}
            {rows?.map((b) => (
                <div className="flex flex-wrap items-center gap-2" key={b.uid}>
                    <span>
                        {when(b.startTime)} · {b.title}
                    </span>
                    {b.meetingUrl && (
                        <a className={secondary} href={b.meetingUrl} target="_blank" rel="noreferrer">
                            Abrir reunião
                        </a>
                    )}
                    <button className={secondary} disabled={busy} onClick={() => load(b)}>
                        Cancelar no Cal.com
                    </button>
                </div>
            ))}
        </div>
    );
}

export default function Meetings() {
    return (
        <div className="max-w-5xl mx-auto space-y-6 text-neutral-900 dark:text-white">
            <div className="flex flex-wrap gap-4 justify-between items-center">
                <h1 className="font-bold text-2xl sm:text-3xl">Agenda C4</h1>
                <Link to="/account#disponibilidade" className={secondary}>
                    <Settings size={16} />
                    Minha disponibilidade
                </Link>
            </div>
            <AgendaPanel />
            <details className="border-t dark:border-neutral-700 pt-4 text-sm text-neutral-500 space-y-2">
                <summary className="cursor-pointer font-semibold">Reservas da agenda anterior</summary>
                <a
                    className="inline-flex gap-1 items-center underline"
                    href="https://cal.com/grupo-c4/reuniao-grupo-c4"
                    target="_blank"
                    rel="noreferrer"
                >
                    Agenda anterior · Cal.com <ExternalLink size={14} />
                </a>
                <p>
                    Reservas feitas pelo Cal.com continuam separadas. Confira os compromissos anteriores antes de
                    abrir novos horários.
                </p>
                {import.meta.env.VITE_CALCOM_LEGACY_ENABLED === 'true' && <PreviousCalendar />}
            </details>
        </div>
    );
}
