import { toSatang } from '../money';
import type { BankTxn, Statement } from '../types';

export class StatementParseError extends Error {
  constructor(message: string) {
    super(`Statement: ${message}`);
    this.name = 'StatementParseError';
  }
}

const DATE = /^(\d\d)\/(\d\d)\/(\d{4})$/;
const TIME = /^\d\d:\d\d:\d\d$/;
const AMOUNT_ROW = /^([\d,]+\.\d\d) ([\d,]+\.\d\d) (\S+)/;
const iso = (d: string) => d.replace(DATE, '$3-$2-$1');

/** Text lines in content-stream order (same order as `pdftotext -raw`). */
export async function pdfLines(bytes: Uint8Array): Promise<string[]> {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await getDocument({ data: bytes.slice() }).promise;
  const lines: string[] = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const tc = await (await doc.getPage(p)).getTextContent();
    let line = '';
    for (const it of tc.items) {
      if (!('str' in it)) continue;
      line += it.str;
      if (it.hasEOL) { lines.push(line.trim()); line = ''; }
    }
    if (line.trim()) lines.push(line.trim());
  }
  await doc.cleanup?.();
  return lines.filter(Boolean);
}

export async function parseStatementPdf(bytes: Uint8Array): Promise<Statement> {
  let lines: string[];
  try {
    lines = await pdfLines(bytes);
  } catch (e) {
    throw new StatementParseError(`เปิดไฟล์ PDF ไม่ได้ (${(e as Error).message})`);
  }
  return assembleStatement(lines);
}

export function assembleStatement(lines: string[]): Statement {
  const account = lines.map((l) => /^เลขบัญชี\s+([\d-]+)/.exec(l)?.[1]).find(Boolean) ?? '';
  const period = lines.map((l) => /(\d\d\/\d\d\/\d{4})\s*-\s*(\d\d\/\d\d\/\d{4})/.exec(l)).find(Boolean);
  const bf = lines.map((l) => /^([\d,]+\.\d\d) B\/F/.exec(l)).find(Boolean);
  const outSum = lines.map((l) => /ถอนเงินรวม\s+([\d,]+\.\d\d)\s+จำนวน\s+(\d+)/.exec(l)).find(Boolean);
  const inSum = lines.map((l) => /ฝากเงินรวม\s+([\d,]+\.\d\d)\s+จำนวน\s+(\d+)/.exec(l)).find(Boolean);
  if (!bf) throw new StatementParseError('ไม่พบยอดยกมา (B/F) — ไม่ใช่ Statement กรุงศรีรูปแบบที่รองรับ');

  const txns: BankTxn[] = [];
  let prev = toSatang(bf[1]);
  for (let i = 2; i < lines.length; i++) {
    const m = AMOUNT_ROW.exec(lines[i]);
    if (!m || !DATE.test(lines[i - 2]) || !TIME.test(lines[i - 1])) continue;
    const amount = toSatang(m[1]);
    const balance = toSatang(m[2]);
    const direction = prev - balance === amount ? 'out' : balance - prev === amount ? 'in' : null;
    if (!direction) throw new StatementParseError(`ยอดคงเหลือไม่ต่อเนื่องที่ ${lines[i - 2]} ${lines[i - 1]} (${m[1]})`);
    const block: string[] = [];
    for (let k = i + 1; k < lines.length && !DATE.test(lines[k]) && !/^หน้า \d+ \//.test(lines[k]) && !/รวม\s+[\d,]+\.\d\d\s+จำนวน/.test(lines[k]); k++) block.push(lines[k]);
    const acctLine = block.find((l) => /^บัญชี(ปลายทาง|ต้นทาง)\s*:/.test(l));
    txns.push({
      seq: txns.length + 1,
      date: iso(lines[i - 2]),
      time: lines[i - 1],
      amount,
      direction,
      balance,
      code: m[3],
      counterparty: block[0] && block[0] !== acctLine ? block[0] : '',
      counterpartyAcct: acctLine?.split(':')[1]?.trim() ?? '',
    });
    prev = balance;
  }
  if (txns.length === 0) throw new StatementParseError('ไม่พบรายการเดินบัญชี');
  if (!outSum || !inSum) throw new StatementParseError('ไม่พบสรุปยอดถอน/ฝากท้าย Statement');
  const sum = (d: 'out' | 'in') => txns.filter((t) => t.direction === d).reduce((s, t) => s + t.amount, 0);
  const count = (d: 'out' | 'in') => txns.filter((t) => t.direction === d).length;
  const summary = { outCount: Number(outSum[2]), outTotal: toSatang(outSum[1]), inCount: Number(inSum[2]), inTotal: toSatang(inSum[1]) };
  if (count('out') !== summary.outCount || sum('out') !== summary.outTotal || count('in') !== summary.inCount || sum('in') !== summary.inTotal)
    throw new StatementParseError(`อ่านได้ ถอน ${count('out')} / ฝาก ${count('in')} รายการ ไม่ตรงกับสรุปท้ายไฟล์ (ถอน ${summary.outCount} / ฝาก ${summary.inCount})`);
  return {
    account,
    from: period ? iso(period[1]) : '',
    to: period ? iso(period[2]) : '',
    openingBalance: toSatang(bf[1]),
    txns,
    summary,
  };
}
