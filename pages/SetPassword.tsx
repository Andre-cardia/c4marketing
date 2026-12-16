import {withClientReturn} from '../lib/navigation';

import React, { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { withFormReturn } from '../modules/externalForms/public';
import { Loader2 } from 'lucide-react';
import { AccessLayout, PasswordField } from '../components/AccessLayout';

const SetPassword: React.FC = () => {
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const loginPath = withClientReturn(withFormReturn('/', params.get('returnTo')),params.get('returnTo'));
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [checkingRecovery, setCheckingRecovery] = useState(true);
    const [loading, setLoading] = useState(false);
    const [showPassword, setShowPassword] = useState(false);
    const [email, setEmail] = useState<string | null>(null);
    const [message, setMessage] = useState<{ type: 'success' | 'error', text: string } | null>(null);

    useEffect(() => {
        let isMounted = true;
        const checkUser = async () => {
            const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
            const hasRecoveryInHash =
                window.location.hash.includes('type=recovery') ||
                hashParams.has('access_token') ||
                hashParams.has('refresh_token');
            const searchParams = new URLSearchParams(window.location.search);
            const hasRecoveryInQuery =
                searchParams.get('type') === 'recovery' ||
                searchParams.has('token_hash') ||
                searchParams.has('code');
            const isRecoveryFlow = hasRecoveryInHash || hasRecoveryInQuery;

            if (isRecoveryFlow) {
                const code = searchParams.get('code');
                const tokenHash = searchParams.get('token_hash');
                const recoveryType = searchParams.get('type');
                const accessToken = hashParams.get('access_token');
                const refreshToken = hashParams.get('refresh_token');

                // Legacy hash flow from recovery emails.
                if (accessToken && refreshToken) {
                    await supabase.auth.setSession({
                        access_token: accessToken,
                        refresh_token: refreshToken,
                    });
                }

                // PKCE flow recovery links can arrive with ?code=...
                if (code) {
                    await supabase.auth.exchangeCodeForSession(code);
                }

                // Some recovery links arrive with token_hash/type in query.
                if (tokenHash && recoveryType === 'recovery') {
                    await supabase.auth.verifyOtp({
                        type: 'recovery',
                        token_hash: tokenHash,
                    });
                }
            }

            const resolveUserFromSession = async () => {
                for (let attempt = 0; attempt < 5; attempt++) {
                    const { data: { user } } = await supabase.auth.getUser();
                    if (user) return user;
                    await new Promise((resolve) => setTimeout(resolve, 250));
                }
                return null;
            };

            const user = await resolveUserFromSession();
            if (user && user.email) {
                if (isMounted) setEmail(user.email);
            } else {
                // Recovery links can take a moment to hydrate the auth session in SPA.
                if (isRecoveryFlow) {
                    const { data: { session } } = await supabase.auth.getSession();
                    if (session?.user?.email) {
                        if (isMounted) {
                            setEmail(session.user.email);
                            setCheckingRecovery(false);
                        }
                        return;
                    }
                    if (isMounted) {
                        setMessage({
                            type: 'error',
                            text: 'Link de recuperação inválido ou expirado. Solicite um novo e-mail de recuperação.',
                        });
                    }
                    if (isMounted) setCheckingRecovery(false);
                    return;
                }

                // Non-recovery navigation should return to login.
                navigate(loginPath, { replace: true });
                if (isMounted) setCheckingRecovery(false);
                return;
            }
            if (isMounted) setCheckingRecovery(false);
        };
        checkUser();

        return () => {
            isMounted = false;
        };
    }, [navigate, loginPath]);

    const handleUpdatePassword = async (e: React.FormEvent) => {
        e.preventDefault();
        setMessage(null);

        if (password !== confirmPassword) {
            setMessage({ type: 'error', text: 'As senhas não conferem.' });
            return;
        }

        if (password.length < 6) {
            setMessage({ type: 'error', text: 'A senha deve ter pelo menos 6 caracteres.' });
            return;
        }

        setLoading(true);
        try {
            const { error } = await supabase.auth.updateUser({ password: password });
            if (error) throw error;

            setMessage({ type: 'success', text: 'Senha definida com sucesso! Redirecionando...' });

            setTimeout(() => {
                navigate(loginPath, { replace: true });
            }, 2000);
        } catch (error: any) {
            console.error('Error updating password:', error);
            setMessage({ type: 'error', text: `Erro: ${error.message}` });
        } finally {
            setLoading(false);
        }
    };

    return (
        <AccessLayout title="Recuperação de Senha">
            {checkingRecovery ? <p>Validando link de recuperação...</p> : <>
                <p>Defina uma nova senha para {email || 'sua conta'}.</p>
                {message && <p role={message.type === 'success' ? 'status' : 'alert'}>{message.text}</p>}
                <form onSubmit={handleUpdatePassword}>
                    <PasswordField label="Nova senha" value={password} minLength={6} visible={showPassword}
                        autoComplete="new-password" placeholder="Mínimo de 6 caracteres"
                        onChange={e => setPassword(e.target.value)} toggle={() => setShowPassword(!showPassword)} />
                    <PasswordField label="Confirmar senha" value={confirmPassword} minLength={6} visible={showPassword}
                        autoComplete="new-password" placeholder="Repita a senha" onChange={e => setConfirmPassword(e.target.value)} />
                    <button type="submit" disabled={loading} className="c4-primary">
                        {loading ? <Loader2 className="animate-spin" /> : 'Salvar nova senha'}
                    </button>
                </form>
                <div className="c4-access-links"><button onClick={() => navigate(loginPath, { replace: true })}>Voltar ao login</button></div>
            </>}
        </AccessLayout>
    );
};

export default SetPassword;
