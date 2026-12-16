import { brainFailureCode, validBrainAnswer } from './brain-wire.js';
export { validBrainAnswer, hasBrainError } from './brain-wire.js';

// Contrato comum da função, dos clientes e do adaptador para o histórico anterior.
export interface BrainDocument {
    id: string;
    content: string;
    metadata: Record<string, any>;
    similarity?: number;
}

export type BrainFailure = {
    ok: false;
    code: 'reauth' | 'forbidden' | 'unavailable' | 'agenda' | 'invalid' | 'scope' | 'task_ui' | 'write_unconfirmed';
};

export type BrainSuccess = {
    ok: true;
    answer: string;
    documents: BrainDocument[];
    meta?: Record<string, any>;
};

export type AskBrainResponse = BrainSuccess | BrainFailure;

export function isUuid(value: unknown): value is string {
    return typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
}

export function usableBrainDocument(doc: any): boolean {
    const meta = doc?.metadata;
    const content = doc?.content;
    if (typeof content !== 'string' || !content.trim()) return false;
    const assistantPrefix = /^\s*(?:MEMÓRIA COGNITIVA \([^)]+\)\s*)?(?:\[ASSISTANT\]|ASSISTANT)\s*:\s*/i;
    if (meta?.type !== 'chat_log' && meta?.source_table !== 'chat_messages' && !assistantPrefix.test(content)) return true;
    if (meta?.role === 'user') return true;
    return validBrainAnswer(content.replace(assistantPrefix, ''));
}

export function brainResult(body: any): AskBrainResponse {
    const meta = body?.meta;
    const code = brainFailureCode(body);
    if (code) return { ok: false, code };
    const documents = Array.isArray(body.documents) ? body.documents.filter((doc: any) =>
        usableBrainDocument(doc) && typeof doc?.id === 'string'
        && (doc.metadata?.title == null || typeof doc.metadata.title === 'string')
        && (doc.metadata?.source == null || typeof doc.metadata.source === 'string')) : [];
    return { ok: true, answer: body.answer, documents, meta };
}

export function isTrafficOutOfScopeIntent(text: string) {
    const q = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return ['mrr', 'arr', 'faturamento', 'receita', 'run rate', 'recorrente', 'mensalidade',
        'ticket medio', 'financeiro', 'financeira', 'proposta', 'orcamento', 'setup fee', 'media limit',
        'pricing', 'comercial', 'taxa de fechamento', 'close rate'].some(term => q.includes(term));
}

export const TRAFFIC_SESSION_PREFIX = 'TrafficAgent:';
export const LEGACY_TRAFFIC_SESSION_MARKERS = [
    'agente de trafego - chat dedicado',
    'agente de tráfego - chat dedicado',
    'agente de gestao de trafego',
    'agente especialista em gestao de trafego',
];

export function normalizeText(value: string): string {
    return (value || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
}

export function isTrafficSession(session: { title: string }): boolean {
    const normalizedTitle = normalizeText(session.title || '');
    if (normalizedTitle.startsWith(normalizeText(TRAFFIC_SESSION_PREFIX))) return true;
    return LEGACY_TRAFFIC_SESSION_MARKERS.some((marker) => normalizedTitle.includes(normalizeText(marker)));
}
