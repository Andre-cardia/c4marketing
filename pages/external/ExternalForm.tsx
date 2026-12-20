import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { CheckCircle } from 'lucide-react';
import { useUserRole } from '../../lib/UserRoleContext';
import { canAccess } from '../../lib/navigation';
import { supabase } from '../../lib/supabase';
import { discardDraft, suspendDraft, takeDraft, type Draft, FormAccessDenied, withFormReturn,
    parseFormPath, type FormRoute, readForm, saveForm, type Answers, type FormSnapshot, type Receipt } from '../../modules/externalForms/public';
import TrafficSurvey from './TrafficSurvey';
import LandingPageSurvey from './LandingPageSurvey';
import WebsiteSurvey from './WebsiteSurvey';
import AccessGuideSurvey, { visibleGuideAnswers } from './AccessGuideSurvey';
import TrafficAccessForm from './TrafficAccessForm';

const screens = {
    'traffic-survey': TrafficSurvey, 'lp-survey': LandingPageSurvey, 'website-survey': WebsiteSurvey,
    'traffic-access': TrafficAccessForm, 'lp-access': AccessGuideSurvey, 'website-access': AccessGuideSurvey,
};

export type EditorProps = {
    answers: Answers;
    change: (key: string, value: string | string[]) => void;
    submit: () => void;
    locked: boolean;
    saving: boolean;
    notice: React.ReactNode;
};

function Message({ children }: React.PropsWithChildren) {
    return <main className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="bg-white text-slate-800 p-8 rounded-3xl shadow-xl max-w-lg text-center space-y-4">
            {children}
        </div>
    </main>;
}

function NoAccess({ retry, denied = true }: { retry?: () => void; denied?: boolean }) {
    const [error, setError] = useState(false);
    const switchAccount = async () => {
        discardDraft();
        try {
            const { error } = await supabase.auth.signOut({ scope: 'local' });
            if (error) setError(true);
        } catch { setError(true); }
    };
    return <Message>
        <h1 className="text-xl font-bold">{denied ? 'Acesso ao formulário negado' : 'Formulário indisponível'}</h1>
        <p role="alert">{denied ? 'Confira o link e use a conta vinculada ao contrato. Se precisar, fale com a equipe C4.'
            : 'Não foi possível consultar o formulário. Verifique sua conexão e tente novamente.'}</p>
        {retry && <button className="c4-primary" onClick={retry}>Tentar novamente</button>}
        <button className="underline block mx-auto" onClick={switchAccount}>Entrar com outra conta</button>
        {error && <p role="alert">Não foi possível sair. Tente novamente.</p>}
    </Message>;
}

export default function ExternalForm() {
    const { pathname, search } = useLocation();
    const route = useMemo(() => parseFormPath(pathname + search), [pathname, search]);
    const { userRole, email, loading } = useUserRole();
    if (!route) return <Message>
        <h1 className="text-xl font-bold">Link de formulário inválido</h1>
        <p>Confira o endereço completo ou peça um novo link à equipe C4.</p>
    </Message>;
    if (loading) return <Message>Verificando sua conta…</Message>;
    if (!userRole) return <Navigate replace to={withFormReturn('/', route.path)} />;
    const team = canAccess(userRole, '/projects');
    if (!team && userRole !== 'cliente') return <NoAccess />;
    if (pathname + search !== route.path) return <Navigate replace to={route.path} />;
    return <FormLoader key={JSON.stringify([route.path, email, userRole])} route={route} manager={team && route.manager} />;
}

type Target = { route: FormRoute; manager: boolean };

function FormLoader({ route, manager }: Target) {
    const [attempt, setAttempt] = useState(0);
    const [initial, setInitial] = useState<{ data: FormSnapshot; draft?: Draft } | 'denied' | 'unavailable'>();
    useEffect(() => {
        let current = true;
        readForm(route).then(
            data => {
                if (!current) return;
                if (route.form === 'lp-access' || route.form === 'website-access') data.answers = visibleGuideAnswers(data.answers);
                setInitial({ data, draft: takeDraft(route.path, data) });
            },
            error => { if (current) setInitial(error instanceof FormAccessDenied ? 'denied' : 'unavailable'); },
        );
        return () => { current = false; };
    }, [route, attempt]);
    if (initial === undefined) return <Message>Verificando o acesso ao formulário…</Message>;
    if (typeof initial === 'string') return <NoAccess denied={initial === 'denied'} retry={() => { setInitial(undefined); setAttempt(a => a + 1); }} />;
    return <Editor initial={initial.data} draft={initial.draft} route={route} manager={manager} />;
}

function Editor({ initial, draft, route, manager }: Target & { initial: FormSnapshot; draft?: Draft }) {
    const reconcile = draft && (draft.base.version !== initial.version || !initial.editable);
    const [base, setBase] = useState(reconcile ? draft.base : initial);
    const [answers, setAnswers] = useState(draft?.answers ?? initial.answers);
    const latest = useRef({ base, answers });
    useLayoutEffect(() => { latest.current = { base, answers }; }, [base, answers]);
    useLayoutEffect(() => () => suspendDraft(route.path, latest.current), [route.path]);
    const visible = (data: Answers) => route.form === 'lp-access' || route.form === 'website-access'
        ? visibleGuideAnswers(data) : data;
    const [receipt, setReceipt] = useState<Receipt>();
    const [error, setError] = useState('');
    const [remote, setRemote] = useState<FormSnapshot>(reconcile ? initial : undefined);
    const [busy, setBusy] = useState(false);
    const inFlight = useRef(false);
    const canEdit = (data: FormSnapshot) => data.editable && (data.status === 'pending' || manager);
    const locked = !canEdit(base);
    const Screen = screens[route.form];
    const { userRole } = useUserRole();
    const dirty = !locked && !receipt && JSON.stringify(answers) !== JSON.stringify(base.answers);
    useEffect(() => {
        if (!dirty) return;
        const warn = (event: BeforeUnloadEvent) => {
            event.preventDefault();
            event.returnValue = true;
        };
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, [dirty]);

    async function request(action: 'save' | 'check') {
        if (locked || inFlight.current || remote) return;
        if (action === 'save' && !Object.values(answers).some(v => Array.isArray(v) ? v.length : v.trim())) {
            setError('Preencha pelo menos uma resposta antes de enviar.');
            return;
        }
        inFlight.current = true;
        setBusy(true);
        setError('');
        try {
            if (action === 'check') {
                const latest = await readForm(route);
                if (latest.actor_id !== base.actor_id || latest.acceptance_id !== base.acceptance_id || latest.version < base.version) {
                    throw new Error('Versão incompatível.');
                }
                setRemote({ ...latest, answers: visible(latest.answers) });
            } else {
                const saved = await saveForm(route, base, answers);
                setBase({ ...base, answers, version: saved.version });
                setReceipt(saved);
                window.scrollTo(0, 0);
            }
        } catch (cause) {
            const conflict = cause && typeof cause === 'object' && 'code' in cause && cause.code === '40001';
            setError(conflict ? 'O formulário mudou. Confira a versão gravada antes de retomar.'
                : 'Não foi possível confirmar a gravação. Suas respostas continuam nesta tela.');
        } finally {
            inFlight.current = false;
            setBusy(false);
        }
    }

    function resume(latest: FormSnapshot, keepChanges: boolean) {
        // Conservar campos alterados em outra sessão quando o usuário não os editou aqui.
        const merged = { ...latest.answers };
        if (keepChanges) {
            for (const [key, value] of Object.entries(answers)) {
                if (JSON.stringify(value) !== JSON.stringify(base.answers[key])) merged[key] = value;
            }
        }
        setBase(latest);
        setAnswers(keepChanges ? visible(merged) : latest.answers);
        setRemote(undefined);
    }

    if (receipt) return <Message>
        <CheckCircle size={42} className="mx-auto text-green-600" />
        <h1 className="text-2xl font-bold">Respostas salvas</h1>
        <p>{base.status === 'completed' ? 'Formulário validado.' : 'Aguardando validação da equipe C4.'}</p>
        <p className="break-all text-sm">Projeto {route.id} · Versão {receipt.version}</p>
        <p>{new Date(receipt.saved_at).toLocaleString('pt-BR')}</p>
        <Link className="block font-semibold text-blue-800 underline" to={userRole === 'cliente'
            ? `/client?delivery=${route.id}`
            : `/projects/${base.acceptance_id}/${route.form.split('-')[0]}?delivery=${route.id}`}>
            {userRole === 'cliente' ? 'Voltar ao portal' : 'Voltar à entrega'}
        </Link>
        <button className="underline" onClick={() => setReceipt(undefined)}>Revisar respostas</button>
    </Message>;

    const notice = <>
        {error && <div role="alert" className="mt-5 rounded-xl p-4 bg-red-50 text-red-800">
            <p>{error}</p>
            <button type="button" className="underline" disabled={busy} onClick={() => request('check')}>
                Conferir versão gravada
            </button>
        </div>}
        {remote && <div role="status" className="mt-5 rounded-xl p-4 space-y-2 bg-blue-50 text-blue-900">
            <p>Versão gravada {remote.version} · {canEdit(remote)
                ? 'Ao retomar, seus campos editados terão preferência. Revise antes de enviar novamente.'
                : 'Formulário validado. Você pode consultar e copiar o rascunho antes de descartá-lo.'}</p>
            {canEdit(remote) && <button type="button" className="underline block" onClick={() => resume(remote, true)}>
                Retomar meu rascunho
            </button>}
            <button type="button" className="underline block" onClick={() => resume(remote, false)}>
                Descartar rascunho e abrir versão gravada
            </button>
        </div>}
    </>;

    return <main className="min-h-screen bg-slate-50 text-slate-800 py-10 px-4 sm:px-6">
        <div className="max-w-3xl mx-auto">
            <div className="mb-6 text-center">
                <img src="/logo.png" alt="C4" className="h-10 mx-auto mb-5" />
                {base.company && <p className="font-semibold">{base.company}</p>}
                <p className="text-sm text-slate-600">Contrato {base.acceptance_id} · Versão {base.version}</p>
                {locked && <p role="status" className="mt-3 rounded-xl bg-green-50 p-4 text-green-800">
                    {base.status === 'completed' ? 'Formulário validado' : 'Formulário bloqueado'} · Somente consulta
                </p>}
                {manager && !locked && <p>Você está editando como membro da equipe.</p>}
            </div>
            {dirty && <p role="status" className="my-3 rounded-xl p-3 text-sm bg-amber-50 text-amber-950">
                Alterações não salvas. Se sair ou recarregar a página, você poderá perder as respostas. Envie e aguarde a confirmação.
            </p>}
            <Screen answers={answers} locked={locked || !!remote} saving={busy} notice={notice}
                change={(key, value) => setAnswers(prev => visible({ ...prev, [key]: value }))}
                submit={() => request('save')} />
        </div>
    </main>;
}
