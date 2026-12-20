import { useCompactCRM } from '../components/crm/CompactCRM';
import { crmLeadPath } from '../modules/comercial/public';
import PageHeading from '../components/PageHeading';
import { canAccess } from '../lib/navigation';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  Link2,
  Loader2,
  MessageSquare,
  Phone,
  QrCode,
  RefreshCw,
  Save,
  Search,
  Send,
  Settings2,
  User,
  Wifi,
} from 'lucide-react';
import QRCode from 'qrcode';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { chatReplies, chatReturns } from '../lib/commercialSession';

import { useCRMChatThread } from '../lib/useCRMChatThread';
import { useUserRole } from '../lib/UserRoleContext';
import {
  CRMChatConversation,
  CRMChatConversationStatus,
  CRMChatDiagnostics,
  CRMChatInstance,
  CRMChatInstanceFormState,
  CRMChatLeadSummary,
  CRMChatUser,
  EvolutionConnectMode,
  EvolutionOverview,
  connectEvolutionInstance,
  fetchCRMChatConversations,
  fetchCRMChatInstance,
  fetchCRMChatLeadOptions,
  fetchCRMChatUsers,
  formatChatDateTime,
  formatConversationClock,
  getConnectionBadgeClass,
  getConnectionLabel,
  getConversationTitle,
  getEvolutionOverview,
  getLeadDisplayLabel,
  getMessageBubbleClass,
  getUserDisplayLabel,
  isInvalidJwtMessage as isReauthMessage,
  mapInstanceToForm,
  markCRMConversationRead,
  normalizeConversationSearch,
  runCRMChatDiagnostics,
  saveEvolutionInstance,
  syncEvolutionInstance,
  updateCRMConversation,
} from '../lib/crmChat';

const statusOptions: Array<{ value: CRMChatConversationStatus; label: string }> = [
  { value: 'open', label: 'Aberta' },
  { value: 'pending', label: 'Pendente' },
  { value: 'resolved', label: 'Resolvida' },
  { value: 'archived', label: 'Arquivada' },
];

const REAUTH_MESSAGE = 'Sua sessão expirou ou ficou inválida. Atualize a página ou faça login novamente para continuar usando o CRM Chat.';

const SettingsToggle: React.FC<{
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
}> = ({ label, value, onChange }) => (
  <button
    type="button"
    onClick={() => onChange(!value)}
    className={`flex items-center justify-between gap-3 rounded-c4 border px-3 py-2 text-xs font-semibold transition-colors ${
      value
        ? 'border-brand-coral/40 bg-brand-coral/10 text-brand-coral'
        : 'border-slate-200 bg-white text-slate-500 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-400'
    }`}
  >
    <span>{label}</span>
    <span
      className={`inline-flex h-5 w-9 items-center rounded-full p-0.5 transition-colors ${
        value ? 'bg-brand-coral' : 'bg-slate-300 dark:bg-neutral-700'
      }`}
    >
      <span
        className={`h-4 w-4 rounded-full bg-white transition-transform ${
          value ? 'translate-x-4' : 'translate-x-0'
        }`}
      />
    </span>
  </button>
);

const CRMChat: React.FC = () => {
  // Uma troca de perfil invalida histórico em memória, respostas tardias e rascunhos.
  const { profileId } = useUserRole();
  return <CRMChatSession key={profileId} />;
};

const CRMChatSession: React.FC = () => {
  const navigate = useNavigate();
  const { userRole, profileId, loading: roleLoading } = useUserRole();
  const [params, setParams] = useSearchParams();
  const isReadOnly = roleLoading || !canAccess(userRole, '/crm-chat');
  const dashboardRequest = useRef(0);
  const dashboardBusy = useRef(false);
  const contextRevision = useRef(0);
  const [conversationsReady, setConversationsReady] = useState(false);
  const [dashboardReady, setDashboardReady] = useState(false);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [savingInstance, setSavingInstance] = useState(false);
  const [syncingInstance, setSyncingInstance] = useState(false);
  const [connectingInstance, setConnectingInstance] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [authExpired, setAuthExpired] = useState(false);
  const [runningDiagnostics, setRunningDiagnostics] = useState(false);
  const [diagnostics, setDiagnostics] = useState<CRMChatDiagnostics | null>(null);
  const [generatedQrPreview, setGeneratedQrPreview] = useState<string | null>(null);
  const [overview, setOverview] = useState<EvolutionOverview | null>(null);
  const [instance, setInstance] = useState<CRMChatInstance | null>(null);
  const [instanceDraft, setInstanceDraft] = useState<{ id?: string; form: CRMChatInstanceFormState } | null>(null);
  const instanceForm = instanceDraft && instanceDraft.id === instance?.id ? instanceDraft.form : mapInstanceToForm(instance);
  const setInstanceForm = (edit: (form: CRMChatInstanceFormState) => CRMChatInstanceFormState) =>
    setInstanceDraft({ id: instance?.id, form: edit(instanceForm) });
  const [conversations, setConversations] = useState<CRMChatConversation[]>([]);
  const [leads, setLeads] = useState<CRMChatLeadSummary[]>([]);
  const [users, setUsers] = useState<CRMChatUser[]>([]);
  const compact = useCompactCRM();
  const leadPicker = useRef<HTMLSelectElement>(null);
  const chatHeader = useRef<HTMLElement>(null);
  const [showConnection, setShowConnection] = useState(false);
  const [defaultId, setDefaultId] = useState<string | null>(null);
  const [conversationSearch, setConversationSearch] = useState('');
  // Mudar de contato é local. Apenas a volta explícita do CRM usa o endereço
  // da conversa para evitar uma escrita no histórico a cada troca de seleção.
  const location = useLocation();
  const returnKey = JSON.stringify([profileId, location.key]);
  const previous = chatReturns.get(returnKey);
  const explicitTarget = params.has('conversation_id') || params.has('lead_id') || params.has('escolher');
  const selectedConversationId = explicitTarget
    ? (params.has('escolher') ? null : params.get('conversation_id'))
    : previous?.conversationId ?? defaultId;
  const originLead = explicitTarget ? params.get('lead_id') : previous?.leadId ?? null;
  const matches = conversations.filter(row => row.id === selectedConversationId);
  const selectedConversation = matches.length === 1 && params.getAll('conversation_id').length < 2
    && params.getAll('lead_id').length < 2 && (originLead === null || (
      !!originLead && matches[0].lead_id === originLead
      && (!matches[0].contact?.lead_id || matches[0].contact.lead_id === originLead)
    )) ? matches[0] : null;
  const chooseConversation = (id: string) => {
    chatReturns.delete(returnKey);
    setDefaultId(id);
    if (explicitTarget) setParams({}, { replace: true });
  };

  const handleReauthRequired = useCallback((message?: string | null) => {
    ++dashboardRequest.current;
    setAuthExpired(true);
    setNotice(null);
    setPageError(message || REAUTH_MESSAGE);
    setLoading(false);
    setRefreshing(false);
    setSavingInstance(false);
    setSyncingInstance(false);
    setConnectingInstance(false);
  }, []);

  const conversationInstance = selectedConversation?.instance_id === instance?.id
    ? instance
    : selectedConversation?.instance;
  const connected = !!selectedConversation?.contact_id
    && selectedConversation.contact?.id === selectedConversation.contact_id
    && conversationInstance?.id === selectedConversation.instance_id
    && conversationInstance?.status === 'connected'
    && (!selectedConversation.instance || (
      selectedConversation.instance.id === selectedConversation.instance_id
      && selectedConversation.instance.status === 'connected'
    ));
  const thread = useCRMChatThread(
    selectedConversation, !isReadOnly && !authExpired, dashboardReady && connected, handleReauthRequired
  );
  const { draft, history, leadId: leadDraft, assigneeId: assignedUserDraft, status: statusDraft } = thread;
  const selectedLead = leads.find(lead => lead.id === leadDraft)
    ?? (selectedConversation?.lead?.id === leadDraft ? selectedConversation.lead : null);
  const linkedLeadId = selectedConversation?.lead_id;
  const replyKey = JSON.stringify([profileId, thread.key, linkedLeadId]);
  useLayoutEffect(() => {
    if (!selectedConversation || !conversationsReady) return;
    const reply = chatReplies.get(replyKey);
    if (reply !== undefined) {
      chatReplies.delete(replyKey);
      thread.editText(reply);
    }
    if (originLead && compact) chatHeader.current?.scrollIntoView({ block: 'start' });
  }, [replyKey, conversationsReady, originLead, compact]);
  const linkedLead = linkedLeadId ? leads.find(lead => lead.id === linkedLeadId)
    ?? (selectedConversation?.lead?.id === linkedLeadId ? selectedConversation.lead : null) : null;
  const selectedUser = users.find(user => user.id === assignedUserDraft)
    ?? (selectedConversation?.assigned_user?.id === assignedUserDraft ? selectedConversation.assigned_user : null);

  const messageList = useRef<HTMLDivElement>(null);
  const followLatest = useRef(true);
  useLayoutEffect(() => {
    if (!history.loaded) followLatest.current = true;
    const list = messageList.current;
    if (list && history.loaded && followLatest.current) list.scrollTop = list.scrollHeight;
  }, [history.loaded, history.messages]);

  const handleRunDiagnostics = async () => {
    setRunningDiagnostics(true);
    try {
      const result = await runCRMChatDiagnostics();
      setDiagnostics(result);
    } catch (error: any) {
      setDiagnostics({
        timestamp: new Date().toISOString(),
        supabaseUrl: null,
        hasAnonKey: false,
        session: {
          hasSession: false,
          email: null,
          expiresAt: null,
          tokenLooksValid: false,
        },
        getUser: {
          ok: false,
          error: error?.message || 'Falha ao executar diagnóstico.',
          email: null,
        },
        refreshSession: {
          ok: false,
          error: null,
          hasSession: false,
        },
        evolutionManager: {
          ok: false,
          status: null,
          body: null,
          error: null,
        },
      });
    } finally {
      setRunningDiagnostics(false);
    }
  };

  const qrPreviewSrc = useMemo(() => {
    const raw = instance?.qr_code || '';
    if (!raw) return null;
    if (raw.startsWith('data:image')) return raw;
    if (raw.startsWith('iVBOR') || raw.startsWith('/9j/') || raw.startsWith('R0lGOD')) {
      return `data:image/png;base64,${raw}`;
    }
    return generatedQrPreview;
  }, [generatedQrPreview, instance]);

  useEffect(() => {
    const raw = instance?.qr_code || '';

    if (!raw) {
      setGeneratedQrPreview(null);
      return;
    }

    if (raw.startsWith('data:image') || raw.startsWith('iVBOR') || raw.startsWith('/9j/') || raw.startsWith('R0lGOD')) {
      setGeneratedQrPreview(null);
      return;
    }

    let cancelled = false;

    QRCode.toDataURL(raw, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 260,
    })
      .then((dataUrl) => {
        if (!cancelled) {
          setGeneratedQrPreview(dataUrl);
        }
      })
      .catch((error) => {
        console.warn('Falha ao gerar QR visual a partir do payload textual:', error);
        if (!cancelled) {
          setGeneratedQrPreview(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [instance?.qr_code]);

  const filteredConversations = useMemo(() => {
    const term = normalizeConversationSearch(conversationSearch);
    if (!term) return conversations;

    return conversations.filter((conversation) => {
      const contact = conversation.contact;
      const lead = conversation.lead;
      const haystack = normalizeConversationSearch(
        [
          getConversationTitle(conversation),
          contact?.phone_number || '',
          contact?.whatsapp_jid || '',
          lead?.name || '',
          lead?.company_name || '',
          conversation.last_message_preview || '',
        ].join(' ')
      );

      return haystack.includes(term);
    });
  }, [conversationSearch, conversations]);

  useEffect(() => {
    if (isReadOnly || authExpired) return;
    void loadDashboard();
    const interval = window.setInterval(() => {
      if (!dashboardBusy.current) void loadDashboard({ silent: true });
    }, 15000);
    return () => {
      ++dashboardRequest.current;
      window.clearInterval(interval);
    };
  }, [isReadOnly, authExpired]);

  useEffect(() => {
    const observed = selectedConversation;
    if (!observed?.unread_count || !observed.updated_at || !observed.last_message_at || authExpired || isReadOnly
      || !history.loaded || history.pending || history.failure || history.observedVersion !== observed.updated_at
      || history.messages.at(-1)?.sent_at !== observed.last_message_at) return;

    void markCRMConversationRead(observed)
      .then(confirmed => {
        if (!confirmed) return;
        setConversations(current => current.map(row =>
          row.id === observed.id && row.updated_at === observed.updated_at
            && row.unread_count === observed.unread_count && row.last_message_at === observed.last_message_at
            ? { ...row, unread_count: 0, updated_at: confirmed.updated_at }
            : row
        ));
      })
      .catch(() => console.warn('Não foi possível confirmar a leitura da conversa.'));
  }, [isReadOnly, selectedConversation, history, authExpired]);

  const loadDashboard = async (options?: { silent?: boolean }) => {
    if (authExpired || isReadOnly) return;
    const request = ++dashboardRequest.current;
    dashboardBusy.current = true;
    const revision = contextRevision.current;
    const silent = options?.silent ?? false;
    if (!silent) {
      setLoading(true);
    } else {
      setRefreshing(true);
    }
    setPageError(null);

    let listConfirmed = false;
    try {
      const [fetchedInstance, fetchedConversations, fetchedLeads, fetchedUsers] = await Promise.all([
        fetchCRMChatInstance(),
        fetchCRMChatConversations(),
        fetchCRMChatLeadOptions(),
        fetchCRMChatUsers(),
      ]);

      if (request !== dashboardRequest.current) return;
      setInstance(fetchedInstance);
      setLeads(fetchedLeads);
      setUsers(fetchedUsers);

      // A lista pode ter sido lida antes da confirmação de um novo vínculo.
      if (revision === contextRevision.current) {
        setConversations(fetchedConversations);
        setConversationsReady(true);
        listConfirmed = true;
        setDefaultId((current) => {
          if (!current) return fetchedConversations[0]?.id || null;
          return fetchedConversations.some(row => row.id === current) ? current : null;
        });
      }

      const nextOverview = await getEvolutionOverview(fetchedInstance?.id);
      if (request !== dashboardRequest.current) return;
      setOverview(nextOverview);
      setInstance(nextOverview.instance || fetchedInstance);
      setDashboardReady(true);
    } catch (error: any) {
      if (request !== dashboardRequest.current) return;
      setDashboardReady(false);
      if (!listConfirmed && revision === contextRevision.current) setConversationsReady(false);
      if (isReauthMessage(error.message)) {
        handleReauthRequired();
      } else {
        setPageError(error.message || 'Não foi possível carregar a central de conversas.');
      }
    } finally {
      if (request === dashboardRequest.current) {
        dashboardBusy.current = false;
        setLoading(false);
        setRefreshing(false);
      }
    }
  };

  const handleSaveInstance = async () => {
    if (authExpired) return;
    setSavingInstance(true);
    setPageError(null);
    setNotice(null);

    try {
      const response = await saveEvolutionInstance({
        instanceId: instance?.id || null,
        ensureRemote: true,
        ...instanceForm,
      });

      setInstance(response.instance);
      setOverview((current) => ({
        config: current?.config || {
          isConfigured: false,
          hasApiBaseUrl: false,
          hasApiKey: false,
          hasWebhookToken: false,
          webhookUrl: null,
        },
        instance: response.instance,
        remote: response.remote || null,
        stats: current?.stats,
      }));
      setInstanceDraft(current => current === instanceDraft ? null : current);
      setNotice('Instância salva e provisionada na Evolution API.');
      await loadDashboard({ silent: true });
    } catch (error: any) {
      console.error('Erro ao salvar instância:', error);
      if (isReauthMessage(error.message)) {
        handleReauthRequired(error.message);
      } else {
        setPageError(error.message || 'Não foi possível salvar a instância.');
      }
    } finally {
      setSavingInstance(false);
    }
  };

  const handleSyncInstance = async () => {
    if (!instance?.id || authExpired) return;
    setSyncingInstance(true);
    setPageError(null);
    setNotice(null);

    try {
      const response = await syncEvolutionInstance(instance.id);
      setInstance(response.instance);
      setOverview((current) => current ? { ...current, instance: response.instance, remote: response.remote || null } : current);
      setNotice('Status da instância sincronizado.');
    } catch (error: any) {
      console.error('Erro ao sincronizar instância:', error);
      if (isReauthMessage(error.message)) {
        handleReauthRequired(error.message);
      } else {
        setPageError(error.message || 'Não foi possível sincronizar a instância.');
      }
    } finally {
      setSyncingInstance(false);
    }
  };

  const handleConnectInstance = async (connectMode: EvolutionConnectMode) => {
    if (!instance?.id || authExpired) return;
    setConnectingInstance(true);
    setPageError(null);
    setNotice(null);

    try {
      const response = await connectEvolutionInstance(instance.id, {
        connectMode,
        number: connectMode === 'pairing' ? instanceForm.owner_number : null,
      });
      setInstance(response.instance);
      setOverview((current) => current ? { ...current, instance: response.instance } : current);
      const connectPayload = response.connect || {};
      const qrCode = response.instance.qr_code || connectPayload.code || connectPayload.qrcode?.base64 || connectPayload.qrcode;
      const pairingCode = response.instance.settings?.last_pairing_code || connectPayload.pairingCode || connectPayload.response?.pairingCode;

      if (qrCode) {
        setNotice('QR code recebido da Evolution API e exibido na lateral.');
      } else if (pairingCode) {
        setNotice('Pairing code recebido da Evolution API e exibido na lateral.');
      } else {
        setNotice(
          connectMode === 'pairing'
            ? 'A Evolution aceitou a solicitacao de pairing, mas ainda nao devolveu codigo. Atualize o status em alguns segundos.'
            : 'A Evolution aceitou a solicitacao de QR, mas ainda nao devolveu imagem ou codigo. Atualize o status em alguns segundos.'
        );
      }
    } catch (error: any) {
      console.error('Erro ao conectar instância:', error);
      if (isReauthMessage(error.message)) {
        handleReauthRequired(error.message);
      } else {
        setPageError(error.message || 'Não foi possível iniciar a conexão da instância.');
      }
    } finally {
      setConnectingInstance(false);
    }
  };

  const handleSaveConversationContext = async () => {
    if (!selectedConversation || authExpired || isReadOnly || draft.saving || draft.sending || thread.cannotUnlink) return;
    thread.updateDraft(d => ({ ...d, saving: true, saved: false, contextError: undefined }));

    try {
      const confirmed = await updateCRMConversation(selectedConversation, {
        lead_id: leadDraft || null,
        assigned_user_id: assignedUserDraft || null,
        status: statusDraft,
      });

      if (originLead && thread.isActive()) chooseConversation(selectedConversation.id);
      ++contextRevision.current;
      setConversations((current) =>
        current.map((conversation) =>
          conversation.id === selectedConversation.id
          && conversation.instance_id === selectedConversation.instance_id
          && conversation.contact_id === selectedConversation.contact_id
            ? {
                ...conversation,
                ...confirmed,
                contact: conversation.contact && { ...conversation.contact, lead_id: confirmed.lead_id },
                lead: selectedLead,
                assigned_user: selectedUser,
              }
            : conversation
        )
      );
      thread.updateDraft(d => d.context === draft.context
        ? { ...d, saving: false, saved: true, context: {} }
        : { ...d, saving: false });
    } catch (error: any) {
      const contextError = error?.message || 'Não foi possível salvar o contexto da conversa.';
      thread.updateDraft(d => ({ ...d, saving: false, contextError }));
      if (thread.isActive() && isReauthMessage(contextError)) handleReauthRequired();
    }
  };

  const needsChoice = selectedConversation && (!linkedLeadId ||
    (selectedConversation.contact?.lead_id && selectedConversation.contact.lead_id !== linkedLeadId));
  const openLead = needsChoice ? (
    <button type="button" className="c4-secondary" onClick={() => leadPicker.current?.focus()}>
      Escolher oportunidade
    </button>
  ) : linkedLeadId && (
    <button
      disabled={authExpired || !conversationsReady || draft.saving || draft.sending}
      onClick={() => {
        if (!selectedConversation || !profileId) return;
        chatReturns.set(returnKey, { conversationId: selectedConversation.id, leadId: linkedLeadId });
        if (draft.text) chatReplies.set(replyKey, draft.text);
        navigate(crmLeadPath(linkedLeadId), { state: {
          chatOrigin: { conversationId: selectedConversation.id, leadId: linkedLeadId, profileId },
        } });
      }}
      className={compact ? "c4-primary" : "inline-flex w-full items-center justify-center gap-2 rounded-c4 border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-black text-emerald-700 transition hover:bg-emerald-100 dark:border-emerald-900/50 dark:bg-emerald-950/20 dark:text-emerald-300 dark:hover:bg-emerald-950/30"}
    >
      <CheckCircle2 size={16} />
      Abrir CRM
    </button>
  );

  if (!roleLoading && !canAccess(userRole, '/crm-chat')) {
    return (
      <div className="flex min-h-[420px] items-center justify-center rounded-c4 border border-slate-200 bg-white text-slate-500 dark:border-neutral-800 dark:bg-black/30 dark:text-neutral-400">
        <p>Acesso restrito a administradores, gestores e comercial.</p>
      </div>
    );
  }

  return (
    <div className="crm-chat space-y-3 lg:space-y-5 text-slate-900 dark:text-neutral-100">
      <PageHeading section="Chat CRM" title="Conversas">
          <button
            aria-label="Atualizar" title="Atualizar"
            onClick={() => loadDashboard()}
            className="c4-secondary"
          >
            <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} />
            <span className="crm-chat-caption">Atualizar</span>
          </button>
          {compact && <button className="c4-secondary" aria-label="Conexão" title="Conexão" aria-expanded={showConnection}
            onClick={() => setShowConnection(show => !show)}>
            <Settings2 size={16} /><span className="crm-chat-caption">Conexão</span>
          </button>}
          {(!compact || showConnection) && <>
          <button
            onClick={handleSyncInstance}
            disabled={!instance?.id || syncingInstance}
            className="c4-secondary"
          >
            {syncingInstance ? <Loader2 size={16} className="animate-spin" /> : <Wifi size={16} />}
            Sincronizar status
          </button>
          <button
            onClick={() => handleConnectInstance('qrcode')}
            disabled={!instance?.id || connectingInstance || isReadOnly}
            className="c4-primary"
          >
            {connectingInstance ? <Loader2 size={16} className="animate-spin" /> : <QrCode size={16} />}
            Gerar QR
          </button>
          <button
            onClick={() => handleConnectInstance('pairing')}
            disabled={!instance?.id || connectingInstance || isReadOnly || !instanceForm.owner_number.trim()}
            className="c4-secondary"
          >
            {connectingInstance ? <Loader2 size={16} className="animate-spin" /> : <Phone size={16} />}
            Código de pareamento
          </button>
          </>}
      </PageHeading>

      {(pageError || notice) && (
        <div
          className={`rounded-c4 border px-3 py-2 lg:px-4 lg:py-3 text-sm ${
            pageError
              ? 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-300'
              : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300'
          }`}
        >
          {pageError || notice}
        </div>
      )}

      {authExpired && (
        <div className="rounded-c4 border border-amber-200 bg-amber-50 px-4 py-4 text-sm text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="font-semibold">
              Diagnóstico objetivo da sessão e da Edge Function.
            </p>
            <button
              type="button"
              onClick={handleRunDiagnostics}
              disabled={runningDiagnostics}
              className="rounded-c4 border border-amber-300 px-3 py-1.5 text-xs font-semibold transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-amber-700 dark:hover:bg-amber-900/30"
            >
              {runningDiagnostics ? 'Executando...' : 'Executar diagnóstico'}
            </button>
          </div>
          {diagnostics && (
            <pre className="mt-3 overflow-x-auto rounded-c4 border border-amber-200 bg-white/70 p-3 text-xs leading-5 dark:border-amber-900/50 dark:bg-black/30">
{JSON.stringify(diagnostics, null, 2)}
            </pre>
          )}
        </div>
      )}

      <div className="grid gap-3 lg:gap-4 xl:grid-cols-[320px_minmax(0,1fr)_360px]">
        <aside className="overflow-hidden rounded-c4 border border-slate-200 bg-white shadow-sm dark:border-neutral-800 dark:bg-black/40">
          <div className="border-b border-slate-200 p-4 dark:border-neutral-800">
            <div className="flex items-center gap-2 rounded-c4 border border-slate-200 bg-slate-50 px-3 py-2 dark:border-neutral-800 dark:bg-neutral-950">
              <Search size={15} className="text-slate-400 dark:text-neutral-500" />
              <input
                value={conversationSearch}
                onChange={(event) => setConversationSearch(event.target.value)}
                placeholder="Buscar conversa, lead ou número"
                className="w-full border-none bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400 dark:text-neutral-100 dark:placeholder:text-neutral-600"
              />
            </div>
          </div>

          <div className="max-h-[28dvh] lg:max-h-[calc(100vh-280px)] overflow-y-auto custom-scrollbar">
            {loading ? (
              <div className="flex items-center justify-center px-4 py-12 text-sm text-slate-400 dark:text-neutral-500">
                <Loader2 size={18} className="mr-2 animate-spin" /> Carregando conversas...
              </div>
            ) : filteredConversations.length === 0 ? (
              <div className="px-5 py-12 text-center text-sm text-slate-400 dark:text-neutral-500">
                Nenhuma conversa encontrada.
              </div>
            ) : (
              filteredConversations.map((conversation) => {
                const selected = conversation.id === selectedConversationId;
                return (
                  <button
                    key={conversation.id}
                    onClick={() => {
                      chooseConversation(conversation.id);
                      if (compact) chatHeader.current?.scrollIntoView({ block: 'start' });
                    }}
                    className={`w-full border-b border-slate-100 px-4 py-3 text-left transition last:border-b-0 dark:border-neutral-900 ${
                      selected
                        ? 'bg-brand-coral/8'
                        : 'hover:bg-slate-50 dark:hover:bg-neutral-950/70'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-sm font-bold text-slate-900 dark:text-white">
                            {getConversationTitle(conversation)}
                          </p>
                          {conversation.unread_count > 0 && (
                            <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-brand-coral px-1.5 py-0.5 text-[10px] font-black text-white">
                              {conversation.unread_count}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 truncate text-xs text-slate-500 dark:text-neutral-500">
                          {conversation.last_message_preview || 'Sem mensagens registradas.'}
                        </p>
                        {conversation.lead && (
                          <p className="mt-1 truncate text-[11px] font-semibold text-slate-400 dark:text-neutral-600">
                            {conversation.lead.company_name}
                          </p>
                        )}
                      </div>
                      <span className="shrink-0 text-[11px] font-semibold text-slate-400 dark:text-neutral-600">
                        {formatConversationClock(conversation.last_message_at)}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        <section ref={chatHeader} className="scroll-mt-3 flex h-[calc(100dvh-220px)] min-h-[440px] flex-col overflow-hidden rounded-c4 border border-slate-200 bg-white shadow-sm dark:border-neutral-800 dark:bg-black/40 xl:min-h-[640px]">
          <div className="flex items-center justify-between gap-2 lg:gap-4 border-b border-slate-200 px-4 py-2 lg:px-5 lg:py-4 dark:border-neutral-800">
            {selectedConversation ? (
              <>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="truncate text-lg font-black text-slate-950 dark:text-white">
                      {getConversationTitle(selectedConversation)}
                    </h2>
                    <span className={`rounded-full px-2 py-1 text-[10px] font-black uppercase tracking-widest ${getConnectionBadgeClass(conversationInstance?.status)}`}>
                      {getConnectionLabel(conversationInstance?.status)}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-xs text-slate-500 dark:text-neutral-500">
                    {selectedConversation.contact?.phone_number || selectedConversation.contact?.whatsapp_jid || 'Sem número identificado'}
                  </p>
                </div>
                <button
                  aria-label="Atualizar chat"
                  onClick={() => thread.read('latest')}
                  disabled={authExpired || history.pending === 'older'}
                  className="inline-flex items-center gap-2 rounded-c4 border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 transition hover:border-slate-300 hover:text-slate-900 dark:border-neutral-800 dark:text-neutral-300 dark:hover:border-neutral-700 dark:hover:text-white"
                >
                  <RefreshCw size={14} className={history.pending ? 'animate-spin' : ''} />
                  {!compact && 'Atualizar chat'}
                </button>
              </>
            ) : (
              <div>
                <h2 className="text-lg font-black text-slate-950 dark:text-white">Selecione uma conversa</h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-neutral-500">
                  {conversationsReady && (explicitTarget || !!originLead)
                    ? 'Conversa ou vínculo indisponível. Escolha um contato na lista.'
                    : 'Escolha um contato para visualizar o histórico e responder.'}
                </p>
              </div>
            )}
          </div>

          {compact && openLead && (
            <div className="crm-chat-lead">
              <span>{needsChoice ? 'Confira o vínculo' : linkedLead?.company_name || 'Oportunidade vinculada'}</span>
              {openLead}
            </div>
          )}
          <div
            ref={messageList}
            onScroll={({ currentTarget: list }) => {
              followLatest.current = list.scrollHeight - list.scrollTop - list.clientHeight < 32;
            }}
            className="flex-1 overflow-y-auto bg-slate-50/70 px-5 py-5 dark:bg-neutral-950/50"
          >
            {!selectedConversation ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-slate-400 dark:text-neutral-500">
                <MessageSquare size={36} className="mb-3 opacity-40" />
                <p className="text-sm font-semibold">Nenhuma conversa selecionada.</p>
              </div>
            ) : !history.loaded && history.pending ? (
              <div className="flex h-full items-center justify-center text-sm text-slate-400 dark:text-neutral-500">
                <Loader2 size={18} className="mr-2 animate-spin" /> Carregando mensagens...
              </div>
            ) : !history.loaded ? null : history.messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-slate-400 dark:text-neutral-500">
                <Clock size={34} className="mb-3 opacity-40" />
                <p className="text-sm font-semibold">Ainda não há mensagens persistidas.</p>
                <p className="mt-1 text-xs">As conversas começam a aparecer aqui quando o webhook da Evolution API estiver ativo.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {history.hasOlder && (
                  <button
                    type="button"
                    className="c4-secondary mx-auto"
                    disabled={!!history.pending || authExpired || history.failure?.older === false}
                    onClick={() => thread.read('older')}
                  >
                    {history.pending === 'older' ? 'Carregando…' : 'Carregar mensagens anteriores'}
                  </button>
                )}
                {history.messages.map((message) => (
                  <div
                    key={message.id}
                    className={`max-w-[78%] rounded-2xl px-4 py-3 shadow-sm ${getMessageBubbleClass(message.direction)}`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[11px] font-black uppercase tracking-[0.2em] opacity-75">
                        {message.direction === 'outbound' ? 'Saída' : message.direction === 'system' ? 'Sistema' : 'Entrada'}
                      </span>
                      <span className="text-[11px] font-semibold opacity-70">
                        {formatConversationClock(message.sent_at)}
                      </span>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6">
                      {message.body || `[${message.message_type}]`}
                    </p>
                    <p className="mt-2 text-[11px] font-semibold opacity-70">
                      {message.direction === 'outbound' && ['queued', 'received', 'sent'].includes(message.status)
                        ? message.status === 'sent'
                          ? 'Enviada. Entrega ainda não confirmada.'
                          : message.external_message_id
                            ? 'Entrega pendente. Confira no provedor antes de reenviar.'
                            : 'Sem confirmação de entrega ou identificador externo.'
                        : ({ queued: 'Na fila', sent: 'Enviada', delivered: 'Entregue', received: 'Recebida',
                            read: 'Lida', failed: 'Falha no envio' } as const)[message.status]}
                    </p>
                    {message.direction === 'outbound' && message.external_message_id && (
                      <details className="mt-1 break-words text-xs">
                        <summary className="cursor-pointer py-2 font-semibold underline">Conferir recibo</summary>
                        <p>Compare no provedor o contato, a instância e o ID desta saída.</p>
                        {message.status==='queued' && <p>Na fila desde {new Date(message.sent_at).toLocaleString('pt-BR')} · {Math.max(0,Math.floor((Date.now()-Date.parse(message.sent_at))/86400000))} dia(s). Atualize o histórico antes de agir.</p>}
                        <dl className="my-2 space-y-1">
                          <div><dt>Contato</dt><dd>{getConversationTitle(selectedConversation)}</dd></div>
                          <div><dt>Instância</dt><dd>{conversationInstance?.evolution_instance_name || message.instance_id}</dd></div>
                          <div><dt>ID externo</dt><dd className="select-all break-all">{message.external_message_id}</dd></div>
                        </dl>
                        <button type="button" className="min-h-11 underline" disabled={!!history.pending || authExpired}
                          onClick={() => thread.read('latest')}>Atualizar histórico sem enviar</button>
                      </details>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <form
            key={thread.key}
            onSubmit={event => { event.preventDefault(); void thread.send(); }}
            className="border-t border-slate-200 p-4 dark:border-neutral-800">
            <div className="flex flex-col gap-3">
              {selectedConversation && thread.leadMismatch && (
                <p role="alert" className="text-sm text-amber-700 dark:text-amber-300">
                  {thread.cannotUnlink
                    ? 'O contato já tem um lead. Selecione o vínculo atual ou salve outro lead antes de enviar.'
                    : 'Salve o vínculo no contexto da conversa antes de enviar.'}
                </p>
              )}
              {history.failure && (
                <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">
                  {history.failure.message}{' '}
                  <button type="button" className="underline" disabled={!!history.pending || authExpired}
                    onClick={() => thread.read('retry')}>Tentar novamente</button>
                </p>
              )}
              {thread.pendingDuplicate && (
                <p role="status" className="text-sm text-amber-700 dark:text-amber-300">
                  Já existe uma saída igual pendente nesta conversa. Confira o recibo antes de repetir a mensagem.
                </p>
              )}
              {draft.sendError && (
                <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">
                  {draft.sendError.message} Confira o histórico antes de reenviar.{' '}
                  <button type="button" className="underline" disabled={!!history.pending || authExpired}
                    onClick={() => { void loadDashboard({ silent: true }); thread.read('latest'); }}>Rever histórico</button>
                </p>
              )}
              <textarea
                value={draft.text}
                onChange={(event) => thread.editText(event.target.value)}
                rows={3}
                placeholder={
                  isReadOnly
                    ? 'Perfil leitor não pode enviar mensagens.'
                    : !conversationInstance?.id
                    ? 'Configure a instância para começar a enviar.'
                    : !connected
                    ? 'Conecte o WhatsApp antes de enviar mensagens.'
                    : 'Digite a resposta para o contato.'
                }
                disabled={isReadOnly || authExpired || !connected}
                className="w-full rounded-c4 border border-slate-200 bg-white px-3 py-3 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-brand-coral dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100 dark:placeholder:text-neutral-600"
              />
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-slate-400 dark:text-neutral-600">
                  As mensagens enviadas aqui também registram atividade no lead vinculado.
                </p>
                <button
                  type="submit"
                  disabled={!thread.canSend}
                  className="inline-flex items-center gap-2 rounded-c4 bg-brand-coral px-4 py-2 text-sm font-black text-white transition hover:bg-brand-coral/90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {draft.sending ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                  Enviar
                </button>
              </div>
            </div>
          </form>
        </section>

        <aside className="flex min-w-0 flex-col gap-4 overflow-y-auto custom-scrollbar">
          <section className="order-last lg:order-none rounded-c4 border border-slate-200 bg-white p-4 shadow-sm dark:border-neutral-800 dark:bg-black/40">
            <div className="flex items-center gap-2">
              <Wifi size={16} className="text-brand-coral" />
              <h3 className="text-sm font-black uppercase tracking-[0.2em] text-slate-500 dark:text-neutral-500">
                Instância Evolution
              </h3>
            </div>

            <div className="mt-4 space-y-3">
              <div className="flex items-center justify-between rounded-c4 border border-slate-200 bg-slate-50 px-3 py-3 dark:border-neutral-800 dark:bg-neutral-950">
                <div>
                  <p className="text-xs font-black uppercase tracking-[0.2em] text-slate-400 dark:text-neutral-600">Status</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                    {instance?.label || 'Instância não configurada'}
                  </p>
                </div>
                <span className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.2em] ${getConnectionBadgeClass(instance?.status)}`}>
                  {getConnectionLabel(instance?.status)}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center text-[11px] font-semibold">
                <div className={`rounded-c4 border px-2 py-3 ${overview?.config.hasApiBaseUrl ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/20 dark:text-emerald-300' : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/20 dark:text-rose-300'}`}>
                  Base URL
                </div>
                <div className={`rounded-c4 border px-2 py-3 ${overview?.config.hasApiKey ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/20 dark:text-emerald-300' : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/20 dark:text-rose-300'}`}>
                  API Key
                </div>
                <div className={`rounded-c4 border px-2 py-3 ${overview?.config.hasWebhookToken ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900/50 dark:bg-emerald-950/20 dark:text-emerald-300' : 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900/50 dark:bg-rose-950/20 dark:text-rose-300'}`}>
                  Webhook
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-c4 border border-slate-200 bg-slate-50 px-3 py-3 dark:border-neutral-800 dark:bg-neutral-950">
                <div>
                  <p className="text-[11px] font-black uppercase tracking-[0.2em] text-slate-400 dark:text-neutral-600">Número</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">{instance?.connected_number || 'Não conectado'}</p>
                </div>
                <div>
                  <p className="text-[11px] font-black uppercase tracking-[0.2em] text-slate-400 dark:text-neutral-600">Webhook</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">{instance?.webhook_configured ? 'Ativo' : 'Pendente'}</p>
                </div>
              </div>
            </div>
          </section>

          <section className="rounded-c4 border border-slate-200 bg-white p-4 shadow-sm dark:border-neutral-800 dark:bg-black/40">
            <div className="flex items-center gap-2">
              <Settings2 size={16} className="text-brand-coral" />
              <h3 className="text-sm font-black uppercase tracking-[0.2em] text-slate-500 dark:text-neutral-500">
                Configuração
              </h3>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-[11px] font-black uppercase tracking-[0.2em] text-slate-400 dark:text-neutral-600">
                  Nome interno
                </label>
                <input
                  value={instanceForm.label}
                  onChange={(event) => setInstanceForm((current) => ({ ...current, label: event.target.value }))}
                  placeholder="Ex: WhatsApp Comercial"
                  className="w-full rounded-c4 border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-brand-coral dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-black uppercase tracking-[0.2em] text-slate-400 dark:text-neutral-600">
                  Nome da instância
                </label>
                <input
                  value={instanceForm.evolution_instance_name}
                  onChange={(event) => setInstanceForm((current) => ({ ...current, evolution_instance_name: event.target.value }))}
                  placeholder="Ex: c4-comercial"
                  className="w-full rounded-c4 border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-brand-coral dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-black uppercase tracking-[0.2em] text-slate-400 dark:text-neutral-600">
                  Número para pairing (opcional)
                </label>
                <input
                  value={instanceForm.owner_number}
                  onChange={(event) => setInstanceForm((current) => ({ ...current, owner_number: event.target.value }))}
                  placeholder="5511999999999"
                  className="w-full rounded-c4 border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-brand-coral dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100"
                />
                <p className="mt-2 text-xs leading-5 text-slate-500 dark:text-neutral-400">
                  Deixe em branco para tentar QR na tela. Preencha apenas se quiser pareamento por numero.
                </p>
              </div>

              <div className="grid gap-2">
                <SettingsToggle
                  label="Sempre online"
                  value={instanceForm.always_online}
                  onChange={(value) => setInstanceForm((current) => ({ ...current, always_online: value }))}
                />
                <SettingsToggle
                  label="Ler mensagens"
                  value={instanceForm.read_messages}
                  onChange={(value) => setInstanceForm((current) => ({ ...current, read_messages: value }))}
                />
                <SettingsToggle
                  label="Ler status"
                  value={instanceForm.read_status}
                  onChange={(value) => setInstanceForm((current) => ({ ...current, read_status: value }))}
                />
                <SettingsToggle
                  label="Sincronizar histórico"
                  value={instanceForm.sync_full_history}
                  onChange={(value) => setInstanceForm((current) => ({ ...current, sync_full_history: value }))}
                />
                <SettingsToggle
                  label="Rejeitar chamadas"
                  value={instanceForm.reject_call}
                  onChange={(value) => setInstanceForm((current) => ({ ...current, reject_call: value }))}
                />
                <SettingsToggle
                  label="Ignorar grupos"
                  value={instanceForm.groups_ignore}
                  onChange={(value) => setInstanceForm((current) => ({ ...current, groups_ignore: value }))}
                />
              </div>

              <button
                onClick={handleSaveInstance}
                disabled={savingInstance || isReadOnly}
                className="inline-flex w-full items-center justify-center gap-2 rounded-c4 bg-slate-950 px-4 py-2.5 text-sm font-black text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-200"
              >
                {savingInstance ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                Salvar e provisionar
              </button>

              {overview?.config.webhookUrl && (
                <div className="rounded-c4 border border-slate-200 bg-slate-50 px-3 py-3 text-[11px] text-slate-500 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-400">
                  <p className="font-black uppercase tracking-[0.2em] text-slate-400 dark:text-neutral-600">Webhook configurado</p>
                  <p className="mt-2 break-all leading-5">{overview.config.webhookUrl}</p>
                </div>
              )}
            </div>
          </section>

          {instance?.qr_code && (
            <section className="rounded-c4 border border-slate-200 bg-white p-4 shadow-sm dark:border-neutral-800 dark:bg-black/40">
              <div className="flex items-center gap-2">
                <QrCode size={16} className="text-brand-coral" />
                <h3 className="text-sm font-black uppercase tracking-[0.2em] text-slate-500 dark:text-neutral-500">
                  Pairing / QR
                </h3>
              </div>

              <div className="mt-4 space-y-3">
                {qrPreviewSrc ? (
                  <div className="rounded-c4 border border-slate-200 bg-white p-3 dark:border-neutral-800 dark:bg-neutral-950">
                    <img src={qrPreviewSrc} alt="QR code da Evolution API" className="mx-auto w-full max-w-[220px] rounded-xl" />
                  </div>
                ) : (
                  <div className="rounded-c4 border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-700 dark:border-amber-900/60 dark:bg-amber-950/20 dark:text-amber-300">
                    O provider retornou um código textual. Copie-o abaixo para pareamento manual, se necessário.
                  </div>
                )}

                <div className="rounded-c4 border border-slate-200 bg-slate-50 px-3 py-3 dark:border-neutral-800 dark:bg-neutral-950">
                  <p className="text-[11px] font-black uppercase tracking-[0.2em] text-slate-400 dark:text-neutral-600">Código bruto</p>
                  <p className="mt-2 break-all font-mono text-xs text-slate-600 dark:text-neutral-300">
                    {instance.qr_code}
                  </p>
                </div>

                {instance.settings?.last_pairing_code && (
                  <div className="rounded-c4 border border-slate-200 bg-slate-50 px-3 py-3 dark:border-neutral-800 dark:bg-neutral-950">
                    <p className="text-[11px] font-black uppercase tracking-[0.2em] text-slate-400 dark:text-neutral-600">Pairing code</p>
                    <p className="mt-2 font-mono text-sm font-bold text-slate-900 dark:text-white">
                      {instance.settings.last_pairing_code}
                    </p>
                  </div>
                )}
              </div>
            </section>
          )}

          <section className="rounded-c4 border border-slate-200 bg-white p-4 shadow-sm dark:border-neutral-800 dark:bg-black/40">
            <div className="flex items-center gap-2">
              <Link2 size={16} className="text-brand-coral" />
              <h3 className="text-sm font-black uppercase tracking-[0.2em] text-slate-500 dark:text-neutral-500">
                Contexto da conversa
              </h3>
            </div>

            {!selectedConversation ? (
              <div className="mt-4 rounded-c4 border border-dashed border-slate-200 px-4 py-6 text-sm text-slate-400 dark:border-neutral-800 dark:text-neutral-500">
                Selecione uma conversa para vincular lead e responsável.
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <div className="rounded-c4 border border-slate-200 bg-slate-50 px-3 py-3 dark:border-neutral-800 dark:bg-neutral-950">
                  <div className="flex items-start gap-3">
                    <Phone size={15} className="mt-0.5 text-slate-400 dark:text-neutral-600" />
                    <div>
                      <p className="text-[11px] font-black uppercase tracking-[0.2em] text-slate-400 dark:text-neutral-600">Contato</p>
                      <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">{getConversationTitle(selectedConversation)}</p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-neutral-500">
                        {selectedConversation.contact?.phone_number || selectedConversation.contact?.whatsapp_jid || 'Sem número'}
                      </p>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-black uppercase tracking-[0.2em] text-slate-400 dark:text-neutral-600">
                    Lead vinculado
                  </label>
                  <select
                    value={leadDraft}
                    ref={leadPicker}
                    aria-label="Lead vinculado"
                    disabled={authExpired || isReadOnly}
                    onChange={(event) => thread.editContext({ leadId: event.target.value })}
                    className="w-full rounded-c4 border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand-coral dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100"
                  >
                    <option value="">Sem vínculo</option>
                    {leadDraft && !leads.some(lead => lead.id === leadDraft) && (
                      <option value={leadDraft}>{selectedLead ? getLeadDisplayLabel(selectedLead) : 'Lead vinculado fora da lista'}</option>
                    )}
                    {leads.map((lead) => (
                      <option key={lead.id} value={lead.id}>
                        {lead.name} • {lead.company_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-black uppercase tracking-[0.2em] text-slate-400 dark:text-neutral-600">
                    Responsável
                  </label>
                  <select
                    value={assignedUserDraft}
                    aria-label="Responsável"
                    disabled={authExpired || isReadOnly}
                    onChange={(event) => thread.editContext({ assigneeId: event.target.value })}
                    className="w-full rounded-c4 border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand-coral dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100"
                  >
                    <option value="">Não atribuído</option>
                    {users.map((user) => (
                      <option key={user.id} value={user.id}>
                        {getUserDisplayLabel(user)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-black uppercase tracking-[0.2em] text-slate-400 dark:text-neutral-600">
                    Status da conversa
                  </label>
                  <select
                    value={statusDraft}
                    aria-label="Status da conversa"
                    disabled={authExpired || isReadOnly}
                    onChange={(event) => thread.editContext({ status: event.target.value as CRMChatConversationStatus })}
                    className="w-full rounded-c4 border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-brand-coral dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100"
                  >
                    {statusOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  onClick={handleSaveConversationContext}
                  disabled={draft.saving || draft.sending || isReadOnly || authExpired || thread.cannotUnlink}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-c4 border border-slate-200 bg-white px-4 py-2.5 text-sm font-black text-slate-900 transition hover:border-slate-300 disabled:cursor-not-allowed disabled:opacity-50 dark:border-neutral-800 dark:bg-neutral-950 dark:text-white dark:hover:border-neutral-700"
                >
                  {draft.saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                  Salvar contexto
                </button>
                {draft.saved && <p role="status" className="text-sm text-emerald-600">Contexto da conversa atualizado.</p>}
                {draft.contextError && <p role="alert" className="text-sm text-rose-600">{draft.contextError}</p>}

                <div className="grid gap-3 rounded-c4 border border-slate-200 bg-slate-50 px-3 py-3 dark:border-neutral-800 dark:bg-neutral-950">
                  <div className="flex items-start gap-3">
                    <Building2 size={15} className="mt-0.5 text-slate-400 dark:text-neutral-600" />
                    <div className="min-w-0">
                      <p className="text-[11px] font-black uppercase tracking-[0.2em] text-slate-400 dark:text-neutral-600">Lead atual</p>
                      <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                        {linkedLeadId && !linkedLead ? 'Lead fora da lista' : getLeadDisplayLabel(linkedLead)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <User size={15} className="mt-0.5 text-slate-400 dark:text-neutral-600" />
                    <div className="min-w-0">
                      <p className="text-[11px] font-black uppercase tracking-[0.2em] text-slate-400 dark:text-neutral-600">Responsável</p>
                      <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                        {getUserDisplayLabel(selectedUser)}
                      </p>
                    </div>
                  </div>
                </div>

                {!compact && openLead}
              </div>
            )}
          </section>

          {!overview?.config.isConfigured && (
            <section className="rounded-c4 border border-amber-200 bg-amber-50 p-4 text-sm text-amber-700 shadow-sm dark:border-amber-900/50 dark:bg-amber-950/20 dark:text-amber-300">
              <div className="flex items-start gap-2">
                <AlertTriangle size={18} className="mt-0.5" />
                <div>
                  <p className="font-black">Integração incompleta</p>
                  <p className="mt-1 leading-6">
                    Defina `EVOLUTION_API_BASE_URL`, `EVOLUTION_API_KEY` e `EVOLUTION_WEBHOOK_TOKEN` nas Edge Functions para ativar conexão, envio e webhooks.
                  </p>
                </div>
              </div>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
};

export default CRMChat;
