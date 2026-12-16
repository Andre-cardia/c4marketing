import { isUserRole, type UserRole } from '../../lib/navigation';
import { supabase } from '../../lib/supabase';

export type Profile = {
    id: string;
    name: string;
    full_name?: string;
    email: string;
    phone: string;
    role: UserRole;
    avatar_url?: string;
};

export function canManageRole(actor: UserRole | null, target: UserRole) {
    return actor === 'gestor' && isUserRole(target) && target !== 'admin';
}

export async function confirmedProfile(authId: string, email: string) {
    const { data, error } = await supabase.rpc('current_app_profile');
    if (error) throw error;
    if (!data?.id || data.auth_id !== authId || data.email?.toLowerCase() !== email.toLowerCase()
        || !isUserRole(data.role)) return null;
    return data as Profile;
}

export async function updateOwnProfile(id: string | null, payload: { avatar_url: string } | { name: string; full_name: string }) {
    if (!id) throw new Error('Perfil não identificado.');
    const { data, error } = await supabase.from('app_users').update(payload).eq('id', id)
        .select('id, name, full_name, avatar_url').single();
    if (error || data?.id !== id || Object.entries(payload).some(([key,value]) => data[key] !== value)) {
        throw new Error('Não foi possível confirmar a alteração do perfil.');
    }
}

export async function listProfiles() {
    const { data, error } = await supabase.from('app_users')
        .select('id, name, full_name, email, role, phone').order('created_at', { ascending: false });
    if (error || !data) throw new Error('Usuários indisponíveis.');
    return data as Profile[];
}

export async function addProfile(authId: string, payload: Pick<Profile, 'name' | 'email' | 'phone' | 'role'>) {
    const { data, error } = await supabase.from('app_users').insert({ ...payload, auth_user_id: authId })
        .select('id,auth_user_id,email,role').single();
    if (error || !data?.id || data.auth_user_id !== authId || data.email !== payload.email || data.role !== payload.role) {
        throw new Error('O cadastro de acesso foi iniciado, mas não foi possível confirmar o perfil. Confira a lista antes de tentar novamente.');
    }
}

export async function editMembership(actor: UserRole | null, user: Profile, role?: UserRole) {
    if (!canManageRole(actor, user.role) || (role && !canManageRole(actor, role))) {
        throw new Error('Papel reservado.');
    }
    const profiles = supabase.from('app_users');
    const command = role ? profiles.update({ role }) : profiles.delete();
    const { data, error } = await command.eq('id', user.id).eq('role', user.role).select('id, role').single();
    if (!role && error?.code === '23503') {
        throw new Error('Transfira os projetos e entregas desta pessoa, inclusive os arquivados, antes de remover o perfil.');
    }
    if (error || data?.id !== user.id || data.role !== (role ?? user.role)) {
        throw new Error('Não foi possível confirmar a alteração. Atualize a lista.');
    }
}

export function dashboardDirectory(role: UserRole | null) {
    const fields = role === 'gestor'
        ? 'id, auth_id:auth_user_id, name, full_name, email, avatar_url'
        : 'email, avatar_url';
    return supabase.from('app_users').select(fields);
}

export function crmDirectory() {
    return supabase.from('app_users').select('id, full_name, name, email, role')
        .in('role', ['admin', 'gestor', 'comercial', 'leitor']).order('email');
}
export { monthlyAccess, recentAccess, type AccessLog } from './acessos';
