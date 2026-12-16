/** Money is integer satang everywhere in code. */
export function toSatang(v: string | number): number {
  const n = typeof v === 'number' ? v : Number(v.replace(/,/g, '').trim());
  if (!Number.isFinite(n)) throw new Error(`ยอดเงินไม่ถูกต้อง: ${v}`);
  return Math.round(n * 100);
}

export function formatBaht(satang: number): string {
  return (satang / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
