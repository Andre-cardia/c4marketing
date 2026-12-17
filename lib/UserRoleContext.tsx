import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { clearCommercialSession } from './commercialSession';
import { clearDeliverySession } from './deliverySession';
import { supabase } from './supabase';
import { confirmedProfile } from '../modules/identidade/public';
import { type UserRole } from './navigation';

interface Profile {
    userRole: UserRole | null;
    fullName: string | null;
    profileId: string | null;
    avatarUrl: string | null;
    email: string | null;
}

const emptyProfile: Profile = {
    userRole: null, fullName: null, profileId: null, avatarUrl: null, email: null,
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
    const loggingAccess = useRef(new Set<string>());

    const logAccess = async (userId: string) => {
        // O login e a atualização de perfil podem coincidir enquanto o primeiro POST aguarda resposta.
        if (loggingAccess.current.has(userId)) return;
        const THROTTLE_MINUTES = 15;
        const lastLogKey = `lastAccessLog_${userId}`;
        const saved = localStorage.getItem(lastLogKey);
        // Versões anteriores do painel também gravavam esse instante em ISO.
        const lastLogTime = saved ? Number(saved) || Date.parse(saved) : 0;
        const now = new Date().getTime();

        if (lastLogTime && (now - lastLogTime) < THROTTLE_MINUTES * 60 * 1000) {
            return; // Skip if logged recently
        }

        loggingAccess.current.add(userId);
        try {
            // Uma recarga pode interromper a resposta depois do commit. Repetir a mesma
            // chave faz o banco ignorar a duplicata sem dar permissão de editar o log.
            const pendingKey = lastLogKey + '_pending';
            const [start, previousId] = (sessionStorage.getItem(pendingKey) || '').split(':');
            const elapsed = now - Number(start);
            const retry = elapsed >= 0 && elapsed < THROTTLE_MINUTES * 60_000
                && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(previousId);
            const id = retry ? previousId : crypto.randomUUID();
            const timestamp = retry ? start : String(now);
            const pending = timestamp + ':' + id;
            sessionStorage.setItem(pendingKey, pending);
            const result = await supabase.rpc('record_profile_access', { p_request_id: id });
            if (!result.error && result.data === id && sessionStorage.getItem(pendingKey) === pending) {
                localStorage.setItem(lastLogKey, timestamp);
                sessionStorage.removeItem(pendingKey);
            }
        } catch (error) {
            console.error('Error logging access:', error);
        } finally {
            loggingAccess.current.delete(userId);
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

            const data = await confirmedProfile(user.id, user.email);
            if (!current()) return;
            if (!data) {
                setProfile(emptyProfile);
                setAccessError('Sua conta não tem um perfil de acesso válido. Fale com a administração da C4.');
                return;
            }
            identity.current = user.id;
            setProfile({
                userRole: data.role, fullName: data.full_name || data.name, avatarUrl: data.avatar_url || null,
                profileId: data.id,
                email: user.email,
            });
            setAccessError(null);
            void logAccess(user.id);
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
                clearCommercialSession();
                clearDeliverySession();
                clearTimeout(timer);
                generation.current++;
                identity.current = null;
                setProfile(emptyProfile);
                setAccessError(null);
                setLoading(false);
            } else if (event === 'SIGNED_IN' || event === 'PASSWORD_RECOVERY' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
                if (event === 'TOKEN_REFRESHED' && refreshing.current) return;
                generation.current++;
                if (session?.user.id !== identity.current) {
                    if (identity.current) {
                        clearCommercialSession();
                        clearDeliverySession();
                    }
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
