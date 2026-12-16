import React, { useEffect, useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { zone } from '../lib/agenda';

const formatter = new Intl.DateTimeFormat('pt-BR', {
    timeZone: zone, day: '2-digit', month: 'long', year: 'numeric',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
});

export default function DigitalClock() {
    const [now, setNow] = useState(() => new Date());
    useEffect(() => {
        const timer = setInterval(() => setNow(new Date()), 1000);
        return () => clearInterval(timer);
    }, []);
    return <time className="c4-clock" dateTime={now.toISOString()} title="Horário de Brasília">
        <CalendarDays size={16} />{formatter.format(now)}
    </time>;
}
