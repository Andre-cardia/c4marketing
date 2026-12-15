-- Execute em uma base local descartável com as migrações da proposta aplicadas.
-- As gravações são revertidas. Triggers e sequências podem ter efeitos externos.
BEGIN;
DO $test$
DECLARE
  proposal public.proposals%ROWTYPE;
  snapshot jsonb;
  result jsonb;
  signup bigint;
  cases jsonb[] := ARRAY[
    '[{"id":"traffic_management","price":2500,"introductoryRate":{"months":3,"price":1500}},{"id":"landing_page","price":0,"complimentary":true}]'::jsonb,
    '[{"id":"hosting","price":2500}]'::jsonb,
    '["traffic_management"]'::jsonb
  ];
  i integer;
BEGIN
  FOR i IN 1..array_length(cases, 1) LOOP
    INSERT INTO public.proposals (slug,company_name,responsible_name,monthly_fee,setup_fee,media_limit,contract_duration,services)
    VALUES ('qa-' || gen_random_uuid(), 'Empresa de Teste', 'Teste', 2500, 0, 0, 6, cases[i])
    RETURNING * INTO proposal;
    IF i = 1 THEN
      UPDATE public.proposals SET
        commercial_conditions = jsonb_build_object('validUntil',current_date + 1,'deliveries','Teste',
          'media',jsonb_build_object('google',1100,'meta',800),'landingIntegration','Teste de recebimento',
          'reviewDays',5,'correctionDays',5,'handoverDays',5,'revisions',2),
        payment_dates = (SELECT jsonb_agg(current_date + n*30 ORDER BY n) FROM generate_series(1,6) n)
      WHERE id=proposal.id RETURNING * INTO proposal;
    END IF;
    snapshot := jsonb_build_object('body_version',3,'proposal',to_jsonb(proposal));

    BEGIN
      PERFORM public.submit_proposal_acceptance('Teste', 'qa@example.org', '', '', 'Teste', proposal.id,
        jsonb_set(snapshot, '{proposal,contract_duration}', '7'::jsonb));
      RAISE EXCEPTION 'Prazo divergente passou na conferência';
    EXCEPTION WHEN SQLSTATE 'P4002' THEN NULL;
    END;

    result := public.submit_proposal_acceptance('Teste','qa@example.org','','','Teste',proposal.id,snapshot);
    signup := (result->>'id')::bigint;
    IF NOT EXISTS (
      SELECT 1 FROM public.acceptances a JOIN public.proposals p ON a.proposal_id=p.id
      WHERE a.id=signup AND p.id=proposal.id AND p.status='accepted'
        AND a.contract_snapshot=snapshot AND a.timestamp=(result->>'timestamp')::timestamptz
    ) THEN RAISE EXCEPTION 'Aceite, proposta, horário ou cópia divergente'; END IF;

    IF (SELECT count(*) FROM public.traffic_projects WHERE acceptance_id=signup)
       <> (CASE WHEN i=2 THEN 0 ELSE 1 END) THEN
      RAISE EXCEPTION 'Vínculo de tráfego incorreto para o caso %', i;
    END IF;

    BEGIN
      PERFORM public.submit_proposal_acceptance('Outro','outro@example.org','','','Teste',proposal.id,snapshot);
      RAISE EXCEPTION 'Segundo aceite permitido';
    EXCEPTION WHEN SQLSTATE 'P4001' THEN NULL;
    END;
  END LOOP;
END;
$test$;
ROLLBACK;
