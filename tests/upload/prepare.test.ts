import { describe, test, expect } from 'vitest';
import { prepareRun } from '@/lib/upload/prepare';
import { hasFixtures, read } from '../helpers';

const f = (name: string) => ({ name, bytes: read(name) });

describe.skipIf(!hasFixtures)('prepareRun with June files', () => {
  test('detects books from content, reconciles 176 vouchers', async () => {
    const r = await prepareRun('2026-06', [f('statement.pdf'), f('DEM.csv'), f('TAX.csv'), f('SHIPPING.csv'), f('DO.csv'), f('BL.csv')], []);
    expect(r.errors).toEqual([]);
    if (!('result' in r)) return;
    expect(r.files.map((x) => x.kind).sort()).toEqual(['BL', 'DEM', 'DO', 'SHIPPING', 'STATEMENT', 'TAX']);
    expect(Object.keys(r.result.status)).toHaveLength(176);
  });

  test('parser error names the file', async () => {
    const r = await prepareRun('2026-06', [f('statement.pdf'), { name: 'notes.csv', bytes: new TextEncoder().encode('x,y') }], []);
    expect(r.errors[0]).toContain('notes.csv');
  });

  test('wrong month is refused before matching', async () => {
    const r = await prepareRun('2026-07', [f('statement.pdf'), f('TAX.csv')], []);
    expect(r.errors).toContain('Statement เป็นของเดือน 2026-06 แต่เลือกเดือน 2026-07');
  });

  test('exactly one PDF required', async () => {
    const r = await prepareRun('2026-06', [f('TAX.csv')], []);
    expect(r.errors).toContain('ต้องมีไฟล์ Statement (PDF) 1 ไฟล์');
  });
});
