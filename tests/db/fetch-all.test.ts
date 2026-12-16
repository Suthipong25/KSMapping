import { test, expect } from 'vitest';
import { fetchAll } from '@/lib/db/fetch-all';

const table = Array.from({ length: 2345 }, (_, i) => i);
const page = async (from: number, to: number) => ({ data: table.slice(from, to + 1), error: null });

test('reads past the 1,000-row cap, page by page', async () => {
  const calls: [number, number][] = [];
  const rows = await fetchAll((f, t) => { calls.push([f, t]); return page(f, t); });
  expect(rows).toHaveLength(2345);
  expect(calls).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
});

test('exactly one full page still asks once more and stops on empty', async () => {
  const rows = await fetchAll((f, t) => Promise.resolve({ data: table.slice(0, 1000).slice(f, t + 1), error: null }));
  expect(rows).toHaveLength(1000);
});

test('a database error is thrown, not swallowed', async () => {
  await expect(fetchAll(() => Promise.resolve({ data: null, error: { message: 'boom', code: 'X' } }))).rejects.toThrow('boom');
});
