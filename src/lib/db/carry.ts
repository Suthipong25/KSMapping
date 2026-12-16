import type { Voucher, VoucherStatus } from '../types';

export interface StoredVoucher { id: string; runId: string; period: string; status: VoucherStatus; clearedInRunId: string | null; carriedFromPeriod?: string; voucher: Voucher }

/**
 * Vouchers from the previous period's run that are still open (outstanding/missing, not cleared later).
 * `sameMonthRuns`: earlier runs of the month being reconciled now — a clearing by them does not count, the new run replaces them.
 */
export function pickCarryOver(prev: StoredVoucher[], sameMonthRuns: Set<string> = new Set()): Voucher[] {
  return prev
    .filter((s) => (s.status === 'outstanding' || s.status === 'missing') && (!s.clearedInRunId || sameMonthRuns.has(s.clearedInRunId)))
    .map((s) => ({ ...s.voucher, carriedFromRunId: s.runId, carriedFromPeriod: s.carriedFromPeriod ?? s.period, carriedFromVoucherId: s.id }));
}
