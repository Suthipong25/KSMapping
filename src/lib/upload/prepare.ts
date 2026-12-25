import { reconcile, DEFAULT_PAYEE_HINTS, periodEndOf } from '../match/engine';
import { parseLedgerCsv } from '../parse/ledger';
import { parseStatementPdf } from '../parse/statement';
import type { LedgerFile, ReconcileResult, Statement, Voucher } from '../types';
import type { UploadFile } from '../db/runs';
import { validateUpload } from './validate';

export const DEFAULT_WINDOW_DAYS = 7;

export type Prepared =
  | { errors: []; warnings: string[]; files: UploadFile[]; vouchers: Voucher[]; statement: Statement; result: ReconcileResult }
  | { errors: string[]; warnings: string[] };

/** Parse, validate and reconcile one month's upload. Nothing is saved here. */
export async function prepareRun(period: string, raw: { name: string; bytes: Uint8Array }[], carried: Voucher[], windowDays = DEFAULT_WINDOW_DAYS): Promise<Prepared> {
  const errors: string[] = [];
  const pdfs = raw.filter((f) => /\.pdf$/i.test(f.name));
  const csvs = raw.filter((f) => !/\.pdf$/i.test(f.name));
  if (pdfs.length !== 1) return { errors: ['ต้องมีไฟล์ Statement (PDF) 1 ไฟล์'], warnings: [] };

  const ledgers: { file: (typeof raw)[number]; ledger: LedgerFile }[] = [];
  for (const file of csvs) {
    try {
      ledgers.push({ file, ledger: parseLedgerCsv(file.bytes, file.name) });
    } catch (e) {
      errors.push((e as Error).message);
    }
  }
  let statement: Statement | undefined;
  try {
    statement = await parseStatementPdf(pdfs[0].bytes);
  } catch (e) {
    errors.push(`${pdfs[0].name}: ${(e as Error).message}`);
  }
  if (errors.length || !statement) return { errors, warnings: [] };

  const check = validateUpload(period, ledgers.map((l) => l.ledger), statement);
  if (check.errors.length) return check;

  // a document can be open in last month's journal and listed again in this month's report: keep the carried one, so matching it clears the original
  const carriedKeys = new Set(carried.map((v) => v.key));
  const current = ledgers.flatMap((l) => l.ledger.vouchers);
  const repeated = current.filter((v) => carriedKeys.has(v.key) && v.ksAmount > 0).map((v) => v.docNo);
  if (repeated.length) check.warnings.push(`ใบที่ยกมาจากเดือนก่อนและอยู่ในไฟล์เดือนนี้ด้วย นับครั้งเดียว: ${repeated.join(', ')}`);
  const vouchers = [...carried, ...current.filter((v) => !carriedKeys.has(v.key))].filter((v) => v.ksAmount > 0);
  const result = reconcile(vouchers, statement.txns, { maxWindowDays: windowDays, periodEnd: periodEndOf(period), payeeHints: DEFAULT_PAYEE_HINTS });
  return {
    errors: [],
    warnings: check.warnings,
    files: [{ kind: 'STATEMENT', name: pdfs[0].name, bytes: pdfs[0].bytes }, ...ledgers.map((l) => ({ kind: l.ledger.book, name: l.file.name, bytes: l.file.bytes }))],
    vouchers,
    statement,
    result,
  };
}
