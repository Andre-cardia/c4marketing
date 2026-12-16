import React, { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { accessPath } from '../lib/accessReturn';
import { recoveryLink, recoveryDestination } from '../lib/recoveryLink';
import { AccessLayout, PasswordField } from '../components/AccessLayout';

type Identity = { id: string; email: string };

async function validateLink(link: ReturnType<typeof recoveryLink>): Promise<Identity | null> {
    const { query, hash, type } = link;
    if (link.error || !link.callback || (type && type !== 'recovery' && type !== 'invite')) return null;
    const access = hash.get('access_token');
    const refresh = hash.get('refresh_token');
    const code = query.get('code');
    const token = hash.get('token_hash') || query.get('token_hash');
    const result = token && (type === 'recovery' || type === 'invite')
        ? await supabase.auth.verifyOtp({ type, token_hash: token })
        : code ? await supabase.auth.exchangeCodeForSession(code)
        : access && refresh ? await supabase.auth.setSession({access_token: access, refresh_token: refresh})
        : null;
    // Um link ausente ou recusado nunca aproveita a conta aberta na aba.
    if (!result || result.error || !result.data.session?.user.id) return null;
    const expected = result.data.session.user.id;
    const {data: {user}, error} = await supabase.auth.getUser();
    if (error || !user?.email || user.id !== expected) return null;
    return {id: user.id, email: user.email};
}

export default function SetPassword() {
    const location = useLocation();
    return <RecoveryForm key={location.key} />;
}

function RecoveryForm() {
    const navigate = useNavigate();
    const [link] = useState(() => recoveryLink(window.location));
    const destination = recoveryDestination(link, window.location.origin);
    // O pré-carregamento de um e-mail não deve consumir a credencial.
    const [confirmLink, setConfirmLink] = useState(() =>
        !link.error && link.type === 'recovery' && !!link.hash.get('token_hash'));
    const login = accessPath('/', destination);
    const [identity, setIdentity] = useState<Identity | null>();
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [saved, setSaved] = useState(false);
    const validation = useRef<Promise<Identity | null> | null>(null);

    useEffect(() => {
        let active = true;
        // Manter só o destino e o sinal de recuperação. Recarregar não deve
        // reaproveitar a sessão de outra conta nem tentar trocar o mesmo código.
        if (link.hasCredentials || link.error) {
            const clean = new URL(accessPath('/recover-password', destination), window.location.origin);
            clean.searchParams.set('type', 'recovery');
            window.history.replaceState(window.history.state, '', clean.pathname + clean.search);
        }
        if (confirmLink) return;
        validation.current ??= validateLink(link).catch(() => null);
        void validation.current.then(user => {
            if (active) setIdentity(user);
        });
        return () => { active = false; };
    }, [link, destination, confirmLink]);

    useEffect(() => {
        if (!saved) return;
        const timer = window.setTimeout(() => navigate(login, { replace: true }), 1400);
        return () => window.clearTimeout(timer);
    }, [saved, login, navigate]);

    const save = async (event: React.FormEvent) => {
        event.preventDefault();
        if (!identity || loading || saved) return;
        if (password !== confirmPassword) return setError('As senhas não conferem.');
        if (password.length < 6) return setError('A senha deve ter pelo menos 6 caracteres.');
        setError('');
        setLoading(true);
        try {
            const {data: {user}, error: invalid} = await supabase.auth.getUser();
            if (invalid || user?.id !== identity.id) return setIdentity(null);
            const {error: failed} = await supabase.auth.updateUser({password});
            if (failed?.status === 401 || failed?.status === 403) return setIdentity(null);
            if (failed) {
                setError(failed.code === 'same_password' ? 'Escolha uma senha diferente da atual.'
                    : 'Não foi possível salvar a senha. Verifique os campos e tente novamente.');
                return;
            }
            setSaved(true);
        } catch {
            setError('Não foi possível confirmar a alteração. Confira sua conexão e tente novamente.');
        } finally {
            setLoading(false);
        }
    };

    if (confirmLink) return <AccessLayout title="Definir senha">
        <p>Continue para validar o link e escolher sua senha. Se você não pediu acesso, feche esta página.</p>
        <button type="button" className="c4-primary w-full" onClick={() => setConfirmLink(false)}>
            Continuar para definir senha
        </button>
        <div className="c4-access-links">
            <button onClick={() => navigate(login, { replace: true })}>Voltar ao login</button>
        </div>
    </AccessLayout>;

    return <AccessLayout title="Recuperação de Senha">
        {identity === undefined ? <p role="status">Validando link de recuperação…</p>
        : !identity ? <>
            <p role="alert">Link de recuperação inválido ou expirado.</p>
            <p>Solicite um novo link com o e-mail da sua conta e abra a mensagem mais recente.</p>
            <button type="button" className="c4-primary w-full"
                onClick={() => navigate(accessPath('/', destination, true), { replace: true })}>
                Solicitar novo link
            </button>
            <div className="c4-access-links">
                <button onClick={() => navigate(login, { replace: true })}>Voltar ao login</button>
            </div>
        </> : saved ? <p role="status">Senha atualizada. Redirecionando…</p> : <>
            <p>Defina uma nova senha para {identity.email}.</p>
            {error && <p role="alert">{error}</p>}
            <form onSubmit={save}>
                <PasswordField label="Nova senha" value={password} minLength={6} visible={showPassword}
                    autoComplete="new-password" placeholder="Mínimo de 6 caracteres"
                    onChange={e => setPassword(e.target.value)} toggle={() => setShowPassword(!showPassword)} />
                <PasswordField label="Confirmar senha" value={confirmPassword} minLength={6} visible={showPassword}
                    autoComplete="new-password" placeholder="Repita a senha" onChange={e => setConfirmPassword(e.target.value)} />
                <button type="submit" disabled={loading} className="c4-primary">
                    {loading ? <><Loader2 className="animate-spin" />Salvando…</> : 'Salvar nova senha'}
                </button>
            </form>
            <div className="c4-access-links"><button disabled={loading} onClick={() => navigate(login, { replace: true })}>Cancelar</button></div>
        </>}
    </AccessLayout>;
}
