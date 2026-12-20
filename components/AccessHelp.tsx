import React from 'react';
import { Mail, FileText } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { COMMERCIAL_EMAIL } from '../lib/commercialConditions';
import { accessPath } from '../lib/accessReturn';
import { useUserRole } from '../lib/UserRoleContext';
import { canAccess, homeFor } from '../lib/navigation';

export const accessPanel = "w-full min-w-0 max-w-lg rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-6 sm:p-9 space-y-5 shadow-sm";
export const accessPrimary = "inline-flex items-center justify-center gap-2 rounded-lg min-h-11 px-4 py-3 text-sm font-bold bg-[#c6202d] hover:bg-[#a81924] text-white";
export const accessSecondary = "inline-flex items-center justify-center gap-2 rounded-lg min-h-11 px-4 py-3 text-sm font-semibold border border-neutral-300 dark:border-neutral-600 hover:underline";

export function AccessHelp({ portal = false, protocol }: { portal?: boolean; protocol?: string }) {
    const subject = portal ? 'Revisão de acesso ao portal' : 'Ajuda para consultar um contrato';
    const body = 'Olá, equipe C4. Poderiam conferir meu acesso?\nEmpresa: \nE-mail usado para entrar: ' +
        (portal ? '\nContrato ou entrega que falta: ' + (protocol ? '\nProtocolo: ' + protocol : '') : '');
    return <div className="space-y-2">
        <a className={accessSecondary}
            href={`mailto:${COMMERCIAL_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`}>
            <Mail size={17} aria-hidden="true" />
            {portal ? 'Falar com a equipe por e-mail' : 'Pedir ajuda à C4'}
        </a>
        <p className="text-xs leading-5 text-neutral-600 dark:text-neutral-300">
            O botão abre seu e-mail. Você também pode escrever para <strong className="inline-block max-w-full break-all">{COMMERCIAL_EMAIL}</strong>.
            {' '}Não envie senhas ou documentos.
        </p>
    </div>;
}

type Issue = 'accepted' | 'restricted' | 'missing' | 'offline';

export function DocumentAccess({ issue, retry }: { issue: Issue; retry: () => void }) {
    const { pathname } = useLocation();
    const { userRole, loading } = useUserRole();
    const navigate = useNavigate();
    const [switching, setSwitching] = React.useState(false);
    const [switchFailed, setSwitchFailed] = React.useState(false);
    const switchAccount = async () => {
        setSwitching(true);
        setSwitchFailed(false);
        try {
            const { error } = await supabase.auth.signOut({ scope: 'local' });
            if (error) throw error;
            navigate(accessPath('/', pathname), { replace: true });
        } catch {
            setSwitchFailed(true);
            setSwitching(false);
        }
    };
    const limited = issue === 'accepted' || issue === 'restricted';
    const title = issue === 'accepted' ? 'Proposta já aceita'
        : issue === 'missing' ? 'Documento não encontrado'
        : issue === 'restricted' ? 'Acesso ao contrato' : 'Documento indisponível';
    const back = userRole && canAccess(userRole, '/contracts') ? '/contracts' : userRole ? homeFor(userRole) : '/';
    return <main className="min-h-screen grid place-items-center px-4 py-10 bg-slate-50 text-neutral-900 dark:bg-neutral-950 dark:text-white">
        <section className={accessPanel}>
            <FileText className="text-brand-coral" aria-hidden="true" />
            <h1 className="text-3xl font-bold">{title}</h1>
            <p role="status">{!limited ? issue === 'missing' ? 'Confira se o endereço está completo ou peça um novo link.'
                : 'Não foi possível abrir o documento agora. Confira sua conexão e tente novamente.'
                : loading ? 'Verificando sua conta…' : userRole
                    ? 'Este documento não está disponível para a conta atual. Confira se entrou com o e-mail autorizado.'
                    : 'Entre com a conta autorizada para consultar o contrato.'}</p>
            {limited && !loading && !userRole && <Link className={accessPrimary} to={accessPath('/', pathname)}>Entrar para consultar</Link>}
            {limited && userRole && !loading && <div className="flex flex-wrap items-center gap-3">
                <button className={accessPrimary} disabled={switching} onClick={switchAccount}>
                    {switching ? 'Saindo…' : 'Trocar de conta'}
                </button>
                <button className={accessSecondary} disabled={switching} onClick={retry}>Tentar novamente</button>
                {switchFailed && <p role="alert">Não foi possível sair da conta atual. Tente novamente.</p>}
            </div>}
            {issue === 'offline' && <button className={accessPrimary} onClick={retry}>Tentar novamente</button>}
            <AccessHelp />
            <Link className="inline-flex min-h-11 items-center font-semibold underline" to={back}>
                {back === '/contracts' ? 'Voltar aos contratos' : back === '/client' ? 'Abrir meu portal' : 'Voltar ao início'}
            </Link>
        </section>
    </main>;
}
