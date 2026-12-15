export function monthlyDates(first: string, months: number): string[] {
    if (!first || !Number.isInteger(months) || months < 1 || months > 1200) return [];
    const [year, month, day] = first.split('-').map(Number);
    // Compute each month from the original day, even after a short February.
    return Array.from({ length: months }, (_, i) => {
        const last = new Date(Date.UTC(year, month + i, 0));
        last.setUTCDate(Math.min(day, last.getUTCDate()));
        return last.toISOString().slice(0, 10);
    });
}

export function dateError(dates: string[], months: number) {
    if (!Array.isArray(dates) || dates.length !== months || !dates.length) {
        return 'Defina os vencimentos com o financeiro.';
    }
    for (const [i, date] of dates.entries()) {
        if (
            !/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(Date.parse(date)) ||
            new Date(date).toISOString().slice(0, 10) !== date
        ) {
            return 'Confira a data da ' + (i + 1) + 'ª parcela.';
        }
        if (i && date <= dates[i - 1]) {
            return 'Os vencimentos devem estar em ordem crescente, sem datas repetidas.';
        }
    }
    return null;
}
export const displayDate = (date: string) => date.split('-').reverse().join('/');
