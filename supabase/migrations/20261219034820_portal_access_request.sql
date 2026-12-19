begin;
-- Um pedido identifica quem pediu ajuda. Nunca concede acesso ao contrato.
create table public.portal_access_requests (
    id uuid primary key default gen_random_uuid(),
    actor uuid not null,
    requested_at timestamptz not null default now(),
    state text not null default 'pending' check (state in ('pending','reviewing','contact','closed')),
    handled_by uuid,
    updated_at timestamptz not null default now()
);
create unique index portal_access_open on public.portal_access_requests(actor) where state <> 'closed';
alter table public.portal_access_requests enable row level security;
revoke all on public.portal_access_requests from public,anon,authenticated,service_role;

create function public.portal_access_queue(p_action text default 'list',p_request uuid default null,p_previous text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
    profile jsonb := public.current_app_profile();
    actor_id uuid := auth.uid();
    manager boolean;
    result jsonb;
begin
    if actor_id is null or profile->>'auth_id' is distinct from actor_id::text
      or coalesce(profile->>'role','') not in ('cliente','admin','gestor') then
        raise insufficient_privilege;
    end if;
    manager := profile->>'role' in ('admin','gestor');
    if p_action='request' and not manager then
        insert into public.portal_access_requests(actor) values(actor_id)
        on conflict (actor) where state <> 'closed' do nothing;
    elsif manager and p_action in ('reviewing','contact','closed') then
        update public.portal_access_requests
        set state=p_action,updated_at=clock_timestamp(),handled_by=actor_id
        where id=p_request and state=p_previous and state<>'closed'
            and (state='pending' and p_action='reviewing' or
                 state='reviewing' and p_action in ('contact','closed') or
                 state='contact' and p_action='closed');
        if not found then raise exception 'Atualize os pedidos' using errcode='40001'; end if;
    elsif p_action is distinct from 'list' then
        raise insufficient_privilege;
    end if;
    select coalesce(jsonb_agg(to_jsonb(item) order by item.requested_at),'[]'::jsonb) into result
    from (
        select r.id,r.requested_at,r.updated_at,r.state,case when manager then a.email end as email
        from public.portal_access_requests r left join public.app_users a on a.auth_user_id=r.actor
        where (manager and r.state<>'closed') or (not manager and r.actor=actor_id)
        order by (r.state='closed'),r.requested_at desc
        limit case when manager then null else 1 end
    ) item;
    return result;
end $$;
revoke all on function public.portal_access_queue(text,uuid,text) from public,anon,service_role;
grant execute on function public.portal_access_queue(text,uuid,text) to authenticated;
commit;
