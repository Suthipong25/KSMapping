import { test, expect } from 'vitest';
import { applyManualMatch, removeMatch, type ManualState } from '@/lib/match/manual';
import { V, T } from './fixtures';

const base = (): ManualState => ({
  period: '2026-06',
  vouchers: [V('BL:B1', '2026-06-10', 100000), V('BL:B2', '2026-06-10', 50000), V('DEM:M', '2026-06-29', 90250)],
  txns: [T(1, '2026-06-10', 150000), T(2, '2026-06-11', 90250), T(3, '2026-06-12', 7000)],
  result: {
    matches: [{ method: 'whole', items: [{ voucherKey: 'DEM:M', jobRef: null, bankSeq: 2, amount: 90250 }] }],
    status: { 'BL:B1': 'missing', 'BL:B2': 'ambiguous', 'DEM:M': 'matched' },
    ambiguousCandidates: { 'BL:B2': [[3]] }, depositHits: {}, unmatchedBankSeqs: [1, 3],
  },
});

test('two vouchers to one transfer with zero difference', () => {
  const r = applyManualMatch(base(), { voucherKeys: ['BL:B1', 'BL:B2'], bankSeqs: [1] }, 'a@b.co');
  expect(r.matches.at(-1)).toEqual({ method: 'manual', createdBy: 'a@b.co', items: [
    { voucherKey: 'BL:B1', jobRef: null, bankSeq: 1, amount: 100000 },
    { voucherKey: 'BL:B2', jobRef: null, bankSeq: 1, amount: 50000 },
  ] });
  expect(r.status['BL:B1']).toBe('matched');
  expect(r.status['BL:B2']).toBe('matched');
  expect(r.ambiguousCandidates['BL:B2']).toBeUndefined();
  expect(r.unmatchedBankSeqs).toEqual([3]);
});

test('non-zero difference is refused', () => {
  expect(() => applyManualMatch(base(), { voucherKeys: ['BL:B1'], bankSeqs: [1] })).toThrow('ส่วนต่างต้องเป็น 0.00');
});

test('a transfer already in a match is refused', () => {
  expect(() => applyManualMatch(base(), { voucherKeys: ['BL:B1'], bankSeqs: [2] })).toThrow('รายการธนาคาร #2 ถูกจับคู่แล้ว');
});

test('a voucher already matched is refused', () => {
  expect(() => applyManualMatch(base(), { voucherKeys: ['DEM:M'], bankSeqs: [3] })).toThrow('ใบ DEM:M ถูกจับคู่แล้ว');
});

test('unmatch frees the transfer and recomputes status (outstanding near month end)', () => {
  const r = removeMatch(base(), 0);
  expect(r.matches).toHaveLength(0);
  expect(r.status['DEM:M']).toBe('outstanding');
  expect(r.unmatchedBankSeqs).toEqual([1, 2, 3]);
});

test('unmatch then rematch keeps statuses consistent', () => {
  const s = base();
  const freed = { ...s, result: removeMatch(s, 0) };
  const again = applyManualMatch(freed, { voucherKeys: ['DEM:M'], bankSeqs: [2] });
  expect(again.status['DEM:M']).toBe('matched');
  expect(again.unmatchedBankSeqs).toEqual([1, 3]);
});
