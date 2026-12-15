export type Weekly = ([number, number] | null)[];
export type Host = {
    owner_id: string;
    slug: string;
    label: string;
    enabled: boolean;
    duration: number;
    gap: number;
    weekly: Weekly;
    google_token?: string | null;
    google_email?: string | null;
};
export type Busy = { start: string; end: string };
export const minute = 60000;
export const day = 1440 * minute;
export const today = (time = Date.now()) => new Date(time - 180 * minute).toISOString().slice(0, 10);

export function validSchedule(h: Host) {
    return (
        /^[a-z0-9][a-z0-9-]{2,47}$/.test(h.slug) &&
        h.label.length >= 2 &&
        h.label.length <= 80 &&
        [15, 30, 45, 60, 90, 120].includes(h.duration) &&
        [0, 5, 10, 15, 20, 30, 60].includes(h.gap) &&
        Array.isArray(h.weekly) &&
        h.weekly.length === 7 &&
        h.weekly.some(Boolean) &&
        h.weekly.every(
            (w) =>
                w === null ||
                (Array.isArray(w) &&
                    w.length === 2 &&
                    w.every(Number.isInteger) &&
                    w[0] >= 0 &&
                    w[1] <= 1440 &&
                    w[1] - w[0] >= h.duration),
        )
    );
}

// O calendário de reservas usa o horário de Brasília. Datas persistidas são instantes UTC.
export function slots(host: Host, date: string, busy: Busy[], now = Date.now()) {
    const midnight = Date.parse(date + 'T00:00:00-03:00');
    if (
        !Number.isFinite(midnight) ||
        today(midnight) !== date ||
        date < today(now) ||
        date > today(now + 60 * day)
    )
        return [];
    const window = host.weekly[new Date(midnight).getUTCDay()];
    if (!window) return [];
    const result: string[] = [];
    for (let i = window[0]; i + host.duration <= window[1]; i += host.duration + host.gap) {
        const start = midnight + i * minute;
        const end = start + (host.duration + host.gap) * minute;
        if (start < now + 30 * minute) continue;
        if (!busy.some((b) => start < Date.parse(b.end) && end > Date.parse(b.start))) {
            result.push(new Date(start).toISOString());
        }
    }
    return result;
}
