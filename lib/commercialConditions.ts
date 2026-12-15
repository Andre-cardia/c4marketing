import { displayDate } from './paymentDates.ts';

export const CONDITIONS_REVISION = '2026-12-14.2';
export const COMMERCIAL_EMAIL = 'comercial@c4marketing.com.br';

// Only terms intended for the public offer. Personal contacts belong in contract_signings.
export type CommercialConditions = {
    validUntil: string;
    deliveries: string;
    reviewDays: number;
    correctionDays: number;
    handoverDays: number;
    revisions: number;
    landingIntegration?: string;
    media?: { google: number; meta: number };
};

export type ServiceList = ({id: string} | string)[];
export const hasService = (list: ServiceList, id: string) =>
    list.some(s => (typeof s === 'string' ? s : s.id) === id);

export const businessDate = (now = new Date()) => new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(now);

export function emptyConditions(): CommercialConditions {
    return { validUntil: '', deliveries: '', reviewDays: 5, correctionDays: 5, handoverDays: 5, revisions: 2 };
}

function text(value: unknown, label: string, limit: number) {
    const clean = typeof value === 'string' ? value.normalize('NFC').trim().replace(/\s+/g, ' ') : '';
    if (!clean || clean.length > limit || /[^\x20-\x7e\xa0-\xff–—“”‘’]/.test(clean)) {
        throw new Error('Confira o campo ' + label + '. Use texto sem emojis.');
    }
    return clean;
}

export function readConditions(input: CommercialConditions, services: ServiceList, today = businessDate()) {
    const date = input?.validUntil;
    if (typeof date !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(Date.parse(date)) ||
        new Date(date).toISOString().slice(0, 10) !== date || date < today) {
        throw new Error('Defina uma validade para a proposta a partir de hoje.');
    }
    const { reviewDays, correctionDays, handoverDays, revisions } = input;
    if (![reviewDays, correctionDays, handoverDays].every(v => Number.isSafeInteger(v) && v > 0 && v <= 365) ||
        !Number.isSafeInteger(revisions) || revisions < 0 || revisions > 99) {
        throw new Error('Informe prazos de 1 a 365 dias e de 0 a 99 rodadas de revisão.');
    }
    const result: CommercialConditions = {
        validUntil: date, deliveries: text(input.deliveries, 'entregas', 600),
        reviewDays, correctionDays, handoverDays, revisions,
    };
    if (hasService(services, 'landing_page')) {
        result.landingIntegration = text(input.landingIntegration, 'integração da página', 240);
    }
    if (hasService(services, 'traffic_management') && input.media != null) {
        const { google, meta } = input.media;
        if (![google, meta].every(v => Number.isFinite(v) && v >= 0 && v < 1e9 && Math.round(v * 100) / 100 === v)
            || google + meta <= 0) throw new Error('Confira os tetos de mídia. Use até dois decimais e ao menos um valor positivo.');
        result.media = { google, meta };
    }
    return result;
}

const currency = (n: number) => n.toLocaleString('pt-BR', {style:'currency', currency:'BRL'});
export function offerSummary(c: CommercialConditions | null | undefined, traffic: boolean, estimate?: number) {
    const lines: string[] = [];
    if (c) {
        lines.push('Validade para solicitar a assinatura até ' + displayDate(c.validUntil) + ', inclusive, no horário de Brasília.');
        lines.push('Entregas e frequência acordadas — ' + c.deliveries);
        if (c.landingIntegration) lines.push('Integração e teste da página — ' + c.landingIntegration);
        lines.push('Rodadas de revisão incluídas por entrega — ' + c.revisions +
            '. Prazo de resposta do cliente em dias úteis — ' + c.reviewDays + '.');
    }
    if (traffic) {
        if (c?.media) {
            lines.push('Tetos de mídia por mês civil em reais, separados dos honorários — Google Ads ' +
                currency(c.media.google) + ' e Meta Ads ' + currency(c.media.meta) +
                '. Limite zero impede a ativação do canal. Não há transferência entre canais nem acúmulo entre meses sem autorização escrita.');
            lines.push('A autorização destes limites depende da confirmação expressa do cliente e das duas assinaturas. Antes da ativação, identificar por escrito as contas do cliente e os responsáveis pela operação.');
        } else {
            lines.push((estimate && estimate > 0 ? 'Estimativa de mídia por mês — ' + currency(estimate) + '. ' : '') +
                'Verba pendente. A estimativa não autoriza gastos. A C4 somente ativará campanhas após aprovação escrita das contas, período e limites por plataforma.');
        }
    }
    return lines;
}

export type PartyDetails = {
    agencyAddress: string;
    agencyEmail: string;
    agencyRole: string;
    clientRole: string;
    creativeApprover: string;
    spendingApprover: string;
    dataPlan: string;
};
export function readPartyDetails(body: Record<string, unknown>, clientEmail: string): PartyDetails {
    const email = (key: string, fallback = '') => {
        const value = text(body[key] || fallback, key, 180).toLowerCase();
        if (!/^[\w.+-]+@[\w.-]+\.[a-z]{2,}$/.test(value)) throw new Error('Confira os e-mails de contato e aprovação.');
        return value;
    };
    const agencyAddress = text(body.agencyAddress, 'endereço da C4', 240);
    if (!/\b\d{5}-?\d{3}\b/.test(agencyAddress)) throw new Error('Inclua o CEP no endereço da C4.');
    return {
        agencyAddress, agencyEmail: email('agencyEmail'),
        agencyRole: text(body.agencyRole, 'cargo na C4', 100),
        clientRole: text(body.clientRole, 'cargo na contratante', 100),
        creativeApprover: email('creativeApprover', clientEmail),
        spendingApprover: email('spendingApprover', clientEmail),
        dataPlan: text(body.dataPlan, 'instruções de dados', 800),
    };
}
export function partyLines(p: PartyDetails, clientEmail: string) {
    return [
        'Sede da C4 — ' + p.agencyAddress + '. Representante da C4 — ' + p.agencyRole +
            '. Representante da contratante — ' + p.clientRole + '.',
        'Notificações formais, privacidade e incidentes — C4: ' + p.agencyEmail + ' | Contratante: ' + clientEmail + '.',
        'Contatos autorizados pela contratante — aprovação de entregas: ' + p.creativeApprover +
            ' | aprovação de despesas: ' + p.spendingApprover + '.',
        'Instruções de tratamento de dados e sistemas autorizados — ' + p.dataPlan,
    ];
}

export function highlightClause(line: string) {
    return /multa|suspensão|renovados automaticamente|não garante|tetos de mídia|verba pendente|foro da comarca|prazos de implantação|arrependimento/i.test(line);
}
