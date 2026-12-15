begin;

-- Profiles predate Auth in some installations. Match the single registered
-- profile to the confirmed Auth account, never to client-supplied metadata.
create function public.commercial_profile_role(p_user_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case when count(*) = 1 then min(a.role::text) end
  from auth.users u join public.app_users a on lower(a.email) = lower(u.email)
  where u.id = p_user_id and u.email_confirmed_at is not null and u.deleted_at is null
$$;
revoke all on function public.commercial_profile_role(uuid) from public, anon, authenticated;
grant execute on function public.commercial_profile_role(uuid) to service_role;

create function public.commercial_actor() returns text
language sql stable security definer set search_path = '' as $$
  select public.commercial_profile_role(u.id)
  from auth.users u where u.id = auth.uid() and lower(u.email) = lower(auth.jwt()->>'email')
$$;
revoke all on function public.commercial_actor() from public, anon;
grant execute on function public.commercial_actor() to authenticated;

-- Protect the role used for authorization. Normal self-service edits of
-- avatar, phone, display name and calendar link are unaffected.
create function public.protect_commercial_identity() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user = 'anon' then raise insufficient_privilege; end if;
  if current_user = 'authenticated' and
     (tg_op = 'INSERT' or (old.id,old.email,old.role) is distinct from (new.id,new.email,new.role))
     and coalesce(public.commercial_actor(),'') not in ('admin','gestor') then
    raise insufficient_privilege;
  end if;
  return new;
end $$;
create trigger protect_commercial_identity before insert or update of id,email,role on public.app_users
  for each row execute function public.protect_commercial_identity();

-- Restrictive policies remain effective even in installations with legacy
-- permissive policies using TRUE. Service-role writes still use the Edge API.
revoke select on public.proposals, public.acceptances, public.traffic_projects from public, anon;
grant select on public.proposals, public.acceptances, public.traffic_projects to authenticated;
alter table public.proposals enable row level security;
alter table public.acceptances enable row level security;
alter table public.traffic_projects enable row level security;

create policy commercial_acceptance_scope on public.acceptances as restrictive
  for select to authenticated using (
    (select public.commercial_actor()) in ('gestor','admin','operacional','comercial')
    or ((select public.commercial_actor()) = 'cliente' and lower(email) = lower((select auth.jwt()->>'email')))
  );
create policy commercial_own_acceptance on public.acceptances for select to authenticated
  using (lower(email) = lower((select auth.jwt()->>'email')));
create policy commercial_proposal_scope on public.proposals as restrictive
  for select to authenticated using (
    (select public.commercial_actor()) in ('gestor','admin','operacional','comercial')
    or exists (select 1 from public.acceptances a where a.proposal_id = proposals.id)
  );
create policy commercial_traffic_scope on public.traffic_projects as restrictive
  for select to authenticated using (
    (select public.commercial_actor()) in ('gestor','admin','operacional','comercial')
    or exists (select 1 from public.acceptances a where a.id = traffic_projects.acceptance_id)
  );
create policy commercial_traffic_read on public.traffic_projects for select to authenticated
  using ((select public.commercial_actor()) in ('gestor','admin','operacional','comercial')
         or exists (select 1 from public.acceptances a where a.id = traffic_projects.acceptance_id));

-- Replace the historical RPC that referenced absent columns. Closed offers
-- expose only their state to anyone other than the owner and staff.
create or replace function public.get_proposal_by_slug(p_slug text) returns json
language plpgsql stable security definer set search_path = '' as $$
declare
  offer public.proposals%rowtype;
begin
  if nullif(trim(p_slug),'') is null then return null; end if;
  select * into offer from public.proposals where slug=trim(p_slug) and status in ('active','accepted');
  if not found then return null; end if;
  if offer.status='accepted' and not (
    coalesce(public.commercial_actor(),'') in ('gestor','admin','operacional','comercial')
    or (coalesce(public.commercial_actor(),'')='cliente' and exists (
      select 1 from public.acceptances a where a.proposal_id=offer.id and lower(a.email)=lower(auth.jwt()->>'email')))
  ) then return json_build_object('status','accepted'); end if;
  return json_build_object(
    'id',offer.id,'slug',offer.slug,'status',offer.status,'created_at',offer.created_at,
    'company_name',offer.company_name,'responsible_name',offer.responsible_name,
    'monthly_fee',offer.monthly_fee,'setup_fee',offer.setup_fee,'media_limit',offer.media_limit,
    'services',offer.services,'contract_duration',offer.contract_duration,
    'payment_dates',offer.payment_dates,'commercial_conditions',offer.commercial_conditions
  );
end $$;
revoke execute on function public.get_proposal_by_slug(text) from public;
grant execute on function public.get_proposal_by_slug(text) to anon,authenticated,service_role;

-- The internal proposal commands run in the server-side Brain functions.
-- Handle all installed overloads. The finance UI keeps its role-checked RPC.
do $$
declare fn regprocedure;
begin
  for fn in select p.oid::regprocedure from pg_proc p
    where p.pronamespace='public'::regnamespace and p.prosecdef and p.proname in
      ('query_all_proposals','query_recent_acceptances','execute_create_proposal',
       'execute_update_proposal','execute_update_proposal_status','execute_add_proposal_service')
  loop
    execute format('revoke execute on function %s from public,anon,authenticated',fn);
    execute format('grant execute on function %s to service_role',fn);
  end loop;
end $$;
notify pgrst, 'reload schema';
commit;
