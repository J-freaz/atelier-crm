alter table public.crm_message_drafts
 add column attach_charter_2027 boolean not null default false
 constraint nanaye_charter_only check (
  not attach_charter_2027 or (brand_id = 'db60e148-afb6-4870-9c8e-1c9330706f22' and attach_evjf is false)
 );
