import { isRecurringContractService } from './contractTerms.ts';
import { getProposalServiceLabel, isOneTimeProposalService } from './proposalPaymentTerms.ts';

export type ProposalService = {
    id: string;
    price: number;
    details?: string;
    deliveryTimeline?: string;
    paymentTerms?: string;
    recurringPrice?: number;
    setupPrice?: number;
    // Stored alongside the regular price in proposals.services and the acceptance snapshot.
    introductoryRate?: { months: number; price: number; renewal?: "regular" | "repeat" };
    complimentary?: boolean;
};

export const getRecurringAmount = (service: ProposalService) =>
    service.id === 'ai_agents' ? service.recurringPrice ?? 0
        : isRecurringContractService(service.id) ? service.price : 0;

export const getSetupAmount = (service: ProposalService) =>
    service.id === 'ai_agents' ? service.setupPrice ?? 0
        : isRecurringContractService(service.id) || service.complimentary ? 0 : service.price;

const cents = (value: number) => Math.round(value * 100);
const validAmount = (value: number) =>
    Number.isFinite(value) && value >= 0 && Number.isSafeInteger(cents(value)) && cents(value) / 100 === value;

export function pricingError(services: ProposalService[], duration: number): string | null {
    if (!Number.isSafeInteger(duration) || duration < 1) return 'Informe a duração em meses inteiros.';
    for (const service of services) {
        const label = getProposalServiceLabel(service.id);
        const regular = getRecurringAmount(service);
        const intro = service.introductoryRate;
        if (!validAmount(regular) || !validAmount(getSetupAmount(service))) {
            return `Revise o preço de ${label}. Use valores positivos ou zero e até dois decimais.`;
        }
        if (service.complimentary && (!isOneTimeProposalService(service.id) || service.price !== 0 || service.paymentTerms)) {
            return `A cortesia de ${label} deve ficar sem preço e sem condições de pagamento.`;
        }
        if (!intro) continue;
        if (!Number.isInteger(intro.months) || intro.months < 1 || intro.months > duration) {
            return `O desconto de ${label} deve durar de 1 a ${duration} meses.`;
        }
        if (!validAmount(intro.price) || intro.price >= regular) {
            return `Informe uma mensalidade inicial de ${label} entre zero e um valor inferior à mensalidade regular.`;
        }
    }
    return null;
}

export function renewalError(services: ProposalService[]) {
    const missing = services.find(s => s.introductoryRate && !['regular', 'repeat'].includes(s.introductoryRate.renewal ?? ''));
    return missing ? 'Defina o desconto na renovação de ' + getProposalServiceLabel(missing.id) + '.' : null;
}

// A new period starts only when a service returns to its regular price.
export function proposalSchedule(services: ProposalService[], duration: number) {
    const breaks = new Set([duration]);
    let regular = 0;
    let setup = 0;
    for (const service of services) {
        if (service.introductoryRate) breaks.add(service.introductoryRate.months);
        regular += cents(getRecurringAmount(service));
        setup += cents(getSetupAmount(service));
    }
    let start = 1;
    let recurring = 0;
    const periods = [...breaks].sort((a, b) => a - b).map(end => {
        const monthly = services.reduce((sum, service) => {
            const intro = service.introductoryRate;
            return sum + cents(intro && end <= intro.months ? intro.price : getRecurringAmount(service));
        }, 0);
        const subtotal = monthly * (end - start + 1);
        recurring += subtotal;
        const period = { start, end, monthly: monthly / 100, subtotal: subtotal / 100 };
        start = end + 1;
        return period;
    });
    return {
        periods, regular: regular / 100, setup: setup / 100,
        saving: (regular * duration - recurring) / 100, total: (recurring + setup) / 100,
    };
}

export function negotiatedServices(services?: (ProposalService | string)[]) {
    if (!Array.isArray(services)) return null;
    const items = services.filter((item): item is ProposalService => !!item && typeof item !== 'string');
    return items.some(item => item.introductoryRate || item.complimentary) ? items : null;
}

// Calculate only for early termination by the client without cause, in the initial term.
// completedMonths counts elapsed service periods, not payments received.
export function earlyTerminationFee(services: ProposalService[], duration: number, completedMonths: number) {
    const error = pricingError(services, duration);
    if (error) throw new Error(error);
    if (!Number.isSafeInteger(completedMonths) || completedMonths < 0) {
        throw new RangeError('Informe a quantidade de mensalidades transcorridas.');
    }
    const { periods, regular } = proposalSchedule(services, duration);
    const remaining = periods.reduce((sum, period) => {
        const count = Math.max(0, period.end - Math.max(completedMonths, period.start - 1));
        return sum + count * cents(period.monthly);
    }, 0);
    return Math.min(remaining, Math.max(Math.round(remaining / 5), 3 * cents(regular))) / 100;
}
