import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';
import { isUserRole, type UserRole } from './navigation';

interface Profile {
    userRole: UserRole | null;
    fullName: string | null;
    taskAssignee: string | null;
    avatarUrl: string | null;
    email: string | null;
    calComLink: string | null;
}

const emptyProfile: Profile = {
    userRole: null, fullName: null, taskAssignee: null, avatarUrl: null, email: null, calComLink: null,
};

interface UserRoleContextType extends Profile {
    loading: boolean;
    accessError: string | null;
    refreshRole: () => Promise<void>;
}

const UserRoleContext = createContext<UserRoleContextType | undefined>(undefined);

export const UserRoleProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [profile, setProfile] = useState<Profile>(emptyProfile);
    const [loading, setLoading] = useState(true);
    const [accessError, setAccessError] = useState<string | null>(null);
    const generation = useRef(0);
    const identity = useRef<string | null>(null);
    const refreshing = useRef(false);

    const logAccess = async (userId: string, userEmail: string) => {
        const THROTTLE_MINUTES = 15;
        const lastLogKey = `lastAccessLog_${userId}`;
        const saved = localStorage.getItem(lastLogKey);
        // Versões anteriores do painel também gravavam esse instante em ISO.
        const lastLogTime = saved ? Number(saved) || Date.parse(saved) : 0;
        const now = new Date().getTime();

        if (lastLogTime && (now - lastLogTime) < THROTTLE_MINUTES * 60 * 1000) {
            return; // Skip if logged recently
        }

        try {
            const { error } = await supabase.from('access_logs').insert({
                user_id: userId,
                user_email: userEmail
            });
            if (!error) localStorage.setItem(lastLogKey, now.toString());
        } catch (error) {
            console.error('Error logging access:', error);
        }
    };

    // A sessão e o perfil verificados são os mesmos para rotas, menu e ações.
    const fetchUserRole = async () => {
        const request = ++generation.current;
        const current = () => request === generation.current;
        try {
            const { data: { session } } = await supabase.auth.getSession();
            if (!current()) return;
            if (!session) {
                identity.current = null;
                setProfile(emptyProfile);
                setAccessError(null);
                return;
            }

            let result = await supabase.auth.getUser();
            if (!current()) return;
            if (result.error || !result.data.user) {
                refreshing.current = true;
                try {
                    const { data, error } = await supabase.auth.refreshSession();
                    if (!current()) return;
                    if (error || !data.session) throw new Error('Sessão expirada');
                    result = await supabase.auth.getUser();
                } finally {
                    refreshing.current = false;
                }
            }
            if (!current()) return;
            const user = result.data.user;
            if (result.error || !user?.email || user.id !== session.user.id) {
                throw new Error('Sessão inválida');
            }

            const { data, error } = await supabase.from('app_users')
                .select('role, name, full_name, avatar_url, cal_com_link')
                .eq('email', user.email)
                .single();
            if (!current()) return;
            if (error && error.code !== 'PGRST116') throw error;
            if (error || !isUserRole(data?.role)) {
                setProfile(emptyProfile);
                setAccessError('Sua conta não tem um perfil de acesso válido. Fale com a administração da C4.');
                return;
            }
            identity.current = user.id;
            setProfile({
                userRole: data.role, fullName: data.full_name, avatarUrl: data.avatar_url,
                taskAssignee: data.name || data.full_name,
                email: user.email, calComLink: data.cal_com_link,
            });
            setAccessError(null);
            void logAccess(user.id, user.email);
        } catch {
            if (current()) {
                setProfile(emptyProfile);
                setAccessError('Não foi possível validar o acesso. Faça login novamente.');
            }
        } finally {
            if (current()) setLoading(false);
        }
    };

    useEffect(() => {
        let timer: ReturnType<typeof setTimeout>;
        void fetchUserRole();
        const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
            if (event === 'SIGNED_OUT') {
                clearTimeout(timer);
                generation.current++;
                identity.current = null;
                setProfile(emptyProfile);
                setAccessError(null);
                setLoading(false);
            } else if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
                if (event === 'TOKEN_REFRESHED' && refreshing.current) return;
                generation.current++;
                if (session?.user.id !== identity.current) {
                    setProfile(emptyProfile);
                    setAccessError(null);
                    setLoading(true);
                }
                // Aguarde a liberação do bloqueio de autenticação antes de consultar a sessão.
                clearTimeout(timer);
                timer = setTimeout(fetchUserRole, 0);
            }
        });

        return () => {
            clearTimeout(timer);
            generation.current++;
            subscription.unsubscribe();
        };
    }, []);

    return (
        <UserRoleContext.Provider value={{ ...profile, loading, accessError, refreshRole: fetchUserRole }}>
            {children}
        </UserRoleContext.Provider>
    );
};

export const useUserRole = () => {
    const context = useContext(UserRoleContext);
    if (context === undefined) {
        throw new Error('useUserRole must be used within a UserRoleProvider');
    }
    return context;
};
