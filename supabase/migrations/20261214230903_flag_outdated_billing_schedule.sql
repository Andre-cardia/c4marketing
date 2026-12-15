-- Preserve agreed dates in the immutable version. If the first due date
-- has passed at completion, leave the operational date for finance to confirm.
create or replace function public.set_signed_billing_start() returns trigger
language plpgsql set search_path = '' as $$
declare
  first_due date;
  execution_day date;
begin
  if new.contract_snapshot ? 'signature' and new.contract_snapshot #>> '{proposal,payment_dates,0}' is not null then
    first_due := (new.contract_snapshot #>> '{proposal,payment_dates,0}')::date;
    execution_day := ((new.contract_snapshot #>> '{signature,signed_at}')::timestamptz
                      at time zone 'America/Sao_Paulo')::date;
    new.billing_start_date := case
      when new.contract_snapshot->>'terms_revision' = '2026-12-14.2'
           and first_due < execution_day then null
      else first_due end;
  end if;
  return new;
end $$;
