import { test, expect } from 'vitest';
import { findSubsets } from '@/lib/match/subset';

test('finds the unique combination', () => {
  expect(findSubsets([700000, 680000, 417683, 608737, 5000], 2406420, 6)).toEqual([[0, 1, 2, 3]]);
});
test('stops at limit so callers can see ambiguity', () => {
  expect(findSubsets([500000, 500000, 500000], 1000000, 6).length).toBe(2);
});
test('respects maxSize and min size', () => {
  expect(findSubsets([1, 1, 1, 1], 4, 3)).toEqual([]);
  expect(findSubsets([5, 3], 5, 6, 2, 2)).toEqual([]);
});
