import { test, expect } from 'vitest';
import { storageKey } from '@/lib/db/storage-key';

test('storage key is ASCII only, whatever the uploaded file was called', () => {
  expect(storageKey('0cdaa18e-bfc0-4be7-b16f-284eed9a03b4', 'BL')).toBe('0cdaa18e-bfc0-4be7-b16f-284eed9a03b4/BL.csv');
  expect(storageKey('r1', 'STATEMENT')).toBe('r1/STATEMENT.pdf');
});
