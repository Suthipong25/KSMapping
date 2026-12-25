import { toSatang } from '../money';
import type { Book, LedgerFile, Voucher } from '../types';
import { splitCsvLine } from './csv';

export class LedgerParseError extends Error {
  constructor(public fileName: string, message: string) {
    super(`${fileName}: ${message}`);
    this.name = 'LedgerParseError';
  }
}

const JOURNAL_CODES: Record<string, Book> = { '09': 'TAX', '10': 'SHIPPING', '11': 'DO', '12': 'BL', '13': 'DEM' };
const DATE = /^(\d\d)\/(\d\d)\/(\d{4})$/;
const amt = (s: string | undefined) => (s && s.trim() ? toSatang(s) : 0);

/** Buddhist-era dd/mm/yyyy → ISO CE yyyy-mm-dd */
export function beToIso(s: string): string {
  const m = DATE.exec(s.trim());
  if (!m) throw new Error(`วันที่ไม่ถูกต้อง: ${s}`);
  return `${Number(m[3]) - 543}-${m[2]}-${m[1]}`;
}

// document-number prefix → journal; anything else is OTHER
const PREFIX_BOOKS: Record<string, Book> = { PT: 'TAX', SH: 'SHIPPING', DD: 'DO', BL: 'BL', DM: 'DEM' };

/** รายงานแยกประเภททั่วไป of the KS account: one row per posting, KS side only. */
function parseGeneralLedger(rows: string[][], fileName: string): LedgerFile {
  let footer: LedgerFile['reportTotal'] | undefined;
  const byDoc = new Map<string, Voucher>();
  let count = 0;
  let debit = 0;
  let credit = 0;

  for (const r of rows) {
    const first = r[1]?.trim() ?? '';
    if (first === 'รวมทั้งสิ้น') {
      footer = { docCount: Number(r[2]), debit: amt(r[6]), credit: amt(r[7]) };
    } else if (/^\d{4}-\d+$/.test(first)) {
      if (!(r[3] ?? '').trim().startsWith('KS-S/A'))
        throw new LedgerParseError(fileName, `รายงานแยกประเภทนี้ไม่ใช่บัญชี KS-S/A (พบบัญชี ${first})`);
    } else if (DATE.test(first)) {
      const docNo = (r[3] ?? '').trim();
      const d = amt(r[6]);
      const c = amt(r[7]);
      count++;
      debit += d;
      credit += c;
      if ((r[8] ?? '').trim() === 'C') continue; // cancelled
      const book = PREFIX_BOOKS[/^[A-Z]*/.exec(docNo)![0]] ?? 'OTHER';
      const v = byDoc.get(docNo) ?? { key: `${book}:${docNo}`, book, docNo, docDate: beToIso(first), ksAmount: 0, lines: [] };
      byDoc.set(docNo, v);
      v.ksAmount += c - d;
      // counter-entry of the KS posting, so job refs and split-payment limits work as with journals
      v.lines.push({ accountCode: '', accountName: '', description: (r[4] ?? '').trim(), debit: c, credit: d });
    }
  }

  if (!footer) throw new LedgerParseError(fileName, 'ไม่พบบรรทัด "รวมทั้งสิ้น" ท้ายรายงาน');
  if (footer.docCount !== count || footer.debit !== debit || footer.credit !== credit)
    throw new LedgerParseError(fileName,
      `ยอดที่อ่านได้ไม่ตรงกับท้ายรายงาน (รายการ ${count}/${footer.docCount}, เดบิต ${debit}/${footer.debit}, เครดิต ${credit}/${footer.credit} สตางค์)`);
  return { book: 'GL', vouchers: [...byDoc.values()], reportTotal: footer };
}

export function parseLedgerCsv(bytes: ArrayBuffer | Uint8Array, fileName: string): LedgerFile {
  const text = new TextDecoder('windows-874').decode(bytes);
  const rows = text.split(/\r?\n/).filter((l) => l.trim()).map(splitCsvLine);
  if (rows.some((r) => r[1]?.trim() === 'รายงานแยกประเภททั่วไป')) return parseGeneralLedger(rows, fileName);
  let book: Book | undefined;
  let footer: LedgerFile['reportTotal'] | undefined;
  const vouchers: Voucher[] = [];
  let cur: Voucher | undefined;
  let debit = 0;
  let credit = 0;

  for (const r of rows) {
    if (r[1]?.includes('รายวันจาก')) {
      const code = /(\d\d)\s*จ่าย/.exec(r[3] ?? '')?.[1];
      book = code ? JOURNAL_CODES[code] : undefined;
      if (!book) throw new LedgerParseError(fileName, `ไม่รู้จักรหัสสมุดรายวัน "${(r[3] ?? '').trim()}"`);
      continue;
    }
    if (r.includes('รวมทั้งสิ้น')) {
      footer = { docCount: Number(r[1]), debit: amt(r[11]), credit: amt(r[12]) };
      continue;
    }
    if (DATE.test(r[1]?.trim() ?? '')) {
      if (!book) throw new LedgerParseError(fileName, 'ไม่พบหัวรายงาน "รายวันจาก"');
      const docNo = r[2].trim();
      cur = { key: `${book}:${docNo}`, book, docNo, docDate: beToIso(r[1]), ksAmount: 0, lines: [] };
      vouchers.push(cur);
      continue;
    }
    if (/^\d{4}-/.test(r[4]?.trim() ?? '')) {
      if (!cur) throw new LedgerParseError(fileName, 'พบรายการบัญชีก่อนหัวใบสำคัญ');
      const d = amt(r[11]);
      const c = amt(r[12]);
      debit += d;
      credit += c;
      const accountName = (r[6] ?? '').trim();
      if (accountName.startsWith('KS-S/A')) cur.ksAmount += c - d;
      else cur.lines.push({ accountCode: r[4].trim(), accountName, description: (r[7] ?? '').trim(), debit: d, credit: c });
    }
  }

  if (!book) throw new LedgerParseError(fileName, 'ไม่ใช่รายงานสมุดรายวัน (ไม่พบหัว "รายวันจาก")');
  if (!footer) throw new LedgerParseError(fileName, 'ไม่พบบรรทัด "รวมทั้งสิ้น" ท้ายรายงาน');
  if (footer.docCount !== vouchers.length || footer.debit !== debit || footer.credit !== credit)
    throw new LedgerParseError(fileName,
      `ยอดที่อ่านได้ไม่ตรงกับท้ายรายงาน (เอกสาร ${vouchers.length}/${footer.docCount}, เดบิต ${debit}/${footer.debit}, เครดิต ${credit}/${footer.credit} สตางค์)`);
  return { book, vouchers, reportTotal: footer };
}
