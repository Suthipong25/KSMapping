import type { Book } from '../types';

/** Storage object key for an uploaded file. Supabase rejects non-ASCII keys (Thai names, spaces), so the key uses the book; the real name is kept in source_files.file_name. */
export const storageKey = (runId: string, kind: Book | 'GL' | 'STATEMENT') => `${runId}/${kind}.${kind === 'STATEMENT' ? 'pdf' : 'csv'}`;
