begin;

-- Limitar as políticas permissivas anteriores, preservando o trabalho do backend.
alter table public.project_tasks enable row level security;
alter table public.task_history enable row level security;
alter table public.access_logs enable row level security;
revoke all on public.project_tasks, public.task_history, public.access_logs from public, anon;

create policy task_team_only on public.project_tasks as restrictive for all to authenticated
    using ((select public.commercial_actor()) in ('gestor', 'admin', 'operacional'))
    with check ((select public.commercial_actor()) in ('gestor', 'admin', 'operacional'));
create policy task_history_team_only on public.task_history as restrictive for all to authenticated
    using ((select public.commercial_actor()) in ('gestor', 'admin', 'operacional'))
    with check ((select public.commercial_actor()) in ('gestor', 'admin', 'operacional'));
create policy access_logs_manager_only on public.access_logs as restrictive for select to authenticated
    using ((select public.commercial_actor()) = 'gestor');
create policy access_logs_own_insert on public.access_logs as restrictive for insert to authenticated
    with check (user_id = (select auth.uid()));

-- O Segundo Cérebro executa estas rotinas com o cliente de serviço.
-- Apenas as versões SECURITY DEFINER precisam de restrição adicional à RLS.
do $$
declare routine regprocedure;
begin
    for routine in
        select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.prosecdef and p.prokind = 'f'
          and p.proname in ('query_all_users', 'query_access_summary', 'query_all_tasks', 'execute_assign_task', 'execute_batch_delete_tasks',
            'execute_batch_move_tasks', 'execute_create_task', 'execute_create_traffic_task',
            'execute_delete_task', 'execute_move_task', 'execute_schedule_task', 'execute_update_task')
    loop
        execute format('revoke execute on function %s from public, anon, authenticated', routine);
        execute format('grant execute on function %s to service_role', routine);
    end loop;
end $$;

-- A tela de telemetria já é exclusiva do gestor. Preservar a assinatura
-- e a implementação existente sem conceder sua execução direta ao navegador.
alter function public.query_task_telemetry(integer) rename to task_telemetry_internal;
revoke execute on function public.task_telemetry_internal(integer) from public, anon, authenticated;
grant execute on function public.task_telemetry_internal(integer) to service_role;
create function public.query_task_telemetry(p_days integer default 30) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
    if coalesce(auth.role(), '') <> 'service_role' and public.commercial_actor() is distinct from 'gestor' then
        raise insufficient_privilege;
    end if;
    return public.task_telemetry_internal(p_days);
end $$;
revoke all on function public.query_task_telemetry(integer) from public, anon;
grant execute on function public.query_task_telemetry(integer) to authenticated, service_role;

-- Nenhum parâmetro de cliente, projeto ou colaborador. Só os totais do painel.
create function public.dashboard_task_indicators() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
    today date := (now() at time zone 'America/Sao_Paulo')::date;
    month_start date := date_trunc('month', today::timestamp)::date;
begin
    if public.commercial_actor() is distinct from 'comercial' then
        raise insufficient_privilege;
    end if;
    return (
        with active as (
            select id from public.acceptances where status = 'Ativo'
        ), work as (
            select t.status, (t.due_date at time zone 'UTC')::date as due
            from public.project_tasks t join active a on a.id = t.project_id
            where t.status in ('backlog', 'in_progress', 'approval', 'done') and t.due_date is not null
        ), months as (
            select to_char(due, 'YYYY-MM') as label,
                count(*) filter (where status = 'backlog') as backlog,
                count(*) filter (where status = 'in_progress') as in_progress,
                count(*) filter (where status = 'approval') as approval,
                count(*) filter (where status = 'done') as done
            from work
            where due >= month_start - interval '1 month' and due < month_start + interval '5 months'
            group by 1
        )
        select jsonb_build_object(
            'active', (select count(*) from active),
            'deliveries', (select count(*) from work where status <> 'done' and due >= today and due < today + 7),
            'months', coalesce((select jsonb_object_agg(label, to_jsonb(m) - 'label') from months m), '{}'::jsonb)
        )
    );
end $$;
revoke all on function public.dashboard_task_indicators() from public, anon;
grant execute on function public.dashboard_task_indicators() to authenticated;

commit;
