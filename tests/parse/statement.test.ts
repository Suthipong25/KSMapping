import { describe, test, expect, beforeAll } from 'vitest';
import { parseStatementPdf, pdfLines, assembleStatement, StatementParseError } from '@/lib/parse/statement';
import type { Statement } from '@/lib/types';
import { hasFixtures, read } from '../helpers';

test('throws when no transactions found', () => {
  expect(() => assembleStatement(['hello'])).toThrow(StatementParseError);
});

describe.skipIf(!hasFixtures)('June 2569 Krungsri statement', () => {
  let st: Statement;
  let lines: string[];
  beforeAll(async () => {
    st = await parseStatementPdf(read('statement.pdf'));
    lines = await pdfLines(read('statement.pdf'));
  });

  test('header fields', () => {
    expect(st.account).toBe('284-1-35535-3');
    expect([st.from, st.to]).toEqual(['2026-06-01', '2026-06-30']);
    expect(st.openingBalance).toBe(48945750);
  });

  test('619 withdrawals and 305 deposits match the footer', () => {
    const out = st.txns.filter((t) => t.direction === 'out');
    expect(out).toHaveLength(619);
    expect(out.reduce((s, t) => s + t.amount, 0)).toBe(2265685221);
    expect(st.txns.filter((t) => t.direction === 'in')).toHaveLength(305);
  });

  test('first row fields', () => {
    expect(st.txns[0]).toMatchObject({ seq: 1, date: '2026-06-02', time: '08:49:22', amount: 7622700, direction: 'out', code: 'TW', counterpartyAcct: 'X015323' });
    expect(st.txns[0].counterparty).toContain('CUSTOMS');
    expect(st.txns.find((t) => t.amount === 58069476)!.direction).toBe('in');
  });

  test('throws when summary disagrees', () => {
    const i = lines.findIndex((l, k) => k > 20 && /^\d\d\/\d\d\/\d{4}$/.test(l));
    const cut = [...lines.slice(0, i), ...lines.slice(i + 8)]; // drop one txn block (8 lines)
    expect(() => assembleStatement(cut)).toThrow(StatementParseError);
  });
});
