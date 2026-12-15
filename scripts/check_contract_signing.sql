-- Apenas em base local descartável, como dono das funções e sem serviços externos.
begin;
do $test$
declare
  role_name text;
  offer public.proposals%rowtype;
  sid uuid;
  result jsonb;
  fixture text := encode(convert_to('fixture','UTF8'),'base64');
  fingerprint text := encode(sha256(decode(fixture,'base64')),'hex');
begin
  foreach role_name in array array['anon','authenticated'] loop
    if has_table_privilege(role_name,'public.contract_signings','SELECT')
      or has_table_privilege(role_name,'public.acceptances','INSERT')
      or has_function_privilege(role_name,'public.submit_proposal_acceptance(text,text,text,text,text,bigint,jsonb)','EXECUTE')
      or has_function_privilege(role_name,'public.request_contract_signing(uuid,text,text)','EXECUTE')
      or has_function_privilege(role_name,'public.finish_contract_signing(uuid,text,text,jsonb,timestamptz,text,uuid)','EXECUTE')
    then raise exception 'Privilégios incorretos para %',role_name; end if;
  end loop;

  insert into public.proposals (slug,company_name,responsible_name,monthly_fee,setup_fee,media_limit,contract_duration,services,payment_dates)
  values ('qa-' || gen_random_uuid(),'Teste','Teste',2500,0,0,1,'[{"id":"traffic_management","price":2500}]','["2027-01-31"]')
  returning * into offer;
  insert into public.contract_signings (proposal_id,approved_by,authority_reference,client,agency,snapshot,revision,
      source_pdf,source_hash,verified_at,session_hash,session_expires)
  values (offer.id,gen_random_uuid(),'Teste local','{"name":"Teste","companyName":"Empresa","email":"qa@example.org"}',
    '{}',jsonb_build_object('body_version',3,'proposal',to_jsonb(offer)),fingerprint,fixture,fingerprint,now(),'session',now()+interval '1 hour')
  returning id into sid;
  if public.request_contract_signing(sid,'session','outro') or public.request_contract_signing(sid,'outra',fingerprint)
    then raise exception 'Versão ou sessão incorreta aceita'; end if;
  update public.proposals set payment_dates='["2027-01-25"]' where id=offer.id;
  if public.request_contract_signing(sid,'session',fingerprint) then raise exception 'Calendário alterado aceito'; end if;
  update public.proposals set payment_dates=offer.payment_dates where id=offer.id;
  if not public.request_contract_signing(sid,'session',fingerprint) then raise exception 'Consentimento recusado'; end if;
  begin
    update public.proposals set monthly_fee=5000 where id=offer.id;
    raise exception 'Proposta não foi bloqueada';
  exception when raise_exception then if sqlerrm <> 'Proposta em assinatura' then raise; end if; end;
  if exists(select from public.acceptances where proposal_id=offer.id) then raise exception 'Aceite antecipado'; end if;
  -- Simula a chamada interna já validada criptograficamente pela função de borda.
  update public.contract_signings set state='client_signed',client_pdf=fixture where id=sid;
  begin
    perform public.finish_contract_signing(sid,fixture,'invalido','[{},{}]',now(),fixture,gen_random_uuid());
    raise exception 'Hash inválido aceito';
  exception when raise_exception then if sqlerrm <> 'Evidência de assinatura inválida' then raise; end if; end;
  result := public.finish_contract_signing(sid,fixture,fingerprint,'[{},{}]',now(),fixture,gen_random_uuid());
  if result->>'created'<>'true' or (public.finish_contract_signing(sid,fixture,fingerprint,'[{},{}]',now(),fixture,gen_random_uuid())->>'created')<>'false'
    then raise exception 'Aceite duplicado'; end if;
  if (select count(*) from public.acceptances a join public.traffic_projects t on t.acceptance_id=a.id
      where a.proposal_id=offer.id and a.billing_start_date='2027-01-31')<>1 then raise exception 'Projeto ou calendário divergente'; end if;
  begin
    update public.contract_signings set signed_pdf='alterado' where id=sid;
    raise exception 'Arquivo não protegido';
  exception when raise_exception then if sqlerrm <> 'Registro de assinatura protegido' then raise; end if; end;
end;
$test$;
rollback;
