alter table public.proposals add column payment_dates jsonb not null default '[]'::jsonb
  check (jsonb_typeof(payment_dates)='array');
-- Preserve exactly agreed dates on the acceptance, even when internal
-- accounting subsequently adjusts a competence.
create function public.set_signed_billing_start() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.contract_snapshot ? 'signature' and new.contract_snapshot #>> '{proposal,payment_dates,0}' is not null then
    new.billing_start_date := (new.contract_snapshot #>> '{proposal,payment_dates,0}')::date;
  end if;
  return new;
end $$;
create trigger set_signed_billing_start before insert on public.acceptances
for each row execute function public.set_signed_billing_start();
notify pgrst, 'reload schema';
