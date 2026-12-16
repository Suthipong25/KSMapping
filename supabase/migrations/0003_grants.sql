-- Newer Supabase projects don't auto-grant tables created in SQL to the API roles.
-- Signed-in users (role authenticated) need table rights; RLS policies in 0001 still decide which rows.
-- anon gets nothing: every page and API requires a sign-in.
grant usage on schema public to authenticated;
grant select, insert, update, delete on recon_runs, source_files, vouchers, voucher_lines, bank_txns, matches, match_items to authenticated;
grant select on run_counts to authenticated;
grant usage, select on all sequences in schema public to authenticated;
