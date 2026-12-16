import { test, expect } from 'vitest';
import { pickCarryOver, type StoredVoucher } from '@/lib/db/carry';

const sv = (docNo: string, status: StoredVoucher['status'], clearedInRunId: string | null, carriedFromPeriod?: string): StoredVoucher => ({
  id: `id-${docNo}`, runId: 'run-05', period: '2026-05', status, clearedInRunId, carriedFromPeriod,
  voucher: { key: `DEM:${docNo}`, book: 'DEM', docNo, docDate: '2026-05-29', ksAmount: 90250, lines: [] },
});

test('carries uncleared outstanding and missing vouchers, keeping the original period', () => {
  const out = pickCarryOver([sv('A', 'outstanding', null), sv('B', 'missing', null, '2026-04'), sv('C', 'outstanding', 'run-06'), sv('D', 'matched', null), sv('E', 'ambiguous', null)]);
  expect(out.map((v) => [v.docNo, v.carriedFromRunId, v.carriedFromPeriod, v.carriedFromVoucherId])).toEqual([
    ['A', 'run-05', '2026-05', 'id-A'],
    ['B', 'run-05', '2026-04', 'id-B'],
  ]);
});

test('re-running a month still carries vouchers cleared by an earlier run of that same month', () => {
  const out = pickCarryOver([sv('A', 'outstanding', 'run-06-first'), sv('C', 'outstanding', 'run-07')], new Set(['run-06-first']));
  expect(out.map((v) => v.docNo)).toEqual(['A']);
});
