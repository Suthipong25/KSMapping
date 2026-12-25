import { test, expect } from 'vitest';
import { parseLedgerCsv } from '@/lib/parse/ledger';

const cp874 = (s: string) => Uint8Array.from(s, (ch) => { const c = ch.charCodeAt(0); return c < 128 ? c : c - 0xe00 + 0xa0; });
const gl = (account = 'KS-S/A 284-1355-35-3', count = 4) => cp874([
  '"","รายงานแยกประเภททั่วไป"',
  `"","1113-10","","${account}","","","","","",100.00`,
  '"",01/07/2569,"จ่าย","SH690701001","ค่า SHSI26060112","",,10.00,"",90.00',
  '"",01/07/2569,"จ่าย","SH690701001","ค่า SHSI26060113","",,5.00,"",85.00',
  '"",01/07/2569,"จ่าย","PV690701002","เงินสดย่อย","",,1.00,"",84.00',
  '"",01/07/2569,"ทั่วไป","BT6907001","โอนมา","",2.00,,"",86.00',
  `"","รวมทั้งสิ้น",${count},"รายการ",1,"บัญชี",2.00,16.00`,
].join('\r\n'));

test('general ledger: groups by document, maps books, keeps KS net', () => {
  const r = parseLedgerCsv(gl(), 'gl.csv');
  expect(r.book).toBe('GL');
  expect(r.vouchers.map((v) => [v.key, v.ksAmount, v.lines.length])).toEqual([['SHIPPING:SH690701001', 1500, 2], ['OTHER:PV690701002', 100, 1], ['OTHER:BT6907001', -200, 1]]);
});
test('general ledger of another account is refused', () => {
  expect(() => parseLedgerCsv(gl('ลูกหนี้'), 'x.csv')).toThrow('ไม่ใช่บัญชี KS-S/A');
});
test('general ledger with a wrong footer is refused', () => {
  expect(() => parseLedgerCsv(gl(undefined, 5), 'x.csv')).toThrow('ไม่ตรงกับท้ายรายงาน');
});
