import ExcelJS from 'exceljs';
import { BOOKS, type BankTxn, type ReconcileResult, type Voucher } from '../types';
import { METHOD_TH, STATUS_TH } from '../labels';

const MONEY = '#,##0.00';
const baht = (satang: number) => satang / 100;
const date = (iso: string) => new Date(`${iso}T00:00:00Z`);

export const exportFileName = (period: string) => `KS-Recon-${period}.xlsx`;

export async function buildWorkbook(input: { period: string; vouchers: Voucher[]; txns: BankTxn[]; result: ReconcileResult }): Promise<Buffer> {
  const { period, vouchers, txns, result } = input;
  const pay = vouchers.filter((v) => v.ksAmount > 0);
  const byKey = new Map(pay.map((v) => [v.key, v]));
  const bySeq = new Map(txns.map((t) => [t.seq, t]));
  const wb = new ExcelJS.Workbook();

  const sheet = (name: string, cols: [string, number, ('money' | 'date')?][]) => {
    const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.columns = cols.map(([header, width, kind]) => ({ header, width, style: kind === 'money' ? { numFmt: MONEY } : kind === 'date' ? { numFmt: 'dd/mm/yyyy' } : {} }));
    ws.getRow(1).font = { bold: true };
    return ws;
  };

  const sum = sheet('สรุป', [['เล่ม', 12], ['ใบทั้งหมด', 12], ['ยอดทั้งหมด', 18, 'money'], ['จับได้', 10], ['ยอดจับได้', 18, 'money'], ['ไม่มีคู่', 10], ['ยอดไม่มีคู่', 18, 'money']]);
  for (const b of BOOKS) {
    const vs = pay.filter((v) => v.book === b);
    if (b === 'OTHER' && !vs.length) continue;
    const ok = vs.filter((v) => result.status[v.key] === 'matched');
    const total = (xs: Voucher[]) => baht(xs.reduce((s, v) => s + v.ksAmount, 0));
    sum.addRow([b, vs.length, total(vs), ok.length, total(ok), vs.length - ok.length, total(vs) - total(ok)]);
  }
  sum.addRow([]);
  sum.addRow([`งวด ${period}`]);

  const m = sheet('จับคู่แล้ว', [['เล่ม', 10], ['เลขที่ใบ', 15], ['วันที่ใบ', 12, 'date'], ['เลขงาน', 16], ['ยอด', 15, 'money'], ['วันที่ธนาคาร', 12, 'date'], ['เวลา', 10], ['ยอดธนาคาร', 15, 'money'], ['รหัส', 6], ['ผู้รับ', 36], ['บัญชีปลายทาง', 14], ['วิธีจับ', 10], ['ผู้จับ', 18]]);
  for (const match of result.matches)
    for (const i of match.items) {
      const v = byKey.get(i.voucherKey)!;
      const t = bySeq.get(i.bankSeq)!;
      m.addRow([v.book, v.docNo, date(v.docDate), i.jobRef ?? '', baht(i.amount), date(t.date), t.time, baht(t.amount), t.code, t.counterparty, t.counterpartyAcct, METHOD_TH[match.method], match.createdBy ?? '']);
    }

  const u = sheet('บัญชีไม่มีคู่', [['เล่ม', 10], ['เลขที่ใบ', 15], ['วันที่ใบ', 12, 'date'], ['ยอด', 15, 'money'], ['สถานะ', 12], ['หมายเหตุ', 50]]);
  for (const v of pay) {
    const s = result.status[v.key];
    if (s === 'matched') continue;
    const notes = [v.carriedFromPeriod ? `ยกมาจาก ${v.carriedFromPeriod}` : '', result.depositHits[v.key] ? `มีเงินเข้ายอดเท่ากัน ${bySeq.get(result.depositHits[v.key])?.date ?? ''}` : '',
      result.ambiguousCandidates[v.key] ? `ตัวเลือก ${result.ambiguousCandidates[v.key].length} ชุด` : ''].filter(Boolean).join(' · ');
    u.addRow([v.book, v.docNo, date(v.docDate), baht(v.ksAmount), STATUS_TH[s], notes]);
  }

  const bk = sheet('ธนาคารไม่มีคู่', [['วันที่', 12, 'date'], ['เวลา', 10], ['ยอดถอน', 15, 'money'], ['รหัส', 6], ['ผู้รับ', 36], ['บัญชีปลายทาง', 14]]);
  for (const seq of result.unmatchedBankSeqs) {
    const t = bySeq.get(seq)!;
    bk.addRow([date(t.date), t.time, baht(t.amount), t.code, t.counterparty, t.counterpartyAcct]);
  }

  // filter buttons on the data sheets, covering header to last row (not the summary: sorting would scramble its footer)
  for (const ws of [m, u, bk]) ws.autoFilter = `A1:${ws.getColumn(ws.columnCount).letter}${Math.max(ws.rowCount, 2)}`;

  return Buffer.from(await wb.xlsx.writeBuffer());
}
