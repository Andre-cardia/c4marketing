begin;
-- Conferência restrita. Não retorna mensagens, endereços ou identidades candidatas.
create function public.feedback_history_review() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
    if coalesce(public.current_app_profile()->>'role','') not in ('gestor','admin') then
        raise insufficient_privilege;
    end if;
    return (
        select coalesce(jsonb_agg(jsonb_build_object(
            'reference', f.id::text, 'created_at', f.created_at,
            'matches', (select count(*) from public.app_users u
                where lower(trim(u.email)) = nullif(lower(trim(f.user_email)), ''))
        ) order by f.created_at desc, f.id), '[]'::jsonb)
        from public.ai_feedback f where f.recipient_profile_id is null
    );
end;
$$;
revoke all on function public.feedback_history_review() from public, anon, authenticated;
grant execute on function public.feedback_history_review() to authenticated;
commit;
