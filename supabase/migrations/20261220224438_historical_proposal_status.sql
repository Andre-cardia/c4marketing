begin;
CREATE OR REPLACE FUNCTION public.get_proposal_by_slug(p_slug text)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  offer public.proposals%rowtype;
begin
  if nullif(trim(p_slug),'') is null then return null; end if;
  select * into offer from public.proposals where slug=trim(p_slug) and status in ('active','accepted');
  if not found then return null; end if;
  -- Reconhecer o histórico sem regravar a proposta ou alterar o documento.
  if exists (select 1 from public.acceptances a where a.proposal_id=offer.id) then
    offer.status := 'accepted';
  end if;
  if offer.status='accepted' and not (
    coalesce(public.commercial_actor(),'') in ('gestor','admin','operacional','comercial')
    or (coalesce(public.commercial_actor(),'')='cliente' and exists (
      select 1 from public.acceptances a where a.proposal_id=offer.id and public.client_owns_contract(a.id)))
  ) then return json_build_object('status','accepted'); end if;
  return json_build_object(
    'id',offer.id,'slug',offer.slug,'status',offer.status,'created_at',offer.created_at,
    'company_name',offer.company_name,'responsible_name',offer.responsible_name,
    'monthly_fee',offer.monthly_fee,'setup_fee',offer.setup_fee,'media_limit',offer.media_limit,
    'services',offer.services,'contract_duration',offer.contract_duration,
    'payment_dates',offer.payment_dates,'commercial_conditions',offer.commercial_conditions
  );
end $function$;
commit;
