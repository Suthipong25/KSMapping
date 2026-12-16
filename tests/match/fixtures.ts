import type { BankTxn, Voucher, Book, ReconcileResult } from '@/lib/types';
let seq = 0;
export const V = (key: string, docDate: string, ksAmount: number, lines: Voucher['lines'] = []): Voucher => {
  const [book, docNo] = key.split(':') as [Book, string];
  return { key, book, docNo, docDate, ksAmount, lines };
};
export const T = (s: number, date: string, amount: number, counterparty = 'KBANK', time = '09:00:00', direction: 'out' | 'in' = 'out'): BankTxn =>
  ({ seq: s ?? ++seq, date, time, amount, direction, balance: 0, code: 'TW', counterparty, counterpartyAcct: '' });
export const statusOf = (r: ReconcileResult, k: string) => r.status[k];
export const matchedCount = (r: ReconcileResult) => Object.values(r.status).filter((s) => s === 'matched').length;
export const matchOf = (r: ReconcileResult, k: string) => r.matches.find((m) => m.items.some((i) => i.voucherKey === k));
