begin;

-- Only the signing service may create a new acceptance. Keep historical reads
-- and the existing finance workflow independent of the signed original.
revoke execute on function public.submit_proposal_acceptance(text,text,text,text,text,bigint,jsonb)
  from public, anon, authenticated;
revoke insert on public.acceptances from public, anon, authenticated;
revoke select on public.acceptances from public, anon;

create table public.contract_signings (
  id uuid primary key default gen_random_uuid(),
  proposal_id bigint not null unique references public.proposals(id),
  approved_by uuid not null,
  approved_at timestamptz not null default now(),
  authority_reference text not null check (length(authority_reference) between 5 and 200),
  client jsonb not null,
  agency jsonb not null,
  snapshot jsonb not null,
  revision text not null,
  state text not null default 'approved' check(state in ('approved','pending','client_signed','signed')),
  requested_at timestamptz,
  source_hash text,
  source_pdf text,
  code_hash text,
  code_expires timestamptz,
  session_hash text,
  session_expires timestamptz,
  verified_at timestamptz,
  client_pdf text,
  report_pdf text,
  reviewed_by uuid,
  acceptance_id bigint unique references public.acceptances(id),
  signed_pdf text,
  signed_hash text,
  signed_at timestamptz,
  recorded_at timestamptz,
  evidence jsonb,
  check(state <> 'signed' or (acceptance_id is not null and signed_pdf is not null and signed_at is not null and evidence is not null))
);
alter table public.contract_signings enable row level security;
revoke all on public.contract_signings from public, anon, authenticated;
grant select, insert, update on public.contract_signings to service_role;

create function public.protect_signing_record() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.state = 'signed' or tg_op = 'DELETE' then
    raise exception 'Registro de assinatura protegido';
  end if;
  if old.state <> 'approved' and
     (new.client,new.agency,new.authority_reference,new.approved_by,new.approved_at,new.snapshot,new.revision,new.proposal_id)
     is distinct from
     (old.client,old.agency,old.authority_reference,old.approved_by,old.approved_at,old.snapshot,old.revision,old.proposal_id) then
    raise exception 'Documento em assinatura';
  end if;
  return new;
end $$;
create trigger protect_signing before update or delete on public.contract_signings
for each row execute function public.protect_signing_record();

-- A pending, externally signable document must never drift away from its offer.
create function public.protect_pending_offer() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.contract_signings where proposal_id=old.id and state in ('pending','client_signed'))
     and (to_jsonb(new) - 'updated_at') is distinct from (to_jsonb(old) - 'updated_at') then
    raise exception 'Proposta em assinatura';
  end if;
  return new;
end $$;
create trigger protect_pending_offer before update on public.proposals
for each row execute function public.protect_pending_offer();

-- Lock the proposal while comparing the approved copy and recording consent.
create function public.request_contract_signing(p_id uuid, p_session text, p_revision text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  r public.contract_signings%rowtype;
  offer public.proposals%rowtype;
begin
  select * into strict r from public.contract_signings where id=p_id for update;
  select * into strict offer from public.proposals where id=r.proposal_id for update;
  if r.state <> 'approved' or r.session_hash is distinct from p_session or p_session is null
    or r.session_expires <= now() or r.revision is distinct from p_revision
    or offer.status <> 'active' or (to_jsonb(offer) - 'created_at' - 'updated_at')
      is distinct from ((r.snapshot->'proposal') - 'created_at' - 'updated_at') then
    return false;
  end if;
  update public.contract_signings set state='pending', requested_at=now() where id=p_id;
  return true;
end $$;
revoke execute on function public.request_contract_signing(uuid,text,text) from public,anon,authenticated;
grant execute on function public.request_contract_signing(uuid,text,text) to service_role;

create function public.finish_contract_signing(p_id uuid, p_signed_pdf text, p_signed_hash text,
  p_evidence jsonb, p_signed_at timestamptz, p_report text, p_reviewer uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r public.contract_signings%rowtype;
  a jsonb;
begin
  select * into strict r from public.contract_signings where id=p_id for update;
  if r.state = 'signed' then return jsonb_build_object('id',r.acceptance_id,'created',false); end if;
  if r.state <> 'client_signed' or r.verified_at is null or r.client_pdf is null
     or p_report is null or p_reviewer is null
     or jsonb_array_length(p_evidence) is distinct from 2
     or p_signed_at is null or p_signed_at < r.requested_at - interval '1 minute'
     or p_signed_at > now() + interval '1 minute'
     or p_signed_hash is distinct from encode(sha256(decode(p_signed_pdf,'base64')),'hex')
     or r.source_hash is distinct from encode(sha256(decode(r.source_pdf,'base64')),'hex') then
    raise exception 'Evidência de assinatura inválida';
  end if;
  -- Allow only this transaction to move the offer to accepted.
  update public.contract_signings set state='approved' where id=p_id;
  a := public.submit_proposal_acceptance(
    r.client->>'name', r.client->>'email', r.client->>'cpf', r.client->>'cnpj',
    r.client->>'companyName', r.proposal_id, r.snapshot || jsonb_build_object(
      'signature', jsonb_build_object('revision', r.revision, 'hash', p_signed_hash, 'signed_at',p_signed_at)
    ));
  update public.acceptances set "timestamp"=p_signed_at where id=(a->>'id')::bigint;
  update public.contract_signings set state='signed', acceptance_id=(a->>'id')::bigint,
    signed_pdf=p_signed_pdf, signed_hash=p_signed_hash, signed_at=p_signed_at, recorded_at=now(),
    report_pdf=p_report, reviewed_by=p_reviewer, evidence=p_evidence where id=p_id;
  return jsonb_build_object('id',a->'id','created',true);
end $$;
revoke execute on function public.finish_contract_signing(uuid,text,text,jsonb,timestamptz,text,uuid) from public, anon, authenticated;
grant execute on function public.finish_contract_signing(uuid,text,text,jsonb,timestamptz,text,uuid) to service_role;
commit;
