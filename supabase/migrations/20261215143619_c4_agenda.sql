begin;
create extension if not exists btree_gist;
create table public.agenda_hosts (
    owner_id uuid primary key references auth.users(id) on delete cascade,
    slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{2,47}$'),
    label text not null check (length(label) between 2 and 80),
    enabled boolean not null default false,
    duration int not null check (duration in (15, 30, 45, 60, 90, 120)),
    gap int not null check (gap in (0, 5, 10, 15, 20, 30, 60)),
    weekly jsonb not null check (jsonb_typeof(weekly) = 'array' and jsonb_array_length(weekly)=7),
    google_token text,
    google_email text,
    updated_at timestamptz not null default now()
);

create table public.agenda_bookings (
    id uuid primary key default gen_random_uuid(),
    owner_id uuid not null references public.agenda_hosts on delete restrict,
    guest_name text not null check (length(guest_name) between 2 and 100),
    guest_email text not null check (length(guest_email) between 3 and 254),
    subject text not null check (length(subject) between 2 and 120),
    start_at timestamptz not null,
    end_at timestamptz not null,
    reserved_until timestamptz not null,
    check (start_at < end_at and end_at <= reserved_until),
    cancelled boolean not null default false,
    project_id bigint references public.acceptances(id) on delete set null,
    lead_id uuid references public.crm_leads(id) on delete set null,
    manage_token uuid not null unique default gen_random_uuid(),
    version integer not null default 1,
    google_event text,
    meet_url text,
    sync_pending boolean not null default false,
    notice_pending boolean not null default true,
    organizer_notified boolean not null default false,
    reminded boolean not null default false,
    retry_at timestamptz not null default now(),
    created_at timestamptz not null default now(),
    constraint agenda_no_overlap exclude using gist
        (owner_id with =, tstzrange(start_at, reserved_until, '[)') with &&) where (not cancelled)
);
create index agenda_start on public.agenda_bookings(owner_id,start_at);
create index agenda_queue on public.agenda_bookings(retry_at) where sync_pending or notice_pending or not reminded;
create index agenda_project on public.agenda_bookings(project_id) where project_id is not null;
create index agenda_lead on public.agenda_bookings(lead_id) where lead_id is not null;

-- Tokens de OAuth e confirmações por e-mail têm uso único e prazo curto.
create table public.agenda_proofs (
    digest text primary key,
    owner_id uuid not null references public.agenda_hosts on delete cascade,
    expires_at timestamptz not null
);
create table public.agenda_limits (
    bucket text primary key, hits int not null, expires_at timestamptz not null
);
create table public.agenda_worker (
    singleton boolean primary key default true check (singleton),
    secret uuid not null default gen_random_uuid(), endpoint text
);
insert into public.agenda_worker default values;

do $$
declare t text;
begin
    foreach t in array array['agenda_hosts','agenda_bookings','agenda_proofs','agenda_limits','agenda_worker'] loop
        execute format('alter table public.%I enable row level security', t);
        execute format('revoke all on public.%I from public, anon, authenticated', t);
        execute format('grant select, insert, update, delete on public.%I to service_role', t);
    end loop;
end $$;

create function public.agenda_hit(p_bucket text, p_max int) returns boolean
language sql set search_path = '' as $$
    insert into public.agenda_limits as l values (p_bucket,1,now()+interval '15 minutes')
    on conflict (bucket) do update set hits=case when l.expires_at <= now() then 1 else l.hits+1 end,
      expires_at=case when l.expires_at <= now() then now()+interval '15 minutes' else l.expires_at end
    returning hits <= p_max
$$;

create function public.agenda_dispatch() returns void language plpgsql security definer set search_path='' as $$
declare job public.agenda_worker;
begin
    delete from public.agenda_limits where expires_at < now();
    delete from public.agenda_proofs where expires_at < now();
    select * into job from public.agenda_worker where singleton;
    if job.endpoint is null or not exists (
        select 1 from public.agenda_bookings where end_at > now() and retry_at <= now() and (
            notice_pending or sync_pending or
            (not reminded and not cancelled and start_at > now() and start_at <= now()+interval '1 hour'))
    ) then return; end if;
    perform net.http_post(url := job.endpoint, headers := jsonb_build_object(
        'Content-Type','application/json','x-agenda-worker',job.secret::text),
        body := '{"action":"tick"}'::jsonb, timeout_milliseconds := 50000);
end $$;
revoke all on function public.agenda_hit(text,int), public.agenda_dispatch() from public,anon,authenticated;
grant execute on function public.agenda_hit(text,int) to service_role;
-- A primeira configuração interna grava o endereço da função do próprio ambiente.
do $$
begin
    if to_regnamespace('cron') is not null and to_regnamespace('net') is not null then
        perform cron.schedule('c4-agenda-notices','* * * * *','select public.agenda_dispatch()');
    end if;
end $$;
commit;
