import { describe, test, expect, beforeAll } from 'vitest';
import { reconcile, DEFAULT_PAYEE_HINTS } from '@/lib/match/engine';
import { jobParts } from '@/lib/match/jobs';
import { parseLedgerCsv } from '@/lib/parse/ledger';
import { parseStatementPdf } from '@/lib/parse/statement';
import type { ReconcileResult, Voucher, Statement } from '@/lib/types';
import { hasFixtures, read } from '../helpers';
import { V, T, statusOf, matchedCount, matchOf } from './fixtures';

const opts = { maxWindowDays: 7, periodEnd: '2026-06-30', payeeHints: DEFAULT_PAYEE_HINTS };

test('whole: same-day txn beats the one a day earlier', () => {
  const r = reconcile([V('TAX:A', '2026-06-02', 7622700)],
    [T(1, '2026-06-01', 7622700, 'THE CUSTOMS D'), T(2, '2026-06-02', 7622700, 'THE CUSTOMS D')], opts);
  expect(r.matches).toEqual([{ method: 'whole', items: [{ voucherKey: 'TAX:A', jobRef: null, bankSeq: 2, amount: 7622700 }] }]);
  expect(r.unmatchedBankSeqs).toEqual([1]);
});

test('payee forbid: SHIPPING never matches a customs payment', () => {
  const r = reconcile([V('SHIPPING:S', '2026-06-02', 500000)], [T(1, '2026-06-02', 500000, 'THE CUSTOMS D')], opts);
  expect(r.matches).toHaveLength(0);
});

test('payee require: TAX only matches a customs payment', () => {
  const r = reconcile([V('TAX:A', '2026-06-02', 500000)], [T(1, '2026-06-02', 500000, 'KBANK')], opts);
  expect(r.matches).toHaveLength(0);
});

test('tie-break: equal counts pair by doc order and time order', () => {
  const r = reconcile([V('SHIPPING:SH2', '2026-06-02', 500000), V('SHIPPING:SH1', '2026-06-02', 500000)],
    [T(1, '2026-06-02', 500000, 'KBANK', '10:00:00'), T(2, '2026-06-02', 500000, 'KBANK', '09:00:00')], opts);
  expect(matchOf(r, 'SHIPPING:SH1')!.items[0].bankSeq).toBe(2);
  expect(matchOf(r, 'SHIPPING:SH2')!.items[0].bankSeq).toBe(1);
});

test('ambiguity: one voucher, two equal txns same day', () => {
  const r = reconcile([V('SHIPPING:S', '2026-06-02', 500000)],
    [T(1, '2026-06-02', 500000), T(2, '2026-06-02', 500000, 'KBANK', '10:00:00')], opts);
  expect(statusOf(r, 'SHIPPING:S')).toBe('ambiguous');
  expect(r.ambiguousCandidates['SHIPPING:S']).toEqual([[1], [2]]);
});

const line = (accountCode: string, description: string, debit: number, credit = 0) => ({ accountCode, accountName: '', description, debit, credit });

test('split: all job parts found → one split match', () => {
  const v = V('DO:D', '2026-06-02', 1000000, [line('1152-001', 'DO SHSI26050001', 600000), line('5100-01', 'DO SI26050002', 400000)]);
  const r = reconcile([v], [T(1, '2026-06-02', 600000), T(2, '2026-06-02', 400000)], opts);
  expect(matchOf(r, 'DO:D')!.method).toBe('split');
  expect(matchOf(r, 'DO:D')!.items.map((i) => i.jobRef)).toEqual(['SHSI26050001', 'SI26050002']);
});

test('split release: one part missing → nothing matched, txn stays free', () => {
  const v = V('DO:D', '2026-06-02', 1000000, [line('1152-001', 'DO SHSI26050001', 600000), line('5100-01', 'DO SI26050002', 400000)]);
  const r = reconcile([v], [T(1, '2026-06-02', 600000)], opts);
  expect(r.matches).toHaveLength(0);
  expect(r.unmatchedBankSeqs).toEqual([1]);
});

test('multi: two vouchers same book same day paid by one transfer', () => {
  const r = reconcile([V('TAX:P7', '2026-06-16', 3803800), V('TAX:P9', '2026-06-16', 16798500)],
    [T(1, '2026-06-16', 20602300, 'THE CUSTOMS DEPARTMENT')], opts);
  const m = matchOf(r, 'TAX:P7')!;
  expect(m.method).toBe('multi');
  expect(m.items.map((i) => [i.voucherKey, i.bankSeq, i.amount])).toEqual([['TAX:P7', 1, 3803800], ['TAX:P9', 1, 16798500]]);
});

test('subset: several transfers add up to one voucher', () => {
  // like DD690602003: one VAT line cites two jobs, so job parts don't equal the transfers
  const jobs = [line('1152-001', 'DO SHSI26050138', 700000), line('1152-001', 'DO SHSI26050172', 680000), line('5100-01', 'DO SHSI26050171', 390100),
    line('5100-01', 'DO SI26030026', 608737), line('2121-01', 'DO SHSI26050171 SI26030026', 27583)];
  const r = reconcile([V('DO:D', '2026-06-02', 2406420, jobs)],
    [T(1, '2026-06-02', 417683), T(2, '2026-06-02', 700000), T(3, '2026-06-02', 680000), T(4, '2026-06-02', 608737), T(5, '2026-06-02', 5000)], opts);
  const m = matchOf(r, 'DO:D')!;
  expect(m.method).toBe('subset');
  expect(m.items.map((i) => i.bankSeq).sort()).toEqual([1, 2, 3, 4]);
});

test('unmatched statuses: outstanding near month end, missing; same-amount deposit is info only', () => {
  const r = reconcile([V('BL:B', '2026-06-10', 58069476), V('DEM:M', '2026-06-29', 90250), V('DO:X', '2026-06-05', 12345)],
    [T(1, '2026-06-09', 58069476, 'KBANK', '19:15:21', 'in')], opts);
  expect(statusOf(r, 'BL:B')).toBe('missing');
  expect(r.depositHits['BL:B']).toBe(1);
  expect(statusOf(r, 'DEM:M')).toBe('outstanding');
  expect(statusOf(r, 'DO:X')).toBe('missing');
});

test('batch: consecutive withdrawals adding up to the voucher (jobs combined per payee)', () => {
  const lines = [5000, 5000, 2000, 3000].map((a, k) => line('1152-55', `SHIPPING SHSI2606000${k}`, a * 100));
  const r = reconcile([V('SHIPPING:S', '2026-06-12', 1500000, lines)],
    [T(1, '2026-06-12', 300000, 'KBANK', '10:10:00'), T(2, '2026-06-12', 1200000, 'LHBANK', '10:11:00'), T(3, '2026-06-12', 500000, 'KBANK', '10:12:00')], opts);
  expect(matchOf(r, 'SHIPPING:S')!.items.map((i) => i.bankSeq)).toEqual([1, 2]);
});

test('a single-job voucher is not paid by a pile of small transfers', () => {
  const r = reconcile([V('SHIPPING:S', '2026-06-19', 1500000, [line('1152-55', 'SHIPPING SHSI26060001', 1500000)])],
    [T(1, '2026-06-19', 63500), T(2, '2026-06-19', 460000), T(3, '2026-06-19', 28000), T(4, '2026-06-19', 608600), T(5, '2026-06-19', 339900)], opts);
  expect(r.matches).toHaveLength(0);
});

test('short-form job list counts as several jobs', () => {
  expect(jobParts(V('DO:D', '2026-06-12', 100, [line('2121-01', 'DO SHSI26060033,41,43,42', 100)]))[0].jobRef).toBeNull();
});

test('carried voucher ignores the window and takes the earliest later txn', () => {
  const v = { ...V('DEM:M', '2026-05-29', 90250), carriedFromRunId: 'r1' };
  const r = reconcile([v], [T(1, '2026-06-20', 90250), T(2, '2026-06-25', 90250)], opts);
  expect(matchOf(r, 'DEM:M')!.items[0].bankSeq).toBe(1);
});

describe.skipIf(!hasFixtures)('June 2569 real data', () => {
  let r: ReconcileResult;
  let all: Voucher[];
  let st: Statement;
  beforeAll(async () => {
    all = ['TAX', 'SHIPPING', 'DO', 'BL', 'DEM'].flatMap((b) => parseLedgerCsv(read(`${b}.csv`), b).vouchers).filter((v) => v.ksAmount > 0);
    st = await parseStatementPdf(read('statement.pdf'));
    r = reconcile(all, st.txns, opts);
    const counts: Record<string, number> = {};
    for (const [k, s] of Object.entries(r.status)) counts[`${k.split(':')[0]}/${s}`] = (counts[`${k.split(':')[0]}/${s}`] ?? 0) + 1;
    const methods: Record<string, number> = {};
    for (const m of r.matches) methods[m.method] = (methods[m.method] ?? 0) + 1;
    console.log(JSON.stringify({ counts, methods }));
  });

  test('DD690602003 job parts (2121-01 line cites two refs → null group)', () => {
    const v = all.find((v) => v.key === 'DO:DD690602003')!;
    expect(Object.fromEntries(jobParts(v).map((p) => [p.jobRef ?? 'null', p.amount])))
      .toEqual({ SHSI26050138: 700000, SHSI26050172: 680000, SHSI26050171: 390100, SI26030026: 608737, null: 27583 });
  });

  test('known cases', () => {
    expect(statusOf(r, 'TAX:PT690529001')).toBe('matched');
    expect(r.matches.filter((m) => m.method === 'split').length).toBeGreaterThan(0);
    const dd = matchOf(r, 'DO:DD690602003')!;
    expect(dd.method).toBe('subset');
    expect(dd.items.map((i) => i.amount).sort((a, b) => a - b)).toEqual([417683, 608737, 680000, 700000]);
    const tax = matchOf(r, 'TAX:PT690615007')!;
    expect(tax.method).toBe('multi');
    expect(new Set(tax.items.map((i) => i.bankSeq)).size).toBe(1);
    // BL690610002: the same amount came IN the evening before from the company's own KBANK (top-up), not a reversal
    expect(r.depositHits['BL:BL690610002']).toBeDefined();
    // DEM 902.50 x3 were paid together: one 2,707.50 transfer on 29/06
    const dem = matchOf(r, 'DEM:DM690629001')!;
    expect(dem.method).toBe('multi');
    expect(dem.items.map((i) => i.voucherKey).sort()).toEqual(['DEM:DM690629001', 'DEM:DM690629002', 'DEM:DM690629003']);
    expect(statusOf(r, 'TAX:PT690629005')).toBe('outstanding');
    expect(matchedCount(r)).toBeGreaterThanOrEqual(155);
  });

  test('invariants: each txn used once, per-voucher totals exact', () => {
    const seqs = r.matches.flatMap((m) => [...new Set(m.items.map((i) => i.bankSeq))]);
    expect(new Set(seqs).size).toBe(seqs.length);
    const byKey = new Map(all.map((v) => [v.key, v]));
    for (const m of r.matches)
      for (const key of new Set(m.items.map((i) => i.voucherKey)))
        expect(m.items.filter((i) => i.voucherKey === key).reduce((s, i) => s + i.amount, 0)).toBe(byKey.get(key)!.ksAmount);
    expect(Object.keys(r.status)).toHaveLength(176);
  });
});
