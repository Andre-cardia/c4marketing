import React, { useEffect, useState } from 'react';
import { CalendarDays, Copy, ExternalLink } from 'lucide-react';
import { agenda, HostProfile, urlFor } from '../lib/agenda';
import { useUserRole } from '../lib/UserRoleContext';

const days = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const clock = (n: number) => String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
const minutes = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
const field =
    'rounded-lg p-2 border bg-white dark:bg-neutral-900 border-neutral-200 dark:border-neutral-700 text-sm min-w-0';

export default function AgendaSettings() {
    const { fullName } = useUserRole();
    const [host, setHost] = useState<HostProfile>({
        label: fullName || '',
        slug: (fullName || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-'),
        weekly: days.map((_, i) => (i > 0 && i < 6 ? [540, 1080] : null)),
        gap: 15,
        duration: 30,
        enabled: false,
    });
    const [loaded, setLoaded] = useState(false);
    const [saved, setSaved] = useState<HostProfile | null>(null);
    const [google, setGoogle] = useState(false);
    const [busy, setBusy] = useState(true);
    const [message, setMessage] = useState('');
    const load = async () => {
        const result = await agenda('settings');
        if (result.host) setHost(result.host);
        setSaved(result.host);
        setGoogle(result.googleReady);
        setLoaded(true);
    };
    useEffect(() => {
        const result = new URLSearchParams(location.search).get('agenda');
        if (result || location.hash === '#disponibilidade')
            document.getElementById('disponibilidade')?.scrollIntoView();
        if (result)
            setMessage(result === 'conectada' ? 'Google conectado.' : 'Não foi possível conectar o Google.');
        load()
            .catch((e) => setMessage(e.message))
            .finally(() => setBusy(false));
    }, []);
    const act = async (action: string) => {
        if (action === 'disconnect' && !confirm('Desconectar a Agenda C4 do Google?')) return;
        setBusy(true);
        setMessage('');
        try {
            const result = await agenda(action, action === 'save' ? { host } : {});
            if (action === 'connect') {
                window.location.assign(result.url);
                return;
            }
            await load();
            setMessage(action === 'save' ? 'Disponibilidade salva.' : 'Google desconectado.');
        } catch (e) {
            setMessage((e as Error).message);
        } finally {
            setBusy(false);
        }
    };
    const change = (i: number, value: [number, number] | null) =>
        setHost({ ...host, weekly: host.weekly.map((w, n) => (i === n ? value : w)) });
    return (
        <section
            id="disponibilidade"
            className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 sm:p-6 space-y-5"
        >
            <h2 className="font-bold text-lg flex items-center gap-2">
                <CalendarDays className="text-brand-coral" size={21} />
                Minha Agenda C4
            </h2>
            <form
                className="space-y-4"
                onSubmit={(e) => {
                    e.preventDefault();
                    void act('save');
                }}
            >
                <fieldset disabled={busy || !loaded} className="min-w-0 space-y-4">
                    <div className="grid sm:grid-cols-2 gap-3">
                        <label className="grid gap-1 text-sm">
                            Nome público
                            <input
                                required
                                className={field}
                                maxLength={80}
                                value={host.label}
                                onChange={(e) => setHost({ ...host, label: e.target.value })}
                            />
                        </label>
                        <label className="grid gap-1 text-sm">
                            Link após /agendar/
                            <input
                                className={field}
                                required
                                pattern="[a-z0-9][a-z0-9\x2d]{2,47}"
                                value={host.slug}
                                onChange={(e) => setHost({ ...host, slug: e.target.value.toLowerCase() })}
                            />
                        </label>
                        <label className="grid gap-1 text-sm">
                            Duração
                            <select
                                className={field}
                                value={host.duration}
                                onChange={(e) => setHost({ ...host, duration: +e.target.value })}
                            >
                                {[15, 30, 45, 60, 90, 120].map((n) => (
                                    <option value={n} key={n}>
                                        {n} min
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label className="grid gap-1 text-sm">
                            Intervalo entre reuniões
                            <select
                                className={field}
                                value={host.gap}
                                onChange={(e) => setHost({ ...host, gap: +e.target.value })}
                            >
                                {[0, 5, 10, 15, 20, 30, 60].map((n) => (
                                    <option value={n} key={n}>
                                        {n} min
                                    </option>
                                ))}
                            </select>
                        </label>
                    </div>
                    <p className="text-sm font-semibold">Horários disponíveis · Brasília</p>
                    {days.map((day, i) => {
                        const range = host.weekly[i];
                        return (
                            <div key={day} className="flex flex-wrap items-center gap-2 text-sm">
                                <label className="w-full sm:w-16 flex gap-2 items-center">
                                    <input
                                        type="checkbox"
                                        checked={!!range}
                                        onChange={(e) => change(i, e.target.checked ? [540, 1080] : null)}
                                    />
                                    {day}
                                </label>
                                {range ? (
                                    <>
                                        <input
                                            aria-label={'Início ' + day}
                                            className={field + ' flex-1 sm:flex-none'}
                                            type="time"
                                            required
                                            value={clock(range[0])}
                                            onChange={(e) => change(i, [minutes(e.target.value), range[1]])}
                                        />
                                        até
                                        <input
                                            aria-label={'Fim ' + day}
                                            className={field + ' flex-1 sm:flex-none'}
                                            type="time"
                                            required
                                            value={clock(range[1])}
                                            onChange={(e) => change(i, [range[0], minutes(e.target.value)])}
                                        />
                                    </>
                                ) : (
                                    <span className="text-neutral-400">Indisponível</span>
                                )}
                            </div>
                        );
                    })}
                    <label className="flex gap-2 text-sm">
                        <input
                            type="checkbox"
                            checked={host.enabled}
                            onChange={(e) => setHost({ ...host, enabled: e.target.checked })}
                        />
                        Aceitar reservas pelo link público
                    </label>
                    <button className="bg-brand-coral text-white rounded-lg px-4 py-2.5 font-bold text-sm">
                        Salvar disponibilidade
                    </button>
                </fieldset>
            </form>
            {loaded && <p role="status" className="text-sm">
                Google {saved?.google_email ? 'conectado' : 'desconectado'} · {saved?.enabled ? 'Agenda publicada' : 'Reservas públicas desativadas'}.
                {!saved?.enabled && ' Para publicar, confira os horários, marque “Aceitar reservas pelo link público” e salve.'}
            </p>}
            {saved?.enabled && (
                <div className="flex flex-wrap gap-3 text-sm">
                    <a
                        className="flex gap-1 items-center break-all text-brand-coral"
                        href={urlFor(saved.slug)}
                        target="_blank"
                        rel="noreferrer"
                    >
                        /agendar/{saved.slug}
                        <ExternalLink size={14} />
                    </a>
                    <button
                        className="flex items-center gap-1"
                        onClick={() =>
                            navigator.clipboard
                                .writeText(urlFor(saved.slug))
                                .then(() => setMessage('Link copiado.'))
                                .catch(() => setMessage(urlFor(saved.slug)))
                        }
                    >
                        <Copy size={15} />
                        Copiar link
                    </button>
                </div>
            )}
            <div className="border-t pt-4 space-y-2 text-sm dark:border-neutral-700">
                <h3 className="font-bold">Google Agenda e Meet</h3>
                {saved?.google_email && <p>{saved.google_email}</p>}
                {google ? (
                    <p>
                        A Agenda C4 usa seu e-mail e consulta os horários ocupados da agenda principal para
                        evitar conflitos. O Google permite ver, criar, alterar e excluir eventos nas agendas
                        que pertencem a você. A C4 usa essa permissão para sincronizar suas reservas e gerar
                        links do Meet.{' '}
                        <a href="/privacidade-agenda.html" target="_blank" rel="noopener noreferrer" className="underline">
                            Política de privacidade
                        </a>
                    </p>
                ) : (
                    <p>Integração Google aguardando configuração. As reservas da C4 funcionam sem ela.</p>
                )}
                {google && saved?.google_email && (
                    <button className="mr-4 underline" disabled={busy} onClick={() => act('connect')}>
                        Reconectar mesma conta
                    </button>
                )}
                {google && (
                    <button
                        disabled={busy || !saved}
                        className="font-bold underline disabled:opacity-50"
                        onClick={() => act(saved?.google_email ? 'disconnect' : 'connect')}
                    >
                        {saved?.google_email ? 'Desconectar Google' : 'Conectar Google'}
                    </button>
                )}
            </div>
            {!loaded && !busy && (
                <button className="underline" onClick={() => location.reload()}>
                    Recarregar agenda
                </button>
            )}
            {message && (
                <p role="status" className="text-sm font-semibold break-words">
                    {message}
                </p>
            )}
        </section>
    );
}
