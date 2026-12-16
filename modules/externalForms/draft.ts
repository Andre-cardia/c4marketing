import type { Answers, FormSnapshot } from './service';

// Só o editor interrompido nesta aba. Nunca armazenar as respostas no navegador.
export type Draft = { base: FormSnapshot; answers: Answers };
const lifetime = 15 * 60_000;
let pending: (Draft & { path: string; expires: number }) | undefined;
let timer: ReturnType<typeof setTimeout>;

export function discardDraft() {
    clearTimeout(timer);
    pending = undefined;
}

export function suspendDraft(path: string, draft: Draft) {
    discardDraft();
    if (location.pathname + location.search !== path || draft.answers === draft.base.answers) return;
    pending = { ...draft, path, expires: Date.now() + lifetime };
    timer = setTimeout(discardDraft, lifetime);
}

// Uma nova leitura autorizada é obrigatória. Versões mais recentes só podem
// ser conciliadas na tela de conflito, nunca substituídas automaticamente.
export function takeDraft(path: string, current: FormSnapshot): Draft | undefined {
    const draft = pending;
    discardDraft();
    if (!draft || draft.expires <= Date.now() || path !== draft.path
        || draft.base.actor_id !== current.actor_id || draft.base.acceptance_id !== current.acceptance_id
        || draft.base.version > current.version) return;
    return draft;
}
