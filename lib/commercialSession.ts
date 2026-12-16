import type { CRMLead } from './crm';
import type { CommercialConditions } from './commercialConditions';
import type { ProposalService } from './proposalPricing';

export function initialProposal(lead: CRMLead | null) {
    return {
        companyName: lead?.company_name ?? '',
        responsibleName: lead?.name ?? '',
        mediaLimit: 0,
        contractDuration: 6,
        services: [] as ProposalService[],
    };
}

export type ProposalDraft = {
    proposal: ReturnType<typeof initialProposal>;
    conditions: CommercialConditions;
    dates: string[];
    retrySlug?: string;
};

export type PendingCreation = {
    slug: string;
    id?: number;
    lead?: Pick<CRMLead, 'id' | 'stage_id' | 'updated_at'>;
};

const prefix = 'c4:proposal:v1:';
const memory = new Map<string, string>();
// O texto de conversas nunca vai para a URL, history.state ou o armazenamento do navegador.
export const chatReturns = new Map<string, { conversationId: string; leadId: string }>();
export const chatReplies = new Map<string, string>();

export function compositionKey(profileId: string, leadId: string | null) {
    return prefix + JSON.stringify([profileId, leadId]);
}

export function saveComposition(key: string, draft: ProposalDraft | null, pending?: PendingCreation) {
    // Os campos numéricos vazios usam NaN durante a edição. JSON simples os converteria em null.
    const value = JSON.stringify({ draft, pending }, (_, v) => Number.isNaN(v) ? { emptyNumber: true } : v);
    memory.set(key, value);
    try {
        sessionStorage.setItem(key, value);
        return true;
    } catch {
        return false;
    }
}

export function readComposition(key: string): { draft?: ProposalDraft; pending?: PendingCreation } {
    try {
        const raw = memory.get(key) ?? sessionStorage.getItem(key);
        if (!raw) return {};
        const saved = JSON.parse(raw, (_, v) => v?.emptyNumber === true ? NaN : v);
        if (saved?.pending?.slug && typeof saved.pending.slug === 'string') return saved;
        if (Array.isArray(saved?.draft?.proposal?.services) && Array.isArray(saved.draft.dates) && saved.draft.conditions) {
            return saved;
        }
    } catch { /* Sessão indisponível ou versão ilegível. */ }
    return {};
}

export function clearComposition(key: string) {
    memory.delete(key);
    try { sessionStorage.removeItem(key); } catch { /* Apenas memória disponível. */ }
}

// A saída da conta também pode ocorrer depois de navegar para outra área.
export function clearCommercialSession() {
    memory.clear();
    chatReturns.clear();
    chatReplies.clear();
    try {
        for (const key of Object.keys(sessionStorage)) if (key.startsWith(prefix)) sessionStorage.removeItem(key);
    } catch { /* Apenas memória disponível. */ }
}
