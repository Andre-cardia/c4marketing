import React, { useEffect, useRef, useState } from 'react';
import {
    LayoutDashboard, Briefcase, FileText, FileCheck2, Users, Calendar, Brain, Moon, Sun,
    PanelLeftClose, PanelLeftOpen, Menu, X, BarChart3, Target, LogOut, Activity,
    MessageSquare, SquareKanban, type LucideIcon,
} from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { canAccess, type ProtectedPath } from '../lib/navigation';
import { useUserRole } from '../lib/UserRoleContext';
import { useTheme } from '../lib/ThemeContext';
import { supabase } from '../lib/supabase';

const navItems = [
    { group:'Rotina', label:'Hoje', icon:LayoutDashboard, path:'/dashboard' },
    { group:'Rotina', label:'Agenda', icon:Calendar, path:'/meetings' },
    { group:'Execução', label:'Projetos', icon:Briefcase, path:'/projects' },
    { group:'Atendimento', label:'CRM', icon:SquareKanban, path:'/crm' },
    { group:'Atendimento', label:'Chat CRM', icon:MessageSquare, path:'/crm-chat' },
    { group:'Comercial', label:'Propostas', icon:FileText, path:'/proposals' },
    { group:'Comercial', label:'Contratos', icon:FileCheck2, path:'/contracts' },
    { group:'Comercial', label:'Financeiro', icon:BarChart3, path:'/commercial-dashboard' },
    { group:'Assistentes', label:'Segundo Cérebro', icon:Brain, path:'/brain' },
    { group:'Assistentes', label:'Agente Tráfego', icon:Target, path:'/traffic-agent' },
    { group:'Administração', label:'Usuários', icon:Users, path:'/users' },
    { group:'Administração', label:'Telemetria IA', icon:Activity, path:'/brain-telemetry' },
] satisfies { group:string; label:string; icon:LucideIcon; path:ProtectedPath }[];
const groups = [...new Set(navItems.map(item => item.group))];

export default function Sidebar() {
    const [collapsed, setCollapsed] = useState(() => localStorage.getItem('c4-nav') === 'compact');
    const drawer = useRef<HTMLDialogElement>(null);
    const navigate = useNavigate();
    const { pathname } = useLocation();
    const { userRole, fullName, avatarUrl, email } = useUserRole();
    const { darkMode, setDarkMode } = useTheme();
    const profile = fullName?.trim() || email || 'Minha Conta';
    const initials = profile.split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase();
    const themeLabel = darkMode ? 'Modo claro' : 'Modo escuro';

    useEffect(() => {
        const desktop = window.matchMedia('(min-width: 1024px)');
        const close = () => drawer.current?.close();
        desktop.addEventListener('change', close);
        return () => desktop.removeEventListener('change', close);
    }, []);

    const go = (path: ProtectedPath) => {
        drawer.current?.close();
        navigate(path);
    };
    const logout = async () => {
        await supabase.auth.signOut();
        drawer.current?.close();
        navigate('/');
    };
    const brand = <div className="c4-brand">
        <img src="/admin/c4.png" width={76} alt="C4 Marketing" />
        <span>{userRole}</span>
    </div>;

    const menu = (mobile: boolean) => (
        <div className="c4-menu">
            <div className="c4-menu-head">
                {brand}
                {mobile && <button aria-label="Fechar menu" onClick={() => drawer.current?.close()}><X /></button>}
            </div>
            <nav aria-label="Menu principal">
                {groups.map(group => {
                    const allowed = navItems.filter(item => item.group === group && canAccess(userRole,item.path));
                    if (!allowed.length) return null;
                    return <div key={group} className="c4-nav-group" role="group" aria-label={group}>
                        <span className="c4-nav-label">{group}</span>
                        {allowed.map(({label,path,icon:Icon}) => (
                            <button key={path} aria-label={label} title={label}
                                aria-current={pathname === path || pathname.startsWith(path + '/') ? 'page' : undefined}
                                onClick={() => go(path)}>
                                <Icon /><span>{label}</span>
                            </button>
                        ))}
                    </div>;
                })}
            </nav>
            <div className="c4-menu-foot">
                {!mobile && (
                    <button title={collapsed ? 'Expandir menu' : 'Recolher menu'}
                        aria-expanded={!collapsed} onClick={() => {
                            localStorage.setItem('c4-nav', collapsed ? 'full' : 'compact');
                            setCollapsed(!collapsed);
                        }}>
                        {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
                        <span>{collapsed ? 'Expandir menu' : 'Recolher menu'}</span>
                    </button>
                )}
                <button onClick={() => setDarkMode(!darkMode)} title={themeLabel}>
                    {darkMode ? <Sun /> : <Moon />}<span>{themeLabel}</span>
                </button>
                <button title="Sair" onClick={logout}><LogOut /><span>Sair</span></button>
                <button className="c4-profile" title="Minha Conta"
                    aria-current={pathname === '/account' ? 'page' : undefined} onClick={() => go('/account')}>
                    {avatarUrl ? <img src={avatarUrl} alt="" /> : <b aria-hidden="true" data-initials={initials} />}
                    <span><span>{profile}</span><small>Minha conta</small></span>
                </button>
            </div>
        </div>
    );

    return <>
        <aside className={collapsed ? 'c4-rail is-compact' : 'c4-rail'}>{menu(false)}</aside>
        <div className="c4-mobile">
            {brand}
            <button aria-label="Abrir menu" aria-haspopup="dialog" onClick={() => drawer.current?.showModal()}><Menu /></button>
        </div>
        <dialog className="c4-drawer" aria-label="Navegação" ref={drawer}
            onClick={event => { if (event.target === event.currentTarget) drawer.current?.close(); }}>
            {menu(true)}
        </dialog>
    </>;
}
