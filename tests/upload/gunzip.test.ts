import { describe, test, expect } from 'vitest';
import { gzipSync } from 'node:zlib';
import { maybeGunzip, MAX_FILE_BYTES } from '@/lib/upload/gunzip';
import { prepareRun } from '@/lib/upload/prepare';
import { hasFixtures, read } from '../helpers';

const csv = new TextEncoder().encode('รายวันจาก 12 จ่าย,1,2\n'.repeat(50));

test('gzip-compressed upload comes back byte for byte', () => {
  expect(maybeGunzip(new Uint8Array(gzipSync(csv)))).toEqual(csv);
});

test('a plain file (no gzip header) passes through untouched', () => {
  expect(maybeGunzip(csv)).toBe(csv);
});

test('a file that expands past the size cap is refused (zip bomb)', () => {
  const bomb = new Uint8Array(gzipSync(new Uint8Array(MAX_FILE_BYTES + 1)));
  expect(() => maybeGunzip(bomb)).toThrow('ใหญ่เกิน');
});

test('a broken gzip stream gives a clear error', () => {
  expect(() => maybeGunzip(new Uint8Array([0x1f, 0x8b, 8, 0, 1, 2, 3]))).toThrow('คลายไฟล์ไม่ได้');
});

describe.skipIf(!hasFixtures)('June files gzipped the way the browser does', () => {
  test('CompressionStream → maybeGunzip → reconcile gives the same 160/176', async () => {
    const gz = async (bytes: Uint8Array) => new Uint8Array(await new Response(new Blob([bytes.slice()]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
    const names = ['statement.pdf', 'TAX.csv', 'SHIPPING.csv', 'DO.csv', 'BL.csv', 'DEM.csv'];
    const files = await Promise.all(names.map(async (n) => ({ name: n, bytes: maybeGunzip(await gz(read(n))) })));
    const r = await prepareRun('2026-06', files, []);
    expect(r.errors).toEqual([]);
    if (!('result' in r)) return;
    expect(Object.values(r.result.status).filter((s) => s === 'matched')).toHaveLength(160);
  });
});
