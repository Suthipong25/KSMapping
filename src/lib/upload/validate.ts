import { JOURNAL_BOOKS, type LedgerFile, type Statement } from '../types';

export const BANK_ACCOUNT = '284-1-35535-3';

export function validateUpload(period: string, ledgers: LedgerFile[], statement: Statement): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (statement.account !== BANK_ACCOUNT) errors.push(`Statement นี้เป็นของบัญชี ${statement.account || '(ไม่ทราบ)'} ไม่ใช่ ${BANK_ACCOUNT}`);
  const month = statement.from.slice(0, 7);
  if (month !== period || statement.to.slice(0, 7) !== period) errors.push(`Statement เป็นของเดือน ${month || '(ไม่ทราบ)'} แต่เลือกเดือน ${period}`);
  if (!ledgers.length) errors.push('ต้องมีไฟล์สมุดรายวันอย่างน้อย 1 เล่ม หรือรายงานแยกประเภท');
  const gl = ledgers.filter((l) => l.book === 'GL').length;
  if (gl > 1) errors.push(`อัปโหลดรายงานแยกประเภทซ้ำ ${gl} ไฟล์`);
  if (gl && gl < ledgers.length) errors.push('ใช้รายงานแยกประเภทหรือสมุดรายวันอย่างใดอย่างหนึ่ง (ใช้พร้อมกันยอดจะซ้ำ)');
  for (const b of JOURNAL_BOOKS) {
    const n = ledgers.filter((l) => l.book === b).length;
    if (n > 1) errors.push(`อัปโหลดเล่ม ${b} ซ้ำ ${n} ไฟล์`);
    if (n === 0 && ledgers.length && !gl) warnings.push(`ไม่มีไฟล์เล่ม ${b}`);
  }
  return { errors, warnings };
}
