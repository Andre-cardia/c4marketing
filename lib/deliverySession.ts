import type { Progress } from '../modules/operacao/public';

const prefix = 'c4:delivery:';

export function deliveryDraftKey(profileId: string, record: Progress) {
    return prefix + JSON.stringify([profileId, record.acceptance_id, record.id]);
}

type Draft = { owner: string; stage: Progress['stage']; next: string; version: number };
const drafts = new Map<string, Draft>();
export function readDraft(key: string, stages: Record<Progress['stage'], string>): Draft | null {
    try {
        const draft = drafts.get(key) ?? JSON.parse(sessionStorage.getItem(key) || 'null');
        if (draft && typeof draft.owner === 'string' && typeof draft.next === 'string' && draft.next.length <= 320 &&
            Object.hasOwn(stages, draft.stage) && Number.isSafeInteger(draft.version)) return draft;
    } catch { /* A sessão pode estar indisponível. */ }
    return null;
}

export function storeDraft(key: string, draft: Draft | null) {
    if (draft) drafts.set(key, draft);
    else drafts.delete(key);
    try {
        if (draft) sessionStorage.setItem(key, JSON.stringify(draft));
        else sessionStorage.removeItem(key);
        return true;
    } catch { return false; }
}

export function clearDeliverySession() {
    drafts.clear();
    try {
        for (const key of Object.keys(sessionStorage)) if (key.startsWith(prefix)) sessionStorage.removeItem(key);
    } catch { /* Apenas memória disponível. */ }
}
