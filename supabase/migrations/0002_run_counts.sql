-- Per-run voucher counts for the run list, counted in the database (no row cap, no aggregate setting needed)
create view run_counts with (security_invoker = true) as
  select run_id, count(*)::int as total, count(*) filter (where status = 'matched')::int as matched
  from vouchers
  group by run_id;
