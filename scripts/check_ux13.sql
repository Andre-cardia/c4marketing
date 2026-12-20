-- Regressão de leitura. Rodar com psql e ON_ERROR_STOP em uma cópia restaurada.
begin read only;
set local request.jwt.claims = '{}';
do $$
declare
  offer record;
  result jsonb;
  manager jsonb;
  monthly jsonb;
  issue record;
begin
  for offer in
    select p.slug, exists(select from public.acceptances a where a.proposal_id = p.id) as registered
    from public.proposals p where p.status='active' and nullif(trim(p.slug),'') is not null
  loop
    set local role anon;
    result := public.get_proposal_by_slug(offer.slug)::jsonb;
    reset role;
    if offer.registered and result is distinct from '{"status":"accepted"}'::jsonb then
      raise exception 'Documento já aceito mostrou dados públicos ou opção de aceite';
    elsif not offer.registered and result->>'status' is distinct from 'active' then
      raise exception 'Proposta aberta indisponível';
    end if;
  end loop;

  select jsonb_build_object('sub',auth_user_id,'email',email,'role','authenticated')
    into strict manager from public.app_users where role='gestor' and auth_user_id is not null limit 1;
  perform set_config('request.jwt.claims',manager::text,true);
  set local role authenticated;
  for monthly in select value from jsonb_array_elements(public.query_financial_schedule(
      array(select d::date from generate_series(date_trunc('year',now()),date_trunc('year',now()) + interval '11 months',interval '1 month') d)))
  loop
    if (select count(*) from jsonb_object_keys(monthly#>'{quality,cases}')) <> 8 then
      raise exception 'Faltam motivos na competência %', monthly->>'month';
    end if;
    for issue in select * from jsonb_each(monthly#>'{quality,cases}') loop
      if (select count(distinct value) from jsonb_array_elements(issue.value))
          is distinct from (monthly->'quality'->>issue.key)::int then
        raise exception 'Divergência em % na competência %',issue.key,monthly->>'month';
      end if;
    end loop;
  end loop;
end $$;
rollback;
