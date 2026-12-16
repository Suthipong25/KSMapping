import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
export const FIX = join(__dirname, '..', 'fixtures', '2569-06');
export const hasFixtures = existsSync(join(FIX, 'statement.pdf'));
export const read = (name: string) => new Uint8Array(readFileSync(join(FIX, name)));
