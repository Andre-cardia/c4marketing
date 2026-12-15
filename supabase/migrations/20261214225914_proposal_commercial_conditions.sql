-- Do not backfill historical offers or change their signed snapshots.
alter table public.proposals add column commercial_conditions jsonb
  check (commercial_conditions is null or jsonb_typeof(commercial_conditions) = 'object');

-- The proposal snapshot lock already compares every proposal column. Enforce
-- the offer deadline inside the same transition, independently of the browser.
create function public.check_offer_deadline() returns trigger
language plpgsql set search_path = '' as $$
declare
  terms jsonb := new.snapshot #> '{proposal,commercial_conditions}';
begin
  if new.snapshot->>'terms_revision' = '2026-12-14.2' then
    if (terms->>'validUntil') is null or (terms->>'validUntil')::date < (now() at time zone 'America/Sao_Paulo')::date then
      raise exception 'Proposta vencida';
    end if;
    if (new.snapshot #>> '{proposal,payment_dates,0}')::date < (now() at time zone 'America/Sao_Paulo')::date then
      raise exception 'Vencimento anterior à confirmação';
    end if;
    if jsonb_typeof(terms->'media') = 'object' and new.snapshot->>'media_confirmed' is distinct from 'true' then
      raise exception 'Autorização de mídia ausente';
    end if;
  end if;
  return new;
end $$;
create trigger check_offer_deadline before update of state on public.contract_signings
for each row when (old.state = 'approved' and new.state = 'pending')
execute function public.check_offer_deadline();
notify pgrst, 'reload schema';

-- Persist the explicit confirmation for this exact revision under the same lock as consent.
create function public.confirm_commercial_conditions(
    p_id uuid, p_session text, p_revision text, p_media_confirmed boolean
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  r public.contract_signings%rowtype;
  has_limits boolean;
begin
  select * into strict r from public.contract_signings where id = p_id for update;
  if r.state <> 'approved' or p_session is null or r.session_hash is distinct from p_session
     or r.revision is distinct from p_revision or r.session_expires is null or r.session_expires <= now()
     or r.source_hash is distinct from p_revision or r.source_pdf is null
     or r.snapshot->>'terms_revision' is distinct from '2026-12-14.2' then
    return false;
  end if;
  has_limits := coalesce(jsonb_typeof(r.snapshot #> '{proposal,commercial_conditions,media}') = 'object', false);
  if has_limits and p_media_confirmed is not true then return false; end if;
  update public.contract_signings set snapshot = snapshot || jsonb_build_object('media_confirmed', has_limits)
    where id = p_id;
  if not public.request_contract_signing(p_id, p_session, p_revision) then
    raise exception 'Proposta alterada durante a confirmação';
  end if;
  return true;
end $$;
revoke execute on function public.confirm_commercial_conditions(uuid,text,text,boolean) from public, anon, authenticated;
grant execute on function public.confirm_commercial_conditions(uuid,text,text,boolean) to service_role;
