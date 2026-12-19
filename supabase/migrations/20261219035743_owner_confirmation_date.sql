begin;
-- Apenas confirmações explícitas. Não inferir datas pelo cadastro ou pela última edição.
create table public.contract_owner_confirmations (
    acceptance_id bigint primary key references public.acceptances(id) on delete cascade,
    confirmed_at timestamptz not null
);
alter table public.contract_owner_confirmations enable row level security;
revoke all on public.contract_owner_confirmations from public,anon,authenticated,service_role;

create or replace function public.assign_contract_owner(p_id bigint,p_expected uuid,p_owner uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
    owner_name text;
    prior uuid;
    confirmed timestamptz;
begin
    if coalesce(public.commercial_actor(),'') not in ('admin','gestor') then raise insufficient_privilege; end if;
    select responsible_user_id into prior from public.acceptances where id=p_id and status='Ativo' for update;
    if not found or prior is distinct from p_expected or exists(
        select from public.project_operation_state where acceptance_id=p_id and archived
    ) then raise serialization_failure; end if;
    perform from public.app_users where id=p_owner for share;
    select name into owner_name from public.eligible_project_owners() where id=p_owner;
    if not found then raise check_violation; end if;
    if prior is distinct from p_owner then
        update public.acceptances set responsible_user_id=p_owner where id=p_id;
    end if;
    -- Recria também a ficha ausente com a identidade do item assinado.
    perform public.provision_contract_project(p_id);
    insert into public.contract_owner_confirmations(acceptance_id, confirmed_at)
        values (p_id,clock_timestamp())
        on conflict (acceptance_id) do update set confirmed_at=excluded.confirmed_at
        returning confirmed_at into confirmed;
    return jsonb_build_object('id',p_id,'confirmed_at',confirmed,'owner_id',p_owner,'name',owner_name);
end $$;

-- Gestão recebe apenas os números de contrato das fichas divergentes.
-- A consulta não executa provisionamento nem correção retroativa em lote.
create or replace function public.project_choices() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare actor text := public.commercial_actor();
begin
    if coalesce(actor,'') not in ('gestor','admin','operacional') then
        raise insufficient_privilege;
    end if;
    return jsonb_build_object(
        'organizations',case when actor in ('gestor','admin') then
            coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'name',o.name) order by o.name,o.id)
                from public.client_organizations o),'[]'::jsonb) else '[]'::jsonb end,
        'owners',coalesce((select jsonb_agg(to_jsonb(p) order by name,email)
            from public.eligible_project_owners() p),'[]'::jsonb),
        'owner_confirmations',case when actor in ('gestor','admin') then
            coalesce((select jsonb_object_agg(acceptance_id,confirmed_at)
                from public.contract_owner_confirmations),'{}'::jsonb) else '{}'::jsonb end,
        'owner_conflicts',case when actor in ('gestor','admin') then coalesce((
            select jsonb_agg(distinct a.id order by a.id)
            from public.acceptances a join public.project_deliveries d on d.acceptance_id=a.id
            left join (
                select id,acceptance_id,responsible_user_id from public.traffic_projects
                union all
                select id,acceptance_id,responsible_user_id from public.website_projects
                union all
                select id,acceptance_id,responsible_user_id from public.landing_page_projects
            ) f on f.acceptance_id=d.acceptance_id and f.id=d.id
            where a.status='Ativo' and d.service_id in ('traffic_management','website','landing_page')
              and (f.id is null or a.responsible_user_id is distinct from f.responsible_user_id)
        ),'[]'::jsonb) else '[]'::jsonb end);
end $$;

commit;
