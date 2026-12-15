-- Base local descartável. Testa as condições anteriores ao envio e a regra
-- financeira isolada. Não executa o fluxo de assinaturas.
begin;
create temp table calendar_test (contract_snapshot jsonb, billing_start_date date);
create trigger calendar_test before insert on calendar_test
for each row execute function public.set_signed_billing_start();
do $test$
declare
  offer public.proposals%rowtype;
  sid uuid;
  revision text := encode(sha256('fixture'::bytea),'hex');
  today date := (now() at time zone 'America/Sao_Paulo')::date;
  controls jsonb;
  due date;
  scenario text;
begin
  if has_function_privilege('anon','public.confirm_commercial_conditions(uuid,text,text,boolean)','execute')
    or has_function_privilege('authenticated','public.confirm_commercial_conditions(uuid,text,text,boolean)','execute')
    or not has_function_privilege('service_role','public.confirm_commercial_conditions(uuid,text,text,boolean)','execute')
    then raise exception 'Permissões de confirmação incorretas'; end if;

  foreach scenario in array array['expired','past_due','pending_budget','limits'] loop
    controls := jsonb_build_object('validUntil',case when scenario='expired' then today-1 else today end);
    if scenario='limits' then controls := controls || '{"media":{"meta":0,"google":1100}}'::jsonb; end if;
    insert into public.proposals (slug,company_name,responsible_name,monthly_fee,setup_fee,
        media_limit,contract_duration,services,payment_dates,commercial_conditions)
    values ('qa-' || gen_random_uuid(),'Teste','Teste',2500,0,0,1,'[{"id":"traffic_management","price":2500}]',
        jsonb_build_array(case when scenario='past_due' then today-1 else today end),controls)
    returning * into offer;
    insert into public.contract_signings (proposal_id,approved_by,authority_reference,client,agency,snapshot,revision,
        source_pdf,source_hash,verified_at,session_hash,session_expires)
    values (offer.id,gen_random_uuid(),'Teste local','{}','{}',
        jsonb_build_object('body_version',3,'terms_revision','2026-12-14.2','proposal',to_jsonb(offer)),
        revision,encode('fixture'::bytea,'base64'),revision,now(),'session',now()+interval '1 hour')
    returning id into sid;
    if public.confirm_commercial_conditions(sid,'wrong',revision,true)
        or public.confirm_commercial_conditions(sid,'session','old',true)
        then raise exception 'Versão ou sessão inválida aceita'; end if;
    if scenario in ('expired','past_due') then
      begin
        perform public.confirm_commercial_conditions(sid,'session',revision,false);
        raise exception 'Calendário indevido aceito';
      exception when raise_exception then
        if sqlerrm <> (case when scenario='expired' then 'Proposta vencida' else 'Vencimento anterior à confirmação' end)
          then raise; end if;
      end;
      if exists(select from public.contract_signings where id=sid and (state <> 'approved' or snapshot ? 'media_confirmed'))
        then raise exception 'Confirmação parcial'; end if;
      continue;
    end if;
    if scenario='limits' and public.confirm_commercial_conditions(sid,'session',revision,false)
      then raise exception 'Faltou autorização'; end if;
    update public.proposals set commercial_conditions=controls || '{"revisions":4}'::jsonb where id=offer.id;
    begin
      perform public.confirm_commercial_conditions(sid,'session',revision,true);
      raise exception 'Condições alteradas aceitas';
    exception when raise_exception then
      if sqlerrm <> 'Proposta alterada durante a confirmação' then raise; end if;
    end;
    update public.proposals set commercial_conditions=controls where id=offer.id;
    if not public.confirm_commercial_conditions(sid,'session',revision,scenario='limits')
       or public.confirm_commercial_conditions(sid,'session',revision,true)
       then raise exception 'Primeira confirmação ou duplicidade incorreta'; end if;
    if not exists (select from public.contract_signings where id=sid and state='pending'
          and (snapshot->>'media_confirmed')::boolean = (scenario='limits'))
       or exists (select from public.acceptances where proposal_id=offer.id)
       then raise exception 'Confirmação de mídia ou aceite prematuro'; end if;
    begin
      update public.proposals set commercial_conditions=null where id=offer.id;
      raise exception 'Alteração após consentimento permitida';
    exception when raise_exception then if sqlerrm <> 'Proposta em assinatura' then raise; end if; end;
  end loop;
  -- Datas de teste, sem criar contrato ou chamar o provedor.
  insert into calendar_test(contract_snapshot) values
    ('{"terms_revision":"2026-12-14.2","proposal":{"payment_dates":["2027-01-31"]},"signature":{"signed_at":"2027-02-01T02:59:00Z"}}')
    returning billing_start_date into due;
  if due is distinct from date '2027-01-31' then raise exception 'Vencimento no mesmo dia alterado'; end if;
  insert into calendar_test(contract_snapshot) values
    ('{"terms_revision":"2026-12-14.2","proposal":{"payment_dates":["2027-01-31"]},"signature":{"signed_at":"2027-02-01T03:00:00Z"}}')
    returning billing_start_date into due;
  if due is not null then raise exception 'Vencimento retroativo'; end if;
end;
$test$;
rollback;
