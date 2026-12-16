import { useUserRole } from '../lib/UserRoleContext';
import { homeFor } from '../lib/navigation';
import { accessDestination, accessPath } from '../lib/accessReturn';
import { recoveryLink } from '../lib/recoveryLink';
import React, { useState, useEffect } from 'react';
import { supabase, isSupabaseConfigured, supabaseConfigError } from '../lib/supabase';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Loader2 } from 'lucide-react';
import { AccessLayout, PasswordField } from '../components/AccessLayout';

const Home: React.FC = () => {
  const [params] = useSearchParams();
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>(params.get('forgot') === '1' ? 'forgot' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const navigate = useNavigate();
  const destination = accessDestination(params.get('returnTo'));
  const { userRole, loading: checkingAccess, accessError } = useUserRole();
  const loginError = error || (mode === 'login' && !successMessage ? accessError : null);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setError(`ERRO DE CONFIGURAÇÃO: ${supabaseConfigError || 'As variáveis de ambiente do Supabase (URL/KEY) não foram carregadas.'} O sistema não pode se conectar ao banco de dados.`);
      return;
    }
    if (checkingAccess || mode !== 'login' || successMessage) return;

    if (recoveryLink(window.location).callback) return;

    if (accessError) {
      setError(accessError);
      void supabase.auth.signOut({ scope: 'local' }).catch(() => null);
      return;
    }
    if (userRole) {
      const target = accessDestination(destination, userRole);
      navigate(target ?? homeFor(userRole), {
        replace: true, state: destination && !target ? { accessDenied: true } : null,
      });
    }
  }, [checkingAccess, accessError, userRole, mode, successMessage, navigate, destination]);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccessMessage(null);

    try {
      if (mode === 'login') {
        await supabase.auth.signOut().catch(() => null);

        const { data, error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (error) throw error;

        // O evento SIGNED_IN aciona a validação do perfil antes de abrir a tela inicial.
        if (!data.session) {
          throw new Error('Não foi possível iniciar sua sessão. Faça login novamente.');
        }
      } else {
        // Register Mode (First Access)
        if (password !== confirmPassword) {
          throw new Error('As senhas não coincidem.');
        }

        if (password.length < 6) {
          throw new Error('A senha deve ter no mínimo 6 caracteres.');
        }

        // 1. Attempt Sign Up
        const { data, error: signUpError } = await supabase.auth.signUp({
          email,
          password,
        });

        if (signUpError) throw signUpError;

        if (data.user) {
          setSuccessMessage('Conta criada com sucesso! Faça login para continuar.');
          setMode('login');
          setPassword('');
          setConfirmPassword('');
        }
      }
    } catch (err: any) {
      // Translate common Supabase errors
      if (err.message.includes('Invalid login credentials')) {
        setError('Credenciais inválidas. Verifique seu e-mail e senha.');
      } else if (err.message.includes('User already registered')) {
        setError('Este usuário já possui cadastro. Faça login.');
        setMode('login');
      } else {
        setError(err.message || 'Ocorreu um erro. Tente novamente.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const redirectTo = window.location.origin + accessPath('/recover-password', destination);
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
      if (error) throw error;
      setSuccessMessage('E-mail de recuperação enviado! Verifique sua caixa de entrada.');
    } catch (err: any) {
      setError(err.message || 'Erro ao enviar e-mail. Tente novamente.');
    } finally {
      setLoading(false);
    }
  };

  const changeMode = (next: typeof mode) => {
    setMode(next);
    setError(null);
    setSuccessMessage(null);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
  };

  return (
    <AccessLayout title={mode === 'login' ? 'Entrar' : mode === 'register' ? 'Primeiro acesso' : 'Recuperar senha'}>
      {destination?.startsWith('/client') && mode === 'login' && <p>Entre com a conta vinculada ao contrato para consultar a entrega.</p>}
      {destination?.startsWith('/external/') && mode === 'login' && <p>Entre com a conta vinculada ao contrato para continuar no formulário.</p>}
      {mode === 'login' && destination && /^\/(p|contracts)\//.test(destination) &&
        <p>Entre com a conta autorizada para consultar o contrato.</p>}
      {loginError && <p role="alert">{loginError}</p>}
      {successMessage && <p role="status">{successMessage}</p>}
      {mode === 'forgot' && <p>Informe seu e-mail para receber o link de recuperação.</p>}
      <form onSubmit={mode === 'forgot' ? handleForgotPassword : handleAuth}>
        <label>
          E-mail
          <input type="email" autoComplete="username" value={email}
            onChange={e => setEmail(e.target.value)} placeholder="nome@empresa.com.br" required />
        </label>
        {mode !== 'forgot' && (
          <PasswordField label="Senha" value={password} visible={showPassword}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            placeholder={mode === 'login' ? 'Digite sua senha' : 'Mínimo de 6 caracteres'}
            onChange={e => setPassword(e.target.value)} toggle={() => setShowPassword(!showPassword)} />
        )}
        {mode === 'register' && (
          <PasswordField label="Confirmar senha" value={confirmPassword} visible={showPassword}
            autoComplete="new-password" placeholder="Repita a senha" onChange={e => setConfirmPassword(e.target.value)} />
        )}
        <button type="submit" disabled={loading || (mode === 'login' && checkingAccess)} className="c4-primary">
          {loading ? <><Loader2 className="animate-spin" size={18} />Processando...</> : <>
            {mode === 'login' ? 'Entrar' : mode === 'register' ? 'Criar senha' : 'Enviar link de recuperação'}
            <ArrowRight size={18} />
          </>}
        </button>
      </form>
      <div className="c4-access-links">
        {mode === 'login' ? <>
          <button onClick={() => changeMode('register')}>Primeiro acesso</button>
          <button onClick={() => changeMode('forgot')}>Esqueci minha senha</button>
        </> : <button onClick={() => changeMode('login')}>Voltar ao login</button>}
      </div>
    </AccessLayout>
  );
};

export default Home;
