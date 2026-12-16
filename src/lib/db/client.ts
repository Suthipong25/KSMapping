import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { isAllowed } from '../auth/allowlist';
import { MISSING_ENV } from './env';

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

/** Supabase client acting as the signed-in user (RLS applies). */
export async function supabaseServer() {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) throw new Error(MISSING_ENV);
  const store = await cookies();
  return createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          // called from a Server Component: the proxy refreshes the session instead
        }
      },
    },
  });
}

export async function requireUser() {
  const sb = await supabaseServer();
  const { data } = await sb.auth.getUser();
  if (!data.user) throw new Response('ต้องเข้าสู่ระบบ', { status: 401 });
  if (!isAllowed(data.user.email)) throw new Response('บัญชีนี้ไม่มีสิทธิ์ใช้งาน', { status: 403 });
  return { sb, user: data.user };
}
