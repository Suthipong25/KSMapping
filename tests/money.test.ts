import { test, expect } from 'vitest';
import { toSatang, formatBaht } from '@/lib/money';

test('toSatang parses report and statement amounts', () => {
  expect(toSatang('76,227.00')).toBe(7622700);
  expect(toSatang('1,900,000.00')).toBe(190000000);
  expect(toSatang('0.1')).toBe(10);
  expect(toSatang(3890.95)).toBe(389095);
});

test('formatBaht shows two decimals with separators', () => {
  expect(formatBaht(2406420)).toBe('24,064.20');
  expect(formatBaht(-24142)).toBe('-241.42');
});
