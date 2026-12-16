import { formatBaht } from '../money';
import type { BankTxn, Match, MatchItem, ReconcileResult, Voucher, VoucherStatus } from '../types';
import { periodEndOf, unmatchedStatus } from './engine';

export interface ManualState { period: string; vouchers: Voucher[]; txns: BankTxn[]; result: ReconcileResult }

/** Pair the picked vouchers with the picked withdrawals; the totals must be equal. Throws a Thai message otherwise. */
export function applyManualMatch(state: ManualState, pick: { voucherKeys: string[]; bankSeqs: number[] }, createdBy?: string): ReconcileResult {
  const { result } = state;
  if (!pick.voucherKeys.length || !pick.bankSeqs.length) throw new Error('เลือกใบสำคัญและรายการถอนอย่างน้อยฝั่งละ 1 รายการ');
  const used = new Set(result.matches.flatMap((m) => m.items.map((i) => i.bankSeq)));
  const vs = pick.voucherKeys.map((k) => {
    const v = state.vouchers.find((x) => x.key === k);
    if (!v) throw new Error(`ไม่พบใบ ${k}`);
    if (result.status[k] === 'matched') throw new Error(`ใบ ${k} ถูกจับคู่แล้ว`);
    return v;
  });
  const ts = pick.bankSeqs.map((s) => {
    const t = state.txns.find((x) => x.seq === s && x.direction === 'out');
    if (!t) throw new Error(`ไม่พบรายการถอน #${s}`);
    if (used.has(s)) throw new Error(`รายการธนาคาร #${s} ถูกจับคู่แล้ว`);
    return t;
  });
  const gap = vs.reduce((a, v) => a + v.ksAmount, 0) - ts.reduce((a, t) => a + t.amount, 0);
  if (gap !== 0) throw new Error(`ส่วนต่างต้องเป็น 0.00 (ตอนนี้ ${formatBaht(gap)})`);

  // allocate voucher amounts over the withdrawals in order: one item per (voucher, txn) overlap
  const items: MatchItem[] = [];
  let ti = 0;
  let left = ts[0].amount;
  for (const v of vs) {
    let need = v.ksAmount;
    while (need > 0) {
      const take = Math.min(need, left);
      items.push({ voucherKey: v.key, jobRef: null, bankSeq: ts[ti].seq, amount: take });
      need -= take;
      left -= take;
      if (left === 0 && ti < ts.length - 1) left = ts[++ti].amount;
    }
  }
  const match: Match = { method: 'manual', items, ...(createdBy ? { createdBy } : {}) };
  return recompute(state, [...result.matches, match]);
}

/** Drop match number `index` and put its vouchers and withdrawals back as unmatched. */
export function removeMatch(state: ManualState, index: number): ReconcileResult {
  if (!state.result.matches[index]) throw new Error('ไม่พบคู่ที่จะยกเลิก');
  return recompute(state, state.result.matches.filter((_, i) => i !== index));
}

function recompute(state: ManualState, matches: Match[]): ReconcileResult {
  const periodEnd = periodEndOf(state.period);
  const matched = new Set(matches.flatMap((m) => m.items.map((i) => i.voucherKey)));
  const used = new Set(matches.flatMap((m) => m.items.map((i) => i.bankSeq)));
  const status: Record<string, VoucherStatus> = {};
  const ambiguousCandidates: Record<string, number[][]> = {};
  for (const v of state.vouchers) {
    const amb = state.result.ambiguousCandidates[v.key];
    if (matched.has(v.key)) status[v.key] = 'matched';
    else if (amb) { status[v.key] = 'ambiguous'; ambiguousCandidates[v.key] = amb; }
    else status[v.key] = unmatchedStatus(v.docDate, periodEnd);
  }
  return {
    matches,
    status,
    ambiguousCandidates,
    depositHits: state.result.depositHits,
    unmatchedBankSeqs: state.txns.filter((t) => t.direction === 'out' && !used.has(t.seq)).map((t) => t.seq),
  };
}
