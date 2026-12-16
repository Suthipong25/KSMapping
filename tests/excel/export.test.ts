import { test, expect } from 'vitest';
import ExcelJS from 'exceljs';
import { buildWorkbook, exportFileName } from '@/lib/excel/export';
import type { BankTxn, ReconcileResult, Voucher } from '@/lib/types';

const v = (key: string, docDate: string, ksAmount: number, extra: Partial<Voucher> = {}): Voucher => {
  const [book, docNo] = key.split(':');
  return { key, book: book as Voucher['book'], docNo, docDate, ksAmount, lines: [], ...extra };
};
const t = (seq: number, amount: number, counterparty: string): BankTxn =>
  ({ seq, date: '2026-06-02', time: '08:49:22', amount, direction: 'out', balance: 0, code: 'TW', counterparty, counterpartyAcct: 'X015323' });

test('four sheets with numbers, dates and Thai statuses', async () => {
  const vouchers = [v('TAX:PT690529001', '2026-06-02', 7622700), v('TAX:PT690629005', '2026-06-29', 6568200), v('DEM:DM690501001', '2026-05-29', 90250, { carriedFromPeriod: '2026-05' })];
  const result: ReconcileResult = {
    matches: [{ method: 'whole', items: [{ voucherKey: 'TAX:PT690529001', jobRef: null, bankSeq: 1, amount: 7622700 }] }],
    status: { 'TAX:PT690529001': 'matched', 'TAX:PT690629005': 'outstanding', 'DEM:DM690501001': 'missing' },
    ambiguousCandidates: {}, depositHits: {}, unmatchedBankSeqs: [2],
  };
  const buf = await buildWorkbook({ period: '2026-06', vouchers, txns: [t(1, 7622700, 'THE CUSTOMS D'), t(2, 3286482, 'KBANK')], result });
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf as unknown as ArrayBuffer);
  expect(wb.worksheets.map((s) => s.name)).toEqual(['สรุป', 'จับคู่แล้ว', 'บัญชีไม่มีคู่', 'ธนาคารไม่มีคู่']);
  const m = wb.getWorksheet('จับคู่แล้ว')!;
  const amountCol = (m.getRow(1).values as string[]).indexOf('ยอด');
  expect(m.getRow(2).getCell(amountCol).value).toBe(76227);
  expect(m.getRow(2).getCell(amountCol).numFmt).toBe('#,##0.00');
  const un = wb.getWorksheet('บัญชีไม่มีคู่')!;
  const text = JSON.stringify(un.getSheetValues());
  expect(text).toContain('ค้างเคลียร์');
  expect(text).toContain('ยกมาจาก 2026-05');
  expect(wb.getWorksheet('ธนาคารไม่มีคู่')!.rowCount).toBe(2);
  // header row has filter buttons on every data sheet (not on the summary)
  const filterOf = (n: string) => JSON.stringify(wb.getWorksheet(n)!.autoFilter ?? null);
  expect(filterOf('จับคู่แล้ว')).toContain('A1:M2'); // header to last row, all 13 columns
  expect(filterOf('บัญชีไม่มีคู่')).toContain('A1');
  expect(filterOf('ธนาคารไม่มีคู่')).toContain('A1');
  expect(filterOf('สรุป')).toBe('null');
  expect(exportFileName('2026-06')).toBe('KS-Recon-2026-06.xlsx');
});
