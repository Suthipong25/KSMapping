import { describe, test, expect } from 'vitest';
import { parseLedgerCsv, LedgerParseError } from '@/lib/parse/ledger';
import { hasFixtures, read } from '../helpers';

test('rejects non-journal csv', () => {
  try {
    parseLedgerCsv(new TextEncoder().encode('a,b\n1,2'), 'bad.csv');
    expect.unreachable();
  } catch (e) {
    expect(e).toBeInstanceOf(LedgerParseError);
    expect((e as LedgerParseError).fileName).toBe('bad.csv');
  }
});

describe.skipIf(!hasFixtures)('June 2569 journals', () => {
  test('TAX book, page-break voucher, report total', () => {
    const tax = parseLedgerCsv(read('TAX.csv'), 'TAX.csv');
    expect(tax.book).toBe('TAX');
    expect(tax.vouchers).toHaveLength(45);
    expect(tax.reportTotal.debit).toBe(785239200);
    const v = tax.vouchers.find((v) => v.docNo === 'PT690529001')!;
    expect(v).toMatchObject({ key: 'TAX:PT690529001', docDate: '2026-06-02', ksAmount: 7622700 });
    expect(tax.vouchers.find((v) => v.docNo === 'PT690604003')!.ksAmount).toBe(3804900);
  });

  test('DO lines exclude KS, zero voucher kept', () => {
    const dO = parseLedgerCsv(read('DO.csv'), 'x.csv');
    expect(dO.book).toBe('DO');
    const d = dO.vouchers.find((v) => v.docNo === 'DD690602003')!;
    expect(d.ksAmount).toBe(2406420);
    expect(d.lines).toHaveLength(8);
    expect(dO.vouchers.find((v) => v.docNo === 'DD690602002')!.ksAmount).toBe(0);
  });

  test('DEM KS debit reversal is not a payment', () => {
    const dem = parseLedgerCsv(read('DEM.csv'), 'x.csv');
    expect(dem.vouchers.find((v) => v.docNo === 'DM690616001')!.ksAmount).toBeLessThanOrEqual(0);
  });

  test('all five books: 176 payments totalling 12,652,792.38', () => {
    const all = ['TAX', 'SHIPPING', 'DO', 'BL', 'DEM']
      .flatMap((b) => parseLedgerCsv(read(`${b}.csv`), b).vouchers)
      .filter((v) => v.ksAmount > 0);
    expect(all).toHaveLength(176);
    expect(all.reduce((s, v) => s + v.ksAmount, 0)).toBe(1265279238);
  });

  test('throws when footer total disagrees', () => {
    const text = new TextDecoder('windows-874').decode(read('TAX.csv')).replace('7852392.00,7852392.00', '7852393.00,7852393.00');
    const bytes = encode874(text);
    expect(() => parseLedgerCsv(bytes, 'TAX.csv')).toThrow(LedgerParseError);
  });
});

// TextEncoder only does UTF-8; map Thai back to windows-874 (U+0E01..U+0E5B → 0xA1..0xFB)
function encode874(s: string): Uint8Array {
  return Uint8Array.from([...s].map((c) => {
    const cp = c.codePointAt(0)!;
    return cp >= 0x0e01 && cp <= 0x0e5b ? cp - 0x0e01 + 0xa1 : cp;
  }));
}
