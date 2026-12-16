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

export function parseLedgerCsv(bytes: ArrayBuffer | Uint8Array, fileName: string): LedgerFile {
  const text = new TextDecoder('windows-874').decode(bytes);
  let book: Book | undefined;
  let footer: LedgerFile['reportTotal'] | undefined;
  const vouchers: Voucher[] = [];
  let cur: Voucher | undefined;
  let debit = 0;
  let credit = 0;

  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const r = splitCsvLine(raw);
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
