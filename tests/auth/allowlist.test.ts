import { test, expect } from 'vitest';
import { isAllowed } from '@/lib/auth/allowlist';

const list = ' Perkin1@perkin.local , perkin2@perkin.local ';

test('listed email is allowed, ignoring case and spaces', () => {
  expect(isAllowed('perkin1@perkin.local', list)).toBe(true);
  expect(isAllowed(' PERKIN2@perkin.local', list)).toBe(true);
});

test('email not in the list is refused', () => {
  expect(isAllowed('someone@perkin.local', list)).toBe(false);
});

test('missing email or empty list refuses everyone (deny by default)', () => {
  expect(isAllowed(undefined, list)).toBe(false);
  expect(isAllowed('perkin1@perkin.local', '')).toBe(false);
  expect(isAllowed('perkin1@perkin.local', undefined)).toBe(false);
});
