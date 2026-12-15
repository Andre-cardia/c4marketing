-- Somente em base local descartável com Auth, como proprietário. Sem envio de e-mails.
-- Reproduz permissões legadas no escopo da transação para testar as políticas restritivas.
begin;
create policy qa_legacy_all_acceptances on public.acceptances for select to public using (true);
create policy qa_legacy_all_proposals on public.proposals for select to public using (true);
create policy qa_legacy_all_traffic on public.traffic_projects for all to authenticated using (true) with check (true);
grant insert,update,delete on public.traffic_projects to authenticated;
grant update on public.app_users to authenticated;
create policy qa_legacy_own_profile on public.app_users for update to authenticated using (email=auth.jwt()->>'email');
do $test$
declare
  visitor uuid := gen_random_uuid();
  employee uuid := gen_random_uuid();
  client_email text := visitor::text||'@example.invalid';
  staff_email text := employee::text||'@example.invalid';
  offer public.proposals%rowtype;
  mine bigint;
  other_id bigint;
  closed text;
  open_link text;
  response json;
  event jsonb;
  i int;
begin
  insert into auth.users (id,email,email_confirmed_at) values (visitor,client_email,now()),(employee,staff_email,now());
  -- O gestor possui UUID legado, diferente do UUID de autenticação.
  insert into public.app_users (id,email,role,name,full_name) values
    (visitor,client_email,'cliente','Cliente','Cliente'),(gen_random_uuid(),staff_email,'gestor','Gestor','Gestor');
  for i in 1..3 loop
    insert into public.proposals (slug,company_name,responsible_name,monthly_fee,setup_fee,media_limit,contract_duration,services)
      values ('sim-'||gen_random_uuid(),'Empresa fictícia','Teste',2500,0,0,6,'[{"id":"traffic_management","price":2500}]')
      returning * into offer;
    if i=3 then open_link := offer.slug; exit; end if;
    event := public.submit_proposal_acceptance('Cliente',case when i=1 then client_email else 'outra-empresa@example.invalid' end,
      '','','Empresa fictícia',offer.id,jsonb_build_object('body_version',3,'proposal',to_jsonb(offer)));
    if i=1 then mine:=(event->>'id')::bigint;
    else other_id:=(event->>'id')::bigint; closed:=offer.slug; end if;
  end loop;
  perform set_config('request.jwt.claims','{"role":"anon"}',true);
  set local role anon;
  if has_table_privilege(current_user,'public.proposals','select') or has_table_privilege(current_user,'public.acceptances','select')
    or has_table_privilege(current_user,'public.traffic_projects','select') then raise exception 'Tabela pública'; end if;
  response:=public.get_proposal_by_slug(open_link);
  if response->>'slug' is distinct from open_link or response->>'status' is distinct from 'active'
     or public.get_proposal_by_slug('') is not null or public.get_proposal_by_slug(open_link||'-invalido') is not null
     or public.get_proposal_by_slug(closed)::jsonb is distinct from '{"status":"accepted"}'::jsonb
     then raise exception 'Resposta pública incorreta'; end if;
  reset role;
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',visitor,'email',client_email)::text,true);
  set local role authenticated;
  if public.commercial_actor() is distinct from 'cliente'
    or has_function_privilege(current_user,'public.commercial_profile_role(uuid)','execute')
    or (select count(*) from public.acceptances) <> 1
    or (select count(*) from public.proposals) <> 1
    or (select count(*) from public.traffic_projects) <> 1
    or not exists(select 1 from public.traffic_projects where acceptance_id=mine)
    or public.get_proposal_by_slug(closed)::jsonb is distinct from '{"status":"accepted"}'::jsonb
    then raise exception 'Escopo do cliente incorreto'; end if;
  update public.traffic_projects set survey_data='{"qa":true}' where acceptance_id=mine;
  if not found then raise exception 'Formulário do cliente bloqueado'; end if;
  update public.traffic_projects set survey_data='{"qa":true}' where acceptance_id=other_id;
  if found then raise exception 'Alteração de outro cliente'; end if;
  delete from public.traffic_projects where acceptance_id=mine;
  if found then raise exception 'Projeto removido pelo cliente'; end if;
  begin
    update public.traffic_projects set survey_status='completed' where acceptance_id=mine;
    if found then raise exception 'Cliente alterou a validação interna'; end if;
  exception when insufficient_privilege then null; end;
  begin
    insert into public.traffic_projects(acceptance_id) values(other_id);
    raise exception 'Cliente criou projeto';
  exception when insufficient_privilege then null; end;
  begin
    update public.app_users set role='gestor' where id=visitor;
    if found then raise exception 'Mudança indevida de perfil'; end if;
  exception when insufficient_privilege then null; end;
  reset role;
  perform set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub',employee,'email',staff_email)::text,true);
  set local role authenticated;
  if public.commercial_actor() is distinct from 'gestor'
     or (select count(*) from public.acceptances where id in (mine,other_id))<>2
     or (select count(*) from public.traffic_projects where acceptance_id in (mine,other_id))<>2
     or public.get_proposal_by_slug(closed)->>'slug' is distinct from closed
     then raise exception 'Gestor legado sem acesso'; end if;
  reset role;
  update auth.users set email_confirmed_at=null where id=employee;
  if public.commercial_profile_role(employee) is not null then raise exception 'Conta não confirmada'; end if;
end;
$test$;
rollback;
