-- Delicious Sips CRM — traceability setup
-- Safe to run more than once. It ONLY creates new tables; no existing table or row is changed or deleted.

-- 1) BACKUP: full copies of every current table, dated, kept inside the database.
create table if not exists public.backup_20261212_orders          as table public.orders;
create table if not exists public.backup_20261212_receiving       as table public.receiving;
create table if not exists public.backup_20261212_inv_adjustments as table public.inv_adjustments;
create table if not exists public.backup_20261212_cupping         as table public.cupping;
do $$ begin
  if to_regclass('public.customers') is not null then
    execute 'create table if not exists public.backup_20261212_customers as table public.customers';
    execute 'alter table public.backup_20261212_customers enable row level security';
  end if;
end $$;
-- Backups are not readable by the app:
alter table public.backup_20261212_orders          enable row level security;
alter table public.backup_20261212_receiving       enable row level security;
alter table public.backup_20261212_inv_adjustments enable row level security;
alter table public.backup_20261212_cupping         enable row level security;

-- 2) NEW TABLE: packaging material lots (same shape as the other CRM tables)
create table if not exists public.packaging_lots (
  id         bigint primary key,
  data       jsonb not null,
  created_at timestamptz not null default now()
);

-- Give it the same access the existing orders table has
do $$
begin
  if (select relrowsecurity from pg_class where oid = 'public.orders'::regclass) then
    alter table public.packaging_lots enable row level security;
    if not exists (select 1 from pg_policies where schemaname='public' and tablename='packaging_lots' and policyname='crm_all_access') then
      create policy crm_all_access on public.packaging_lots for all to anon, authenticated using (true) with check (true);
    end if;
  end if;
end $$;
grant select, insert, update, delete on public.packaging_lots to anon, authenticated;

-- Live updates between users, like the other tabs
do $$
begin
  if exists (select 1 from pg_publication where pubname='supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='packaging_lots') then
    alter publication supabase_realtime add table public.packaging_lots;
  end if;
end $$;

-- 3) CHECK: row counts of originals vs backups (should match)
select 'orders' t, (select count(*) from public.orders) live, (select count(*) from public.backup_20261212_orders) backup
union all select 'receiving', (select count(*) from public.receiving), (select count(*) from public.backup_20261212_receiving)
union all select 'inv_adjustments', (select count(*) from public.inv_adjustments), (select count(*) from public.backup_20261212_inv_adjustments)
union all select 'cupping', (select count(*) from public.cupping), (select count(*) from public.backup_20261212_cupping);
