import type { BankTxn, Match, MatchItem, PayeeHint, ReconcileOptions, ReconcileResult, Voucher, VoucherStatus } from '../types';
import { jobParts } from './jobs';
import { findSubsets } from './subset';

export const DEFAULT_PAYEE_HINTS: PayeeHint[] = [
  { book: 'TAX', counterpartyIncludes: 'CUSTOMS', mode: 'require' },
  ...(['SHIPPING', 'DO', 'BL', 'DEM'] as const).map((book) => ({ book, counterpartyIncludes: 'CUSTOMS', mode: 'forbid' as const })),
];

const MAX_BANK_SUBSET = 6;
const SUBSET_POOL = 30;
const MAX_MULTI = 4;
const DEPOSIT_WINDOW = 7;
const OUTSTANDING_DAYS = 7;

const day = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000;
const diff = (a: string, b: string) => day(a) - day(b);

/** Status of a voucher with no match: paid after the cut-off (outstanding) or simply not found (missing). */
export const unmatchedStatus = (docDate: string, periodEnd: string) => (diff(periodEnd, docDate) < OUTSTANDING_DAYS ? 'outstanding' : 'missing');

/** Last day of a YYYY-MM period, ISO. */
export const periodEndOf = (period: string) => {
  const [y, m] = period.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};
const byTime = (a: BankTxn, b: BankTxn) => (a.date + a.time).localeCompare(b.date + b.time) || a.seq - b.seq;

/**
 * Most transfers a voucher can plausibly be paid with: jobs may be combined into one transfer but a job is
 * rarely split across transfers (allow one extra). Lines citing no/several jobs (null group) allow 2 more.
 */
function maxTransfers(v: Voucher): number {
  const parts = jobParts(v);
  return parts.filter((p) => p.jobRef !== null && p.amount > 0).length + 1 + (parts.some((p) => p.jobRef === null) ? 2 : 0);
}

const carried = (v: Voucher) => Boolean(v.carriedFromRunId || v.carriedFromVoucherId);

interface Req { id: number; v: Voucher; jobRef: string | null; amount: number }

export function reconcile(vouchers: Voucher[], txns: BankTxn[], opts: ReconcileOptions): ReconcileResult {
  const pay = vouchers.filter((v) => v.ksAmount > 0).sort((a, b) => a.docDate.localeCompare(b.docDate) || a.docNo.localeCompare(b.docNo));
  const outs = txns.filter((t) => t.direction === 'out').sort(byTime);
  const used = new Set<number>();
  const done = new Set<string>();
  const matches: Match[] = [];
  const ambiguous: Record<string, number[][]> = {};

  const payeeOk = (v: Voucher, t: BankTxn) =>
    opts.payeeHints.every((h) => h.book !== v.book || (h.mode === 'require') === t.counterparty.toUpperCase().includes(h.counterpartyIncludes.toUpperCase()));
  const inWindow = (v: Voucher, t: BankTxn, w: number) => (carried(v) ? t.date >= v.docDate : Math.abs(diff(t.date, v.docDate)) <= w);
  const candidates = (v: Voucher, amount: number, w: number) => {
    const c = outs.filter((t) => !used.has(t.seq) && t.amount === amount && inWindow(v, t, w) && payeeOk(v, t));
    return carried(v) ? c.slice(0, 1) : c; // carried: earliest later txn
  };
  const record = (method: Match['method'], items: MatchItem[]) => {
    matches.push({ method, items });
    for (const i of items) { used.add(i.bankSeq); done.add(i.voucherKey); delete ambiguous[i.voucherKey]; }
  };

  /**
   * 1:1 assignment of requests to txns of equal amount. Requests that share candidates form a group;
   * a group is resolved only when it has as many candidates as requests (paired by doc order ↔ time order).
   */
  const resolve = (reqs: Req[], w: number, last: boolean): Map<number, number> => {
    const cands = new Map(reqs.map((r) => [r.id, candidates(r.v, r.amount, w)]));
    const parent = new Map<number, number>();
    const find = (x: number): number => (parent.get(x) === undefined || parent.get(x) === x ? x : find(parent.get(x)!));
    const owner = new Map<number, number>();
    for (const r of reqs) {
      parent.set(r.id, r.id);
      for (const t of cands.get(r.id)!) {
        const o = owner.get(t.seq);
        if (o === undefined) owner.set(t.seq, r.id);
        else parent.set(find(r.id), find(o));
      }
    }
    const groups = new Map<number, Req[]>();
    for (const r of reqs) if (cands.get(r.id)!.length) groups.set(find(r.id), [...(groups.get(find(r.id)) ?? []), r]);
    const out = new Map<number, number>();
    for (const g of groups.values()) {
      const ts = [...new Map(g.flatMap((r) => cands.get(r.id)!).map((t) => [t.seq, t])).values()].sort(byTime);
      if (ts.length === g.length && g.every((r, k) => cands.get(r.id)!.includes(ts[k]))) g.forEach((r, k) => out.set(r.id, ts[k].seq));
      else if (last) for (const r of g) ambiguous[r.v.key] = cands.get(r.id)!.map((t) => [t.seq]);
    }
    return out;
  };

  let nextId = 0;
  const open = () => pay.filter((v) => !done.has(v.key));

  for (let w = 0; w <= opts.maxWindowDays; w++) {
    const last = w === opts.maxWindowDays;

    // whole: voucher total = one withdrawal
    const whole = open().map((v) => ({ id: nextId++, v, jobRef: null, amount: v.ksAmount }));
    for (const [id, seq] of resolve(whole, w, last)) {
      const r = whole.find((x) => x.id === id)!;
      record('whole', [{ voucherKey: r.v.key, jobRef: null, bankSeq: seq, amount: r.amount }]);
    }

    // split: every job part = one withdrawal, all or nothing per voucher
    const splitReqs: Req[] = [];
    for (const v of open()) {
      const parts = jobParts(v);
      if (parts.length < 2 || parts.some((p) => p.jobRef === null) || parts.reduce((s, p) => s + p.amount, 0) !== v.ksAmount) continue;
      splitReqs.push(...parts.map((p) => ({ id: nextId++, v, jobRef: p.jobRef, amount: p.amount })));
    }
    const got = resolve(splitReqs, w, false);
    for (const v of new Set(splitReqs.map((r) => r.v))) {
      const rs = splitReqs.filter((r) => r.v === v);
      if (rs.every((r) => got.has(r.id))) record('split', rs.map((r) => ({ voucherKey: v.key, jobRef: r.jobRef, bankSeq: got.get(r.id)!, amount: r.amount })));
    }

    // batch: a run of consecutive eligible withdrawals whose sum is the voucher total
    // (SHIPPING-style batches: jobs for one payee are often combined into one transfer)
    for (const v of open()) {
      const pool = outs.filter((t) => !used.has(t.seq) && inWindow(v, t, w) && payeeOk(v, t) && t.amount < v.ksAmount);
      const runs: BankTxn[][] = [];
      for (let i = 0; i < pool.length && runs.length < 2; i++) {
        let sum = 0;
        for (let j = i; j < pool.length && j - i < maxTransfers(v) && sum < v.ksAmount; j++) {
          sum += pool[j].amount;
          if (sum === v.ksAmount && j > i) runs.push(pool.slice(i, j + 1));
        }
      }
      if (runs.length !== 1) continue;
      const free = jobParts(v);
      record('subset', runs[0].map((t) => {
        const k = free.findIndex((p) => p.amount === t.amount);
        const jobRef = k >= 0 ? free.splice(k, 1)[0].jobRef : null;
        return { voucherKey: v.key, jobRef, bankSeq: t.seq, amount: t.amount };
      }));
    }

    // multi: 2..4 vouchers of one book and one date paid by a single withdrawal
    const groups = new Map<string, Voucher[]>();
    for (const v of open()) if (!carried(v)) groups.set(`${v.book}|${v.docDate}`, [...(groups.get(`${v.book}|${v.docDate}`) ?? []), v]);
    for (const g of groups.values()) {
      if (g.length < 2) continue;
      for (const t of outs) {
        if (used.has(t.seq) || !inWindow(g[0], t, w) || !payeeOk(g[0], t)) continue;
        const live = g.filter((v) => !done.has(v.key));
        const sols = findSubsets(live.map((v) => v.ksAmount), t.amount, MAX_MULTI, 2, 2);
        if (sols.length === 1) record('multi', sols[0].map((i) => ({ voucherKey: live[i].key, jobRef: null, bankSeq: t.seq, amount: live[i].ksAmount })));
      }
    }

    // subset: 2..6 withdrawals from docDate..docDate+w add up to the voucher
    for (const v of open()) {
      const pool = outs
        .filter((t) => !used.has(t.seq) && t.amount < v.ksAmount && payeeOk(v, t) && (carried(v) ? t.date >= v.docDate : diff(t.date, v.docDate) >= 0 && diff(t.date, v.docDate) <= w))
        .slice(0, SUBSET_POOL);
      const sols = findSubsets(pool.map((t) => t.amount), v.ksAmount, Math.min(MAX_BANK_SUBSET, maxTransfers(v)), 2, 2);
      if (sols.length === 1) {
        const parts = jobParts(v);
        record('subset', sols[0].map((i) => {
          const t = pool[i];
          const label = parts.filter((p) => p.amount === t.amount);
          return { voucherKey: v.key, jobRef: label.length === 1 ? label[0].jobRef : null, bankSeq: t.seq, amount: t.amount };
        }));
      } else if (sols.length > 1 && last) ambiguous[v.key] = sols.map((s) => s.map((i) => pool[i].seq));
    }
  }

  const status: Record<string, VoucherStatus> = {};
  const depositHits: Record<string, number> = {};
  const ins = txns.filter((t) => t.direction === 'in');
  for (const v of pay) {
    if (done.has(v.key)) status[v.key] = 'matched';
    else if (ambiguous[v.key]?.length) status[v.key] = 'ambiguous';
    else status[v.key] = unmatchedStatus(v.docDate, opts.periodEnd);
    // info only: a deposit of the same amount nearby (often the company topping up from its own account)
    const dep = done.has(v.key) ? undefined : ins.find((t) => t.amount === v.ksAmount && Math.abs(diff(t.date, v.docDate)) <= DEPOSIT_WINDOW);
    if (dep) depositHits[v.key] = dep.seq;
  }
  for (const k of Object.keys(ambiguous)) if (status[k] !== 'ambiguous') delete ambiguous[k];
  return { matches, status, ambiguousCandidates: ambiguous, depositHits, unmatchedBankSeqs: outs.filter((t) => !used.has(t.seq)).map((t) => t.seq).sort((a, b) => a - b) };
}
