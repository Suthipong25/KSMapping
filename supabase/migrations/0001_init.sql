-- KSMapping: monthly KS-S/A (Krungsri 284-1-35535-3) reconciliation
create table recon_runs (
  id uuid primary key default gen_random_uuid(),
  period text not null check (period ~ '^\d{4}-\d{2}$'),
  bank_account text not null,
  date_window_days int not null default 7 check (date_window_days between 0 and 31),
  created_by uuid references auth.users (id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index on recon_runs (period, created_at desc);

create table source_files (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references recon_runs (id) on delete cascade,
  kind text not null check (kind in ('TAX', 'SHIPPING', 'DO', 'BL', 'DEM', 'STATEMENT')),
  file_name text not null,
  storage_path text not null,
  sha256 text not null,
  unique (run_id, kind)
);

create table vouchers (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references recon_runs (id) on delete cascade,
  book text not null check (book in ('TAX', 'SHIPPING', 'DO', 'BL', 'DEM')),
  doc_no text not null,
  doc_date date not null,
  ks_amount numeric(14, 2) not null,
  status text not null check (status in ('matched', 'ambiguous', 'outstanding', 'missing')),
  ambiguous_candidates jsonb,          -- number[][] of bank seqs
  deposit_hit_seq int,                 -- info: same-amount deposit nearby
  carried_from_voucher_id uuid references vouchers (id) on delete set null,
  carried_from_period text,
  cleared_in_run_id uuid references recon_runs (id) on delete set null,
  unique (run_id, book, doc_no)
);
create index on vouchers (carried_from_voucher_id);
create index on vouchers (cleared_in_run_id);

create table voucher_lines (
  id bigint generated always as identity primary key,
  voucher_id uuid not null references vouchers (id) on delete cascade,
  account_code text not null,
  account_name text not null,
  description text not null,
  debit numeric(14, 2) not null,
  credit numeric(14, 2) not null
);
create index on voucher_lines (voucher_id);

create table bank_txns (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references recon_runs (id) on delete cascade,
  seq int not null,
  txn_date date not null,
  txn_time text not null,
  amount numeric(14, 2) not null check (amount > 0),
  direction text not null check (direction in ('out', 'in')),
  balance numeric(14, 2) not null,
  code text not null,
  counterparty text not null,
  counterparty_acct text not null,
  unique (run_id, seq)
);

create table matches (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references recon_runs (id) on delete cascade,
  method text not null check (method in ('whole', 'split', 'subset', 'multi', 'manual')),
  created_by uuid references auth.users (id),
  created_by_email text,
  created_at timestamptz not null default now()
);
create index on matches (run_id);

create table match_items (
  id bigint generated always as identity primary key,
  match_id uuid not null references matches (id) on delete cascade,
  run_id uuid not null references recon_runs (id) on delete cascade,
  voucher_id uuid not null references vouchers (id) on delete cascade,
  bank_txn_id uuid not null references bank_txns (id) on delete cascade,
  job_ref text,
  amount numeric(14, 2) not null
);
create index on match_items (match_id);
create index on match_items (voucher_id);
-- a withdrawal belongs to at most one match (several items of one multi-match may share it)
create unique index match_items_one_match_per_txn on match_items (run_id, bank_txn_id, voucher_id);
create or replace function check_txn_single_match() returns trigger language plpgsql as $$
begin
  if exists (select 1 from match_items where bank_txn_id = new.bank_txn_id and match_id <> new.match_id) then
    raise exception 'bank txn already matched' using errcode = 'unique_violation';
  end if;
  return new;
end $$;
create trigger match_items_txn_single before insert on match_items for each row execute function check_txn_single_match();

-- Row level security: invited (authenticated) users only. Sign-ups are disabled in the dashboard.
do $$
declare t text;
begin
  foreach t in array array['recon_runs', 'source_files', 'vouchers', 'voucher_lines', 'bank_txns', 'matches', 'match_items'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy "authenticated full access" on %I for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;

insert into storage.buckets (id, name, public) values ('sources', 'sources', false) on conflict do nothing;
create policy "authenticated read sources" on storage.objects for select to authenticated using (bucket_id = 'sources');
create policy "authenticated upload sources" on storage.objects for insert to authenticated with check (bucket_id = 'sources');
