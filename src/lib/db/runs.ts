import { createHash, randomUUID } from 'node:crypto';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { toSatang } from '../money';
import type { BankTxn, Book, Match, ReconcileResult, Statement, Voucher, VoucherStatus } from '../types';
import { pickCarryOver, type StoredVoucher } from './carry';
import { DbError, fetchAll } from './fetch-all';
import { storageKey } from './storage-key';

export interface RunRow { id: string; period: string; createdAt: string; matched: number; total: number }
export interface RunState { run: { id: string; period: string; windowDays: number }; vouchers: Voucher[]; txns: BankTxn[]; result: ReconcileResult }
export interface UploadFile { kind: Book | 'GL' | 'STATEMENT'; name: string; bytes: Uint8Array }

const baht = (satang: number) => satang / 100;
const sat = (n: number | string) => toSatang(String(n));
/** Unwraps a Supabase response; `R` is the row shape we selected (no generated DB types). */
const check = <R = unknown>({ data, error }: { data: unknown; error: { message: string; code?: string } | null }): R => {
  if (error) throw new DbError(error.message, error.code);
  return data as R;
};
interface LineDb { id: number; account_code: string; account_name: string; description: string; debit: number; credit: number }
interface VoucherDb {
  id: string; run_id: string; book: Book; doc_no: string; doc_date: string; ks_amount: number; status: VoucherStatus;
  ambiguous_candidates: number[][] | null; deposit_hit_seq: number | null; carried_from_voucher_id: string | null; carried_from_period: string | null;
  cleared_in_run_id: string | null; voucher_lines?: LineDb[];
}
interface TxnDb { id: string; seq: number; txn_date: string; txn_time: string; amount: number; direction: 'out' | 'in'; balance: number; code: string; counterparty: string; counterparty_acct: string }
interface MatchDb { id: string; method: Match['method']; created_by_email: string | null; match_items: { voucher_id: string; bank_txn_id: string; job_ref: string | null; amount: number }[] }
interface RunDb { id: string; period: string; created_at: string; date_window_days: number }

export async function listRuns(sb: SupabaseClient): Promise<RunRow[]> {
  const runs = await fetchAll<RunDb>((from, to) => sb.from('recon_runs').select('id, period, created_at')
    .order('period', { ascending: false }).order('created_at', { ascending: false }).order('id').range(from, to));
  const counts = await fetchAll<{ run_id: string; total: number; matched: number }>((from, to) => sb.from('run_counts').select('*').order('run_id').range(from, to));
  const byRun = new Map(counts.map((c) => [c.run_id, c]));
  return runs.map((r) => ({ id: r.id, period: r.period, createdAt: r.created_at, total: byRun.get(r.id)?.total ?? 0, matched: byRun.get(r.id)?.matched ?? 0 }));
}

/** Open vouchers of the latest run of the month before `period`. */
export async function loadCarryOver(sb: SupabaseClient, period: string): Promise<Voucher[]> {
  const [y, m] = period.split('-').map(Number);
  const prevPeriod = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
  const prev = check<{ id: string }[]>(await sb.from('recon_runs').select('id').eq('period', prevPeriod).order('created_at', { ascending: false }).limit(1));
  if (!prev.length) return [];
  const rows = await fetchAll<VoucherDb>((from, to) => sb.from('vouchers').select('*, voucher_lines(*)').eq('run_id', prev[0].id).in('status', ['outstanding', 'missing']).order('id').range(from, to));
  const same = check<{ id: string }[]>(await sb.from('recon_runs').select('id').eq('period', period));
  const stored: StoredVoucher[] = rows.map((r) => ({
    id: r.id, runId: prev[0].id, period: prevPeriod, status: r.status, clearedInRunId: r.cleared_in_run_id, carriedFromPeriod: r.carried_from_period ?? undefined, voucher: toVoucher(r),
  }));
  return pickCarryOver(stored, new Set(same.map((r) => r.id)));
}

export async function saveRun(sb: SupabaseClient, user: User, input: { period: string; windowDays: number; files: UploadFile[]; vouchers: Voucher[]; statement: Statement; result: ReconcileResult }): Promise<string> {
  const run = check<{ id: string }>(await sb.from('recon_runs').insert({ period: input.period, bank_account: input.statement.account, date_window_days: input.windowDays, created_by: user.id }).select('id').single());
  try {
    for (const f of input.files) {
      const path = storageKey(run.id, f.kind);
      check(await sb.storage.from('sources').upload(path, f.bytes, { contentType: f.kind === 'STATEMENT' ? 'application/pdf' : 'text/csv' }));
      check(await sb.from('source_files').insert({ run_id: run.id, kind: f.kind, file_name: f.name, storage_path: path, sha256: createHash('sha256').update(f.bytes).digest('hex') }));
    }
    const txnRows = check<{ id: string; seq: number }[]>(await sb.from('bank_txns').insert(input.statement.txns.map((t) => ({
      run_id: run.id, seq: t.seq, txn_date: t.date, txn_time: t.time, amount: baht(t.amount), direction: t.direction, balance: baht(t.balance), code: t.code, counterparty: t.counterparty, counterparty_acct: t.counterpartyAcct,
    }))).select('id, seq'));
    const pay = input.vouchers.filter((v) => v.ksAmount > 0);
    const vRows = check<{ id: string; book: Book; doc_no: string }[]>(await sb.from('vouchers').insert(pay.map((v) => ({
      run_id: run.id, book: v.book, doc_no: v.docNo, doc_date: v.docDate, ks_amount: baht(v.ksAmount), status: input.result.status[v.key],
      ambiguous_candidates: input.result.ambiguousCandidates[v.key] ?? null, deposit_hit_seq: input.result.depositHits[v.key] ?? null,
      carried_from_voucher_id: v.carriedFromVoucherId ?? null, carried_from_period: v.carriedFromPeriod ?? null,
    }))).select('id, book, doc_no'));
    const vid = new Map(vRows.map((r) => [`${r.book}:${r.doc_no}`, r.id]));
    const lines = pay.flatMap((v) => v.lines.map((l) => ({ voucher_id: vid.get(v.key), account_code: l.accountCode, account_name: l.accountName, description: l.description, debit: baht(l.debit), credit: baht(l.credit) })));
    for (let i = 0; i < lines.length; i += 500) check(await sb.from('voucher_lines').insert(lines.slice(i, i + 500)));
    await insertMatches(sb, run.id, { vid, tid: new Map(txnRows.map((r) => [r.seq, r.id])) }, input.result.matches, null);
    await clearCarried(sb, run.id, pay, input.result);
    return run.id;
  } catch (e) {
    await sb.from('recon_runs').delete().eq('id', run.id); // cascade: no half-saved run
    throw e;
  }
}

export async function loadRun(sb: SupabaseClient, runId: string): Promise<RunState & { ids: Ids }> {
  const run = check<RunDb>(await sb.from('recon_runs').select('*').eq('id', runId).single());
  // no voucher_lines: nothing downstream of a saved run reads them
  const vRows = await fetchAll<VoucherDb>((from, to) => sb.from('vouchers').select('*').eq('run_id', runId).order('doc_date').order('doc_no').order('id').range(from, to));
  const tRows = await fetchAll<TxnDb>((from, to) => sb.from('bank_txns').select('*').eq('run_id', runId).order('seq').range(from, to));
  const mRows = await fetchAll<MatchDb>((from, to) => sb.from('matches').select('id, method, created_by_email, match_items(voucher_id, bank_txn_id, job_ref, amount)').eq('run_id', runId).order('created_at').order('id').range(from, to));
  const keyOf = new Map(vRows.map((r) => [r.id, `${r.book}:${r.doc_no}`]));
  const seqOf = new Map(tRows.map((r) => [r.id, r.seq]));
  const vouchers = vRows.map(toVoucher);
  const txns: BankTxn[] = tRows.map((r) => ({
    seq: r.seq, date: r.txn_date, time: r.txn_time, amount: sat(r.amount), direction: r.direction, balance: sat(r.balance), code: r.code, counterparty: r.counterparty, counterpartyAcct: r.counterparty_acct,
  }));
  const matches: (Match & { id: string })[] = mRows.map((m) => ({
    id: m.id, method: m.method, createdBy: m.created_by_email ?? undefined,
    items: m.match_items.map((i) => ({ voucherKey: keyOf.get(i.voucher_id)!, jobRef: i.job_ref, bankSeq: seqOf.get(i.bank_txn_id)!, amount: sat(i.amount) })),
  }));
  const used = new Set(matches.flatMap((m) => m.items.map((i) => i.bankSeq)));
  const result: ReconcileResult = {
    matches,
    status: Object.fromEntries(vRows.map((r) => [`${r.book}:${r.doc_no}`, r.status as VoucherStatus])),
    ambiguousCandidates: Object.fromEntries(vRows.filter((r) => r.ambiguous_candidates).map((r) => [`${r.book}:${r.doc_no}`, r.ambiguous_candidates!])),
    depositHits: Object.fromEntries(vRows.filter((r) => r.deposit_hit_seq).map((r) => [`${r.book}:${r.doc_no}`, r.deposit_hit_seq!])),
    unmatchedBankSeqs: txns.filter((t) => t.direction === 'out' && !used.has(t.seq)).map((t) => t.seq),
  };
  return {
    run: { id: run.id, period: run.period, windowDays: run.date_window_days },
    vouchers, txns, result,
    ids: { vid: new Map(vRows.map((r) => [`${r.book}:${r.doc_no}`, r.id])), tid: new Map(tRows.map((r) => [r.seq, r.id])) },
  };
}

interface Ids { vid: Map<string, string>; tid: Map<number, string> }

/** Persist a manual change: delete dropped matches, insert new ones, update vouchers whose status changed. */
export async function saveResult(sb: SupabaseClient, state: RunState & { ids: Ids }, next: ReconcileResult, user: User): Promise<void> {
  const prev = state.result.matches as (Match & { id?: string })[];
  const kept = new Set((next.matches as (Match & { id?: string })[]).map((m) => m.id).filter(Boolean));
  const dropped = prev.map((m) => m.id).filter((id): id is string => Boolean(id) && !kept.has(id));
  if (dropped.length) check(await sb.from('matches').delete().in('id', dropped));
  await insertMatches(sb, state.run.id, state.ids, (next.matches as (Match & { id?: string })[]).filter((m) => !m.id), user);
  const changed = state.vouchers.filter((v) => state.result.status[v.key] !== next.status[v.key] || !state.result.ambiguousCandidates[v.key] !== !next.ambiguousCandidates[v.key]);
  for (const v of changed) {
    check(await sb.from('vouchers').update({ status: next.status[v.key], ambiguous_candidates: next.ambiguousCandidates[v.key] ?? null }).eq('id', state.ids.vid.get(v.key)!));
  }
  await clearCarried(sb, state.run.id, changed, next);
}

async function insertMatches(sb: SupabaseClient, runId: string, ids: Ids, matches: Match[], user: User | null) {
  if (!matches.length) return;
  const rows = matches.map((m) => ({ id: randomUUID(), run_id: runId, method: m.method, created_by: m.method === 'manual' ? user?.id ?? null : null, created_by_email: m.createdBy ?? null }));
  check(await sb.from('matches').insert(rows));
  const items = matches.flatMap((m, k) => m.items.map((i) => ({ match_id: rows[k].id, run_id: runId, voucher_id: ids.vid.get(i.voucherKey), bank_txn_id: ids.tid.get(i.bankSeq), job_ref: i.jobRef, amount: baht(i.amount) })));
  check(await sb.from('match_items').insert(items));
}

/** A carried voucher matched in this run clears the original in its own run (and un-clears when unmatched). */
async function clearCarried(sb: SupabaseClient, runId: string, vouchers: Voucher[], result: ReconcileResult) {
  for (const v of vouchers.filter((x) => x.carriedFromVoucherId)) {
    check(await sb.from('vouchers').update({ cleared_in_run_id: result.status[v.key] === 'matched' ? runId : null }).eq('id', v.carriedFromVoucherId!));
  }
}

function toVoucher(r: VoucherDb): Voucher {
  return {
    key: `${r.book}:${r.doc_no}`, book: r.book, docNo: r.doc_no, docDate: r.doc_date, ksAmount: sat(r.ks_amount),
    lines: [...(r.voucher_lines ?? [])].sort((a, b) => a.id - b.id).map((l) => ({ accountCode: l.account_code, accountName: l.account_name, description: l.description, debit: sat(l.debit), credit: sat(l.credit) })),
    ...(r.carried_from_voucher_id ? { carriedFromVoucherId: r.carried_from_voucher_id, carriedFromPeriod: r.carried_from_period ?? undefined } : {}),
  };
}
