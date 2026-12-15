-- A segunda confirmação aguarda a primeira transação e relê o status
-- antes de gravar o aceite. Propostas distintas não bloqueiam uma à outra.
CREATE OR REPLACE FUNCTION public.submit_proposal_acceptance(
  p_name              text,
  p_email             text,
  p_cpf               text,
  p_cnpj              text,
  p_company_name      text,
  p_proposal_id       bigint,
  p_contract_snapshot jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $func$
DECLARE
  v_id              bigint;
  v_timestamp       timestamptz;
  v_proposal        public.proposals%ROWTYPE;
BEGIN
  -- 1. Validar campos obrigatórios
  IF trim(coalesce(p_name, '')) = '' THEN
    RAISE EXCEPTION 'Nome e obrigatorio';
  END IF;
  IF trim(coalesce(p_email, '')) = '' OR p_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'Email invalido';
  END IF;
  IF p_proposal_id IS NULL THEN
    RAISE EXCEPTION 'proposal_id e obrigatorio';
  END IF;

  -- 2. Verificar se a proposta existe e está ativa
  SELECT * INTO v_proposal
    FROM public.proposals
   WHERE id = p_proposal_id
     FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Proposta nao encontrada';
  END IF;

  IF lower(coalesce(v_proposal.status, 'active')) NOT IN ('active', 'ativo') THEN
    RAISE EXCEPTION 'Esta proposta nao esta disponivel para aceite (status: %)', v_proposal.status
      USING ERRCODE = 'P4001';
  END IF;

  -- Mesmo se o status for reaberto, não crie um novo aceite do mesmo link.
  IF EXISTS (SELECT 1 FROM public.acceptances WHERE proposal_id = p_proposal_id) THEN
    RAISE EXCEPTION 'Proposta ja aceita' USING ERRCODE = 'P4001';
  END IF;

  -- Uma edição entre a conferência no navegador e a gravação exige nova leitura.
  IF p_contract_snapshot->>'body_version' = '3' AND (
    p_contract_snapshot #> '{proposal,id}' IS DISTINCT FROM to_jsonb(v_proposal.id)
    OR p_contract_snapshot #> '{proposal,services}' IS DISTINCT FROM v_proposal.services
    OR p_contract_snapshot #> '{proposal,contract_duration}' IS DISTINCT FROM to_jsonb(v_proposal.contract_duration)
    OR p_contract_snapshot #> '{proposal,monthly_fee}' IS DISTINCT FROM to_jsonb(v_proposal.monthly_fee)
    OR p_contract_snapshot #> '{proposal,setup_fee}' IS DISTINCT FROM to_jsonb(v_proposal.setup_fee)
    OR p_contract_snapshot #>> '{proposal,company_name}' IS DISTINCT FROM v_proposal.company_name
    OR p_contract_snapshot #>> '{proposal,responsible_name}' IS DISTINCT FROM v_proposal.responsible_name
  ) THEN
    RAISE EXCEPTION 'Proposta alterada durante a confirmacao' USING ERRCODE = 'P4002';
  END IF;

  -- 4. Inserir aceite
  INSERT INTO public.acceptances (
    name, email, cpf, cnpj, company_name,
    proposal_id, contract_snapshot, status
  ) VALUES (
    trim(p_name),
    lower(trim(p_email)),
    trim(coalesce(p_cpf, '')),
    trim(coalesce(p_cnpj, '')),
    trim(coalesce(p_company_name, p_name)),
    p_proposal_id,
    p_contract_snapshot,
    'Ativo'
  )
  RETURNING id, timestamp INTO v_id, v_timestamp;

  -- Usar os serviços cadastrados e o ID criado nesta transação.
  -- Os formatos histórico (lista de IDs) e detalhado são ambos válidos.
  IF v_proposal.services @> '[{"id":"traffic_management"}]'::jsonb
     OR v_proposal.services @> '["traffic_management"]'::jsonb THEN
    INSERT INTO public.traffic_projects (acceptance_id)
    VALUES (v_id)
    ON CONFLICT (acceptance_id) DO NOTHING;
  END IF;

  -- 5. Marcar proposta como aceita (bloqueia novos aceites)
  UPDATE public.proposals
     SET status = 'accepted'
   WHERE id = p_proposal_id;

  RETURN jsonb_build_object(
    'id',        v_id,
    'timestamp', v_timestamp
  );
END;
$func$;

GRANT EXECUTE ON FUNCTION public.submit_proposal_acceptance(text, text, text, text, text, bigint, jsonb) TO anon, authenticated;
