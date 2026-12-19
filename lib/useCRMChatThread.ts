import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import {
  belongsToConversation,
  fetchCRMChatMessages,
  isInvalidJwtMessage,
  sendEvolutionText,
  type ChatRecipient,
  type CRMChatConversation,
  type CRMChatConversationStatus,
  type CRMChatMessage,
} from './crmChat';

type History = {
  key?: string;
  loaded?: boolean;
  observedVersion?: string;
  messages: CRMChatMessage[];
  hasOlder: boolean;
  pending: 'latest' | 'older' | null;
  failure: { message: string; older: boolean } | null;
};

const emptyHistory: History = { messages: [], hasOlder: false, pending: null, failure: null };

type ContextEdits = {
  leadId?: string;
  assigneeId?: string;
  status?: CRMChatConversationStatus;
};

type Draft = {
  text: string;
  revision: number;
  context: ContextEdits;
  saving?: boolean;
  saved?: boolean;
  contextError?: string;
  sending?: boolean;
  sendError?: { message: string; afterRead: number; reviewed?: boolean };
};

const emptyDraft: Draft = { text: '', revision: 0, context: {} };

async function readHistory(target: ChatRecipient, previous: History, older: boolean, current: () => boolean) {
  const existing = previous.messages;
  let page = await fetchCRMChatMessages(target, older ? existing[0] : undefined);
  if (older) {
    const incoming = new Set(page.messages.map(row => row.id));
    return { messages: [...page.messages, ...existing.filter(row => !incoming.has(row.id))], hasOlder: page.hasOlder };
  }

  // Releia toda a janela aberta: uma sincronização pode inserir ou corrigir
  // mensagens antigas, inclusive antes da primeira quando já chegamos ao início.
  const oldest = existing[0];
  const batches = [page.messages];
  while (current() && previous.loaded && page.hasOlder
    && (!previous.hasOlder || !page.messages.some(row => row.id === oldest?.id))) {
    const cursor = page.messages[0];
    page = await fetchCRMChatMessages(target, cursor);
    if (page.messages[0]?.id === cursor.id) throw new Error('O histórico não avançou. Tente novamente.');
    batches.unshift(page.messages);
  }

  const latest = [...new Map(batches.flat().map(row => [row.id, row])).values()];
  const start = previous.hasOlder ? Math.min(latest.length - existing.length, latest.findIndex(row => row.id === oldest?.id)) : 0;
  return { messages: latest.slice(Math.max(0, start)), hasOlder: page.hasOlder || start > 0 };
}

type ReadMode = 'open' | 'latest' | 'older' | 'poll' | 'retry' | 'sent';

export function useCRMChatThread(
  conversation: CRMChatConversation | null,
  enabled: boolean,
  connected: boolean,
  onExpired: () => void,
) {
  const id = conversation?.id;
  const instanceId = conversation?.instance_id;
  const contactId = conversation?.contact_id;
  const key = JSON.stringify([id, instanceId, contactId]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const draft = drafts[key] ?? emptyDraft;
  const updateDraft = useCallback((change: (current: Draft) => Draft) => {
    setDrafts(all => {
      const previous = all[key] ?? emptyDraft;
      const next = change(previous);
      return next === previous ? all : { ...all, [key]: next };
    });
  }, [key]);

  const [snapshot, setHistory] = useState(emptyHistory);
  const history = snapshot.key === key ? snapshot : emptyHistory;
  const generation = useRef(0);
  const version = useRef(conversation?.updated_at);
  useLayoutEffect(() => { version.current = conversation?.updated_at; }, [conversation?.updated_at]);
  const active = useRef<{ key: string; read: (mode: ReadMode) => void } | null>(null);
  const sending = useRef(new Set<string>());

  // Invalide a seleção anterior antes da pintura, inclusive em A → B → A.
  useLayoutEffect(() => {
    if (!enabled || !id) {
      setHistory(emptyHistory);
      return;
    }
    const target = { id, instance_id: instanceId, contact_id: contactId };
    let view: History = { ...emptyHistory, key };
    let refreshAfterPage = false;
    const publish = (next: History) => {
      view = next;
      setHistory(next);
    };

    const read = async (mode: ReadMode) => {
      if (view.pending === 'older') {
        if (mode === 'sent' || mode === 'poll') refreshAfterPage = true;
        return;
      }
      if (mode === 'poll' && view.pending) return;
      const older = mode === 'older' || (mode === 'retry' && !!view.failure?.older);
      if (older && (view.pending || !view.hasOlder || view.failure?.older === false)) return;

      const request = ++generation.current;
      const observedVersion = older ? view.observedVersion : version.current;
      const current = () => generation.current === request;
      publish({ ...view, pending: older ? 'older' : 'latest' });
      try {
        const result = await readHistory(target, view, older, current);
        if (!current()) return;
        publish({ ...result, key, observedVersion, loaded: true, pending: null, failure: null });
        if (!older) {
          // Uma atualização automática pode liberar a próxima tentativa, mas o
          // aviso de uma falha ocorrida fora da tela deve continuar visível.
          updateDraft(d => {
            if (!d.sendError || request <= d.sendError.afterRead) return d;
            if (mode === 'latest' || mode === 'retry') return { ...d, sendError: undefined };
            return { ...d, sendError: { ...d.sendError, reviewed: true } };
          });
        }
        if (refreshAfterPage) {
          refreshAfterPage = false;
          void read('poll');
        }
      } catch (error: any) {
        if (!current()) return;
        const message = error?.message || 'Não foi possível carregar as mensagens.';
        publish({ ...view, pending: null, failure: { message, older } });
        if (isInvalidJwtMessage(message)) onExpired();
      }
    };

    active.current = { key, read };
    void read('open');
    const timer = window.setInterval(() => void read('poll'), 15000);
    return () => {
      ++generation.current;
      active.current = null;
      window.clearInterval(timer);
    };
  }, [enabled, id, instanceId, contactId, key, updateDraft, onExpired]);

  const leadId = draft.context.leadId ?? conversation?.lead_id ?? '';
  const contact = conversation?.contact;
  const recipientNumber = (contact?.phone_number_normalized || contact?.phone_number || contact?.whatsapp_jid || '').replace(/\D/g, '');
  const instanceName = conversation?.instance?.evolution_instance_name;
  const cannotUnlink = !leadId && !!contact?.lead_id;
  const leadMismatch = (leadId || null) !== conversation?.lead_id || (leadId || null) !== contact?.lead_id;
  const assigneeId = draft.context.assigneeId ?? conversation?.assigned_user_id ?? '';
  const status = draft.context.status ?? conversation?.status ?? 'open';
  const pendingDuplicate = !!draft.text.trim() && history.messages.some(row =>
    row.direction === 'outbound' && row.status === 'queued' && !!row.external_message_id
    && row.body?.trim() === draft.text.trim());
  const canSend = !pendingDuplicate && enabled && connected && !!history.loaded && !!id && !!instanceId && !!contactId && !!draft.text.trim()
    && !!instanceName && !!recipientNumber && !!contact?.whatsapp_jid && !leadMismatch && !draft.contextError
    && !history.pending && !history.failure && !draft.sending && (!draft.sendError || draft.sendError.reviewed) && !draft.saving;

  const send = async () => {
    if (!canSend || active.current?.key !== key || sending.current.has(key)) return;
    sending.current.add(key);
    updateDraft(d => ({ ...d, sending: true, sendError: undefined }));
    try {
      const { message } = await sendEvolutionText({
        conversationId: id,
        instanceId,
        instanceName,
        senderNumber: conversation.instance?.connected_number ?? null,
        contactId,
        recipientNumber,
        recipientJid: contact.whatsapp_jid,
        leadId: leadId || null,
        text: draft.text.trim(),
      });
      if (!message?.id || !belongsToConversation(message, conversation) || message.direction !== 'outbound'
        || message.status === 'failed' || message.lead_id !== (leadId || null)) {
        throw new Error('Não foi possível confirmar o envio.');
      }
      updateDraft(d => ({
        ...d,
        sending: false,
        text: d.revision === draft.revision ? '' : d.text,
      }));
      if (active.current?.key === key) active.current.read('sent');
    } catch (error: any) {
      const message = error?.message || 'Não foi possível enviar a mensagem.';
      const afterRead = generation.current;
      updateDraft(d => ({ ...d, sending: false, sendError: { message, afterRead } }));
      if (active.current?.key === key && isInvalidJwtMessage(message)) onExpired();
    } finally {
      sending.current.delete(key);
    }
  };

  return {
    key, history, draft, leadId, leadMismatch, cannotUnlink, assigneeId, status, canSend, pendingDuplicate, send, updateDraft,
    isActive: () => active.current?.key === key,
    read: (mode: 'latest' | 'older' | 'retry') => active.current?.read(mode),
    editContext: (change: ContextEdits) => updateDraft(d => ({
      ...d, context: { ...d.context, ...change }, saved: false, contextError: undefined,
    })),
    editText: (text: string) => updateDraft(d => ({ ...d, text, revision: d.revision + 1 })),
  };
}
