begin;

-- A escrita da pessoa só marca os domínios alterados. Não guarda a identidade,
-- as claims ou o conteúdo do evento. O primeiro pedido define a idade da fila.
create table brain.profile_summary_queue (
    domain text primary key check (domain in ('overview','usuarios')),
    generation bigint not null default 1,
    confirmed_generation bigint not null default 0 check (confirmed_generation between 0 and generation),
    pending_since timestamptz default clock_timestamp(),
    attempts integer not null default 0,
    next_attempt_at timestamptz not null default clock_timestamp(),
    last_error text,
    last_success_at timestamptz,
    last_document_id uuid,
    check ((pending_since is null) = (generation = confirmed_generation))
);
alter table brain.profile_summary_queue enable row level security;
revoke all on brain.profile_summary_queue from public,anon,authenticated,service_role;

create function brain.queue_profile_summary() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
    insert into brain.profile_summary_queue as q (domain) values ('overview'),('usuarios')
    on conflict (domain) do update set
        generation = q.generation + 1,
        pending_since = coalesce(q.pending_since, excluded.pending_since);
    return null;
end $$;
revoke all on function brain.queue_profile_summary() from public,anon,authenticated,service_role;

-- Só enfileirar se a escrita atingiu ao menos uma linha autorizada.
create or replace trigger trg_live_state_access_logs after insert or update or delete on public.access_logs
    for each row execute function brain.queue_profile_summary();
create or replace trigger trg_live_state_app_users after insert or update or delete on public.app_users
    for each row execute function brain.queue_profile_summary();

-- Em caso de perda do recibo do POST, só a própria conta pode retomar um acesso.
-- ON CONFLICT executado diretamente pelo navegador exigiria leitura do histórico.
create function public.record_profile_access(p_request_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
    actor uuid := auth.uid();
    profile jsonb := public.current_app_profile();
begin
    if p_request_id is null or actor is null or profile->>'auth_id' is distinct from actor::text
        or nullif(profile->>'email','') is null then
        raise insufficient_privilege;
    end if;
    insert into public.access_logs (id,user_id,user_email) values (p_request_id,actor,profile->>'email')
        on conflict (id) do nothing;
    if not exists(select from public.access_logs where id=p_request_id and user_id=actor) then
        raise insufficient_privilege;
    end if;
    return p_request_id;
end $$;
revoke all on function public.record_profile_access(uuid) from public,anon,service_role;
grant execute on function public.record_profile_access(uuid) to authenticated;

-- Executar em sessão própria do proprietário, fora do JWT do usuário.
-- O lock entre consumidores não bloqueia os produtores. Só tocar nas linhas da
-- fila após as duas recomposições, na mesma ordem em que o gatilho as escreve.
create function brain.process_profile_summaries() returns integer
language plpgsql security invoker set search_path = '' set lock_timeout = '2s' as $$
declare
    job brain.profile_summary_queue;
    results brain.profile_summary_queue[] := '{}';
    previous_id uuid;
    new_id uuid;
    processed integer := 0;
begin
    if not pg_try_advisory_xact_lock(4246, 16224308) then return 0; end if;
    for job in select * from brain.profile_summary_queue
        where pending_since is not null and next_attempt_at <= clock_timestamp() order by domain
    loop
        begin
            select last_document_id into previous_id from brain.live_state_documents where domain = job.domain;
            new_id := public.refresh_live_state_document(job.domain, 'profile_summary_queue', 'UPDATE', true);
            -- O refresh legado pode ocultar undefined_function e conservar o UUID anterior.
            if new_id is null or new_id = previous_id or not exists (
                select from brain.live_state_documents s join brain.documents d on d.id = s.last_document_id
                where s.domain = job.domain and s.last_document_id = new_id
                  and d.metadata->>'document_key' = 'live_state:' || job.domain
                  and d.metadata->>'is_current' = 'true' and d.metadata->>'status' = 'active'
                  and d.content = s.content and d.metadata->>'content_hash' = s.content_hash
            ) then
                raise exception using errcode = 'P6001', message = 'Resumo sem confirmação de nova versão';
            end if;
            job.confirmed_generation := job.generation;
            job.last_success_at := clock_timestamp();
            job.last_document_id := new_id;
            job.attempts := 0;
            job.last_error := null;
            job.next_attempt_at := job.last_success_at;
            processed := processed + 1;
        exception when others then
            -- Rollback da publicação parcial só deste domínio. Não persistir SQLERRM.
            job.attempts := job.attempts + 1;
            job.last_error := sqlstate;
            job.next_attempt_at := clock_timestamp() +
                interval '1 minute' * (1 << least(job.attempts - 1, 3));
        end;
        results := array_append(results, job);
    end loop;
    foreach job in array results loop
        update brain.profile_summary_queue as q set
            confirmed_generation = job.confirmed_generation,
            pending_since = case when q.generation > job.confirmed_generation then q.pending_since end,
            attempts = job.attempts,
            next_attempt_at = job.next_attempt_at,
            last_error = job.last_error,
            last_success_at = job.last_success_at,
            last_document_id = job.last_document_id
        where q.domain = job.domain;
    end loop;
    return processed;
end $$;
revoke all on function brain.process_profile_summaries() from public,anon,authenticated,service_role;

-- A suíte sintética não instala pg_cron. Nesse caso exigir um acionador externo
-- do proprietário com a mesma cadência antes de liberar o ambiente.
do $schedule$
begin
    if to_regnamespace('cron') is not null then
        perform cron.schedule('c4-profile-summaries', '* * * * *',
            'set statement_timeout = ''45s''; select brain.process_profile_summaries();');
    else
        raise warning 'Sem pg_cron. Acionar brain.process_profile_summaries() a cada minuto.';
    end if;
end $schedule$;
commit;
