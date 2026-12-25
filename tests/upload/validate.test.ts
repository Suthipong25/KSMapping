import { test, expect } from 'vitest';
import { validateUpload } from '@/lib/upload/validate';
import type { LedgerFile, Statement } from '@/lib/types';

const ledger = (book: LedgerFile['book']): LedgerFile => ({ book, vouchers: [], reportTotal: { debit: 0, credit: 0, docCount: 0 } });
const st = (over: Partial<Statement> = {}): Statement => ({
  account: '284-1-35535-3', from: '2026-06-01', to: '2026-06-30', openingBalance: 0, txns: [], summary: { outCount: 0, outTotal: 0, inCount: 0, inTotal: 0 }, ...over,
});
const all = () => (['TAX', 'SHIPPING', 'DO', 'BL', 'DEM'] as const).map(ledger);

test('clean upload has no errors or warnings', () => {
  expect(validateUpload('2026-06', all(), st())).toEqual({ errors: [], warnings: [] });
});
test('statement of another account is refused', () => {
  expect(validateUpload('2026-06', all(), st({ account: '123-4-56789-0' })).errors).toContain('Statement นี้เป็นของบัญชี 123-4-56789-0 ไม่ใช่ 284-1-35535-3');
});
test('statement of another month is refused', () => {
  expect(validateUpload('2026-06', all(), st({ from: '2026-05-01', to: '2026-05-31' })).errors).toContain('Statement เป็นของเดือน 2026-05 แต่เลือกเดือน 2026-06');
});
test('duplicate book is refused', () => {
  expect(validateUpload('2026-06', [...all(), ledger('DO')], st()).errors).toContain('อัปโหลดเล่ม DO ซ้ำ 2 ไฟล์');
});
test('no csv is refused', () => {
  expect(validateUpload('2026-06', [], st()).errors).toContain('ต้องมีไฟล์สมุดรายวันอย่างน้อย 1 เล่ม หรือรายงานแยกประเภท');
});
test('missing book is only a warning', () => {
  const r = validateUpload('2026-06', all().filter((l) => l.book !== 'BL'), st());
  expect(r).toEqual({ errors: [], warnings: ['ไม่มีไฟล์เล่ม BL'] });
});
