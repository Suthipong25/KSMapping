/** Error from Supabase with its PostgREST code kept (e.g. PGRST116 = no row). */
export class DbError extends Error {
  constructor(message: string, readonly code?: string) {
    super(`ฐานข้อมูล: ${message}`);
  }
}

const PAGE = 1000; // Supabase's default "Max rows" per request

/** Read every row of a query, `PAGE` rows at a time, so the server's row cap never cuts results short. */
export async function fetchAll<R>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>): Promise<R[]> {
  const out: R[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new DbError(error.message, error.code);
    const rows = (data ?? []) as R[];
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}
