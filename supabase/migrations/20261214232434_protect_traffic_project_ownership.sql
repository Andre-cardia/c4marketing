begin;
-- The signing transaction creates the project. Staff can still create it for
-- a historical acceptance. Customer access never transfers ownership.
create policy commercial_traffic_create on public.traffic_projects as restrictive
  for insert to authenticated with check (
    (select public.commercial_actor()) in ('admin','gestor','operacional')
  );
create policy commercial_traffic_delete on public.traffic_projects as restrictive
  for delete to authenticated using (
    (select public.commercial_actor()) in ('admin','gestor','operacional')
  );
create policy commercial_traffic_edit on public.traffic_projects as restrictive
  for update to authenticated using (
    (select public.commercial_actor()) in ('admin','gestor','operacional')
    or ((select public.commercial_actor())='cliente'
        and exists (select from public.acceptances a where a.id=traffic_projects.acceptance_id))
  );

-- The authenticated customer's two forms only edit their response fields.
create function public.check_client_traffic_fields() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user='authenticated' and public.commercial_actor()='cliente' then
    if (to_jsonb(old) - 'survey_data' - 'access_data') is distinct from
       (to_jsonb(new) - 'survey_data' - 'access_data')
       or (old.survey_status='completed' and old.survey_data is distinct from new.survey_data)
       or (old.account_setup_status='completed' and old.access_data is distinct from new.access_data) then
      raise insufficient_privilege;
    end if;
  end if;
  return new;
end $$;
create trigger check_client_traffic_fields before update on public.traffic_projects
  for each row execute function public.check_client_traffic_fields();
commit;
