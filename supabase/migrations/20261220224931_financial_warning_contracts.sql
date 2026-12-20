begin;
-- Detalhar os mesmos avisos por competência, preservando cálculos e permissões.
CREATE OR REPLACE FUNCTION public.financial_schedule(dates date[], status_filter text, company_filter text, details boolean)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
with months as (
  select d, date_trunc('month', d::timestamp)::date as month_start,
         (date_trunc('month', d::timestamp) + interval '1 month')::date as next_month
  from unnest(dates) d
), base as materialized (
  select a.id, a.proposal_id, a.company_name as legal_name, nullif(trim(a.company_alias),'') as alias,
         coalesce(nullif(trim(a.company_alias),''),a.company_name) as company,
         a.status, lower(trim(coalesce(a.status,''))) as norm_status,
         a.timestamp as accepted_at, (a.timestamp at time zone 'America/Sao_Paulo')::date as accepted_date,
         a.billing_start_date, a.expiration_date,
         a.financial_review_status = 'pending' as pending, a.financial_review_mode as mode,
         a.contract_snapshot as snapshot, a.contract_snapshot #> '{commercial_contract,prices}' as prices,
         a.contract_snapshot -> 'financial_review' as review,
         public.financial_cents(coalesce(a.contract_snapshot #>> '{proposal,monthly_fee}',
           a.contract_snapshot #>> '{proposal,value}', a.contract_snapshot ->> 'monthly_fee',
           a.contract_snapshot ->> 'value')) as snapshot_monthly,
         public.financial_cents(coalesce(a.contract_snapshot #>> '{proposal,setup_fee}',
           a.contract_snapshot ->> 'setup_fee')) as snapshot_setup,
         p.services as proposal_items, p.contract_duration as proposal_duration,
         public.financial_cents(p.monthly_fee::text) as proposal_monthly,
         public.financial_cents(p.setup_fee::text) as proposal_setup,
         details and exists (select 1 from public.traffic_projects t where t.acceptance_id=a.id) as traffic,
         details and exists (select 1 from public.website_projects w where w.acceptance_id=a.id) as website,
         details and exists (select 1 from public.landing_page_projects l where l.acceptance_id=a.id) as landing
  from public.acceptances a left join public.proposals p on p.id = a.proposal_id
  where (company_filter is null or a.company_name ilike '%'||company_filter||'%'
         or a.company_alias ilike '%'||company_filter||'%')
    and (lower(trim(coalesce(status_filter,''))) in ('','ativo')
         or lower(trim(a.status)) = lower(trim(status_filter)))
), terms as materialized (
  select b.*,
    -- Legacy string lists have no item prices. Never import a later proposal
    -- discount over an accepted scalar price.
    case when prices->>'detailed' = 'false' then null
         when jsonb_typeof(prices->'services') = 'array' then prices->'services'
         when jsonb_typeof(snapshot #> '{proposal,services}') = 'array' then snapshot #> '{proposal,services}'
         when jsonb_typeof(snapshot->'services') = 'array' then snapshot->'services'
         when snapshot_monthly is null and prices->>'monthly' is null
              and jsonb_typeof(proposal_items) = 'array' then proposal_items end as items,
    coalesce(prices->>'duration', snapshot #>> '{proposal,contract_duration}',
             snapshot->>'contract_duration', proposal_duration::text) as duration_text,
    public.financial_cents(review->>'monthly_fee') as reviewed,
    public.financial_cents(review->>'non_recurring_total') as reviewed_setup,
    case
      when billing_start_date is not null then billing_start_date
      -- A null date deliberately left by set_signed_billing_start must stay
      -- unresolved until finance supplies an operational start.
      when snapshot->>'terms_revision'='2026-12-14.2' and snapshot ? 'signature' then null
      else public.financial_date(coalesce(nullif(review->>'billing_start_date',''),
                    nullif(snapshot->>'billing_start_date',''),
                    nullif(snapshot #>> '{proposal,billing_start_date}',''),
                    case when not pending then to_char(accepted_date,'YYYY-MM-DD') end))
    end as starts,
    norm_status in ('cancelado','suspenso','finalizado','inativo') as ended
  from base b
), items as materialized (
  select t.id, item,
    case when item->>'complimentary' = 'true' then 0
         when item->>'id' = 'ai_agents' then coalesce(public.financial_cents(item->>'recurringPrice'),0)
         when item->>'id' in ('traffic_management','hosting') then public.financial_cents(item->>'price')
         else 0 end as recurring,
    case when item->>'complimentary' = 'true' then 0
         when item->>'id' = 'ai_agents' then coalesce(public.financial_cents(item->>'setupPrice'),0)
         when item->>'id' in ('traffic_management','hosting') then 0
         else public.financial_cents(item->>'price') end as setup,
    public.financial_cents(item #>> '{introductoryRate,price}') as introductory,
    case when item #>> '{introductoryRate,months}' ~ '^[1-9][0-9]{0,8}$'
         then (item #>> '{introductoryRate,months}')::int end as intro_months,
    item #>> '{introductoryRate,renewal}' as renewal
  from terms t cross join lateral jsonb_array_elements(t.items) item
), item_prices as (
  select id, sum(recurring) as regular, sum(setup) as setup,
    bool_or(item ? 'introductoryRate' and (intro_months is null or introductory is null)) as invalid_intro
  from items group by id
  having bool_and(item->>'id' is not null and recurring is not null and setup is not null)
), prices as materialized (
  select t.*,
    case when duration_text ~ '^[1-9][0-9]{0,8}$' then duration_text::int end as duration,
    i.invalid_intro,
    -- The detailed PDF computes prices from the line items, not the cached totals.
    coalesce(i.regular, public.financial_cents(prices->>'monthly'), snapshot_monthly, proposal_monthly) as regular,
    case when mode = 'no_non_recurring' then 0
         else coalesce(reviewed_setup, case when prices->>'detailed' = 'true' then i.setup end,
                       public.financial_cents(prices->>'setup'), snapshot_setup,
                       i.setup, proposal_setup, 0) end as setup,
    case when prices->>'monthly' is not null or snapshot_monthly is not null
              or (i.regular is not null and (snapshot #> '{proposal,services}' is not null
                  or snapshot ? 'services' or prices ? 'services')) then 'snapshot'
         else 'proposal' end as fee_source,
    i.regular is not null as detailed
  from terms t left join item_prices i using (id)
), installments as materialized (
  select acceptance_id, expected_date, round(amount*100)::bigint as cents
  from public.acceptance_financial_installments
), contracts as materialized (
  -- Keep signed documents and service JSON out of the month-by-contract join.
  select p.id, p.legal_name, p.alias, p.company, p.status, p.norm_status,
    p.accepted_at, p.accepted_date, p.billing_start_date, p.expiration_date,
    p.starts, p.ended, p.pending, p.traffic, p.website, p.landing,
    p.duration, p.regular, p.setup, p.fee_source, p.detailed,
    reviewed is not null and reviewed is distinct from regular as adjusted,
    case when reviewed is not null and reviewed is distinct from regular then reviewed
         when invalid_intro or (duration_text is not null and duration is null) then null
         else regular end as fee,
    -- Only pre-schedule legacy rows can fall back to the acceptance month.
    mode is null and not pending and i.total is null as legacy_setup,
    not pending and mode is distinct from 'no_non_recurring'
      and (mode is not null or i.total is not null) and coalesce(i.total,0) <> setup as incomplete_setup
  from prices p left join (
    select acceptance_id, sum(cents) as total from installments group by acceptance_id
  ) i on i.acceptance_id=p.id
), quality as (
  select m.d, bool_or(c.id is not null and (pending or (starts is null and fee > 0)
      or (ended and expiration_date is null) or fee is null or incomplete_setup
      or (billing_start_date is null and starts is not null and fee > 0)
      or coalesce(expiration_date < starts,false))) as partial, jsonb_build_object(
    'pending_reviews', count(*) filter (where pending),
    'missing_starts', count(*) filter (where starts is null and fee > 0),
    'inferred_starts', count(*) filter(where billing_start_date is null and starts is not null and fee > 0),
    'invalid_periods', count(*) filter(where expiration_date < starts),
    'missing_ends', count(*) filter (where ended and expiration_date is null),
    'missing_prices', count(c.id) filter (where fee is null),
    'incomplete_schedules', count(*) filter (where incomplete_setup),
    'blocked_contracts', count(*) filter (where (pending or incomplete_setup) and setup > 0),
    'blocked_cents', coalesce(sum(setup) filter (where pending or incomplete_setup),0)
  ) || case when not details and public.commercial_actor() in ('admin','gestor','comercial')
    then jsonb_build_object('cases',jsonb_build_object(
      'pending_reviews', coalesce(jsonb_agg(c.id order by c.id) filter (where c.id is not null and (pending)), '[]'::jsonb),
      'missing_starts', coalesce(jsonb_agg(c.id order by c.id) filter (where c.id is not null and (starts is null and fee > 0)), '[]'::jsonb),
      'inferred_starts', coalesce(jsonb_agg(c.id order by c.id) filter (where c.id is not null and (billing_start_date is null and starts is not null and fee > 0)), '[]'::jsonb),
      'invalid_periods', coalesce(jsonb_agg(c.id order by c.id) filter (where c.id is not null and (expiration_date < starts)), '[]'::jsonb),
      'missing_ends', coalesce(jsonb_agg(c.id order by c.id) filter (where c.id is not null and (ended and expiration_date is null)), '[]'::jsonb),
      'missing_prices', coalesce(jsonb_agg(c.id order by c.id) filter (where c.id is not null and (fee is null)), '[]'::jsonb),
      'incomplete_schedules', coalesce(jsonb_agg(c.id order by c.id) filter (where c.id is not null and (incomplete_setup)), '[]'::jsonb),
      'blocked_contracts', coalesce(jsonb_agg(c.id order by c.id) filter (where c.id is not null and ((pending or incomplete_setup) and setup > 0)), '[]'::jsonb)
    )) else '{}'::jsonb end as data
  from months m left join contracts c on (c.accepted_date is null or c.accepted_date < m.next_month)
    and ((coalesce(c.starts,m.month_start) < m.next_month
          and (c.expiration_date is null or c.expiration_date >= m.month_start))
         or c.expiration_date < c.starts
         or ((c.pending or c.incomplete_setup) and exists (
           select 1 from installments i where i.acceptance_id=c.id
           and i.expected_date >= m.month_start and i.expected_date < m.next_month)))
  group by m.d
), eligible as (
  select m.d, m.next_month, c.*,
    (extract(year from m.month_start)-extract(year from starts))::int * 12
      + (extract(month from m.month_start)-extract(month from starts))::int as elapsed
  from months m join contracts c on c.starts < m.next_month
    and (c.expiration_date is null or c.expiration_date >= greatest(c.starts,m.month_start))
    and (c.norm_status in ('','ativo','onboarding','em andamento')
         or (c.ended and c.expiration_date is not null))
), discounts as (
  select e.d, e.id, sum(i.recurring-i.introductory) as discount
  from eligible e join items i using (id)
  where not e.adjusted and e.detailed and i.introductory is not null and i.recurring > i.introductory
    and (e.elapsed < i.intro_months
         or (i.renewal='repeat' and e.elapsed % e.duration < i.intro_months))
  group by e.d,e.id
), active as (
  select e.*, e.fee - coalesce(x.discount,0) as monthly,
    case when e.adjusted then 'review' else e.fee_source end as source
  from eligible e left join discounts x using (d,id)
), recurring as (
  select d, count(*) as active_contracts, count(distinct company) as active_clients,
    count(*) filter (where traffic) as traffic_count, count(*) filter (where website) as website_count,
    count(*) filter (where landing) as landing_count,
    sum(monthly) as mrr,
    sum(monthly) filter(where expiration_date is null or expiration_date >= next_month-1) as closing_mrr,
    count(*) filter(where expiration_date is null or expiration_date >= next_month-1) as closing_contracts,
    sum(setup) as active_setup,
    count(monthly) as priced,
    array_agg(distinct source order by source) as sources,
    jsonb_agg(jsonb_build_object(
      'acceptance_id',id::text,'company_name',company,'company_legal_name',legal_name,'company_alias',alias,
      'client_status',status,'accepted_at',accepted_at,'billing_start_date',billing_start_date,
      'effective_billing_start_date',starts,'expiration_date',expiration_date,
      'monthly_fee',monthly/100.0,'monthly_fee_source',source,'regular_fee',regular/100.0,
      'setup_fee',setup/100.0,'has_traffic',traffic,'has_website',website,'has_landing_page',landing,
      'total_projects',traffic::int + website::int + landing::int
    ) order by company,id) filter (where details) as records
  from active group by d
), scheduled as (
  select i.expected_date, i.cents, 'installments' as source
  from installments i join contracts c on c.id=i.acceptance_id
  where not c.pending and not c.incomplete_setup and c.setup > 0
  union all
  select accepted_date, setup, 'legacy' from contracts where legacy_setup and setup > 0
), one_time as (
  select d, sum(cents) as setup, array_agg(distinct source order by source) as sources
  from months join scheduled on expected_date >= month_start and expected_date < next_month group by d
), activity as (
  select d, count(*) filter (where accepted_date >= month_start and accepted_date < next_month) as accepted,
    count(*) filter (where ended and expiration_date >= month_start and expiration_date < next_month) as churned
  from months cross join contracts group by d
), proposals as (
  select d, count(distinct p.id) as created, count(distinct b.proposal_id) as converted
  from months join public.proposals p
    on not details and created_at >= (month_start::timestamp at time zone 'America/Sao_Paulo')
                   and created_at < (next_month::timestamp at time zone 'America/Sao_Paulo')
                   and (company_filter is null or p.company_name ilike '%'||company_filter||'%')
  left join base b on b.proposal_id = p.id
  group by d
)
select jsonb_agg(jsonb_build_object(
  'reference_date', m.d, 'month', to_char(m.month_start,'YYYY-MM'),
  'status_filter',status_filter,'company_filter',company_filter,
  'basis','monthly_projection','partial',coalesce(q.partial,false),
  'quality',q.data,'sources',coalesce(r.sources,'{}') || coalesce(o.sources,'{}'),
  'totals',jsonb_build_object(
    'active_contracts',coalesce(r.active_contracts,0), 'active_clients',coalesce(r.active_clients,0),
    'mrr',coalesce(r.mrr,0)/100.0, 'arr',coalesce(r.mrr,0)*12/100.0,
    'closing_mrr_cents',coalesce(r.closing_mrr,0),'closing_contracts',coalesce(r.closing_contracts,0),
    'mrr_cents',coalesce(r.mrr,0), 'scheduled_setup_cents',coalesce(o.setup,0),
    'active_setup_fee_total',coalesce(r.active_setup,0)/100.0,
    'active_contracts_with_monthly_fee',coalesce(r.priced,0),
    'active_contracts_without_monthly_fee',coalesce(r.active_contracts-r.priced,0),
    'accepted',coalesce(a.accepted,0),'churned',coalesce(a.churned,0)
  ) || case when details then jsonb_build_object(
    'active_projects',coalesce(r.traffic_count+r.website_count+r.landing_count,0),
    'active_projects_by_service',jsonb_build_object(
      'traffic',coalesce(r.traffic_count,0),'website',coalesce(r.website_count,0),'landing_page',coalesce(r.landing_count,0))
  ) else jsonb_build_object('proposals',coalesce(p.created,0),'converted',coalesce(p.converted,0)) end
) || case when details then jsonb_build_object('active_contracts',coalesce(r.records,'[]'::jsonb))
          else '{}'::jsonb end order by m.d)
from months m join quality q using (d) left join recurring r using (d)
left join one_time o using (d) left join activity a using (d) left join proposals p using (d)
$function$;
commit;
