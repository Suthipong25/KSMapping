import { NextResponse, type NextRequest } from 'next/server';
import { isAllowed } from '@/lib/auth/allowlist';
import { supabaseServer } from '@/lib/db/client';

/** Email + password sign-in. Only emails in ALLOWED_EMAILS may sign in; accounts are created in the Supabase dashboard. */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const email = typeof body?.email === 'string' ? body.email.trim() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!email || !password) return NextResponse.json({ error: 'กรอกอีเมลและรหัสผ่าน' }, { status: 400 });
  // same message for "not allowed" and "wrong password": don't reveal which emails exist
  const refused = NextResponse.json({ error: 'อีเมลหรือรหัสผ่านไม่ถูกต้อง' }, { status: 401 });
  if (!isAllowed(email)) return refused;
  const { error } = await (await supabaseServer()).auth.signInWithPassword({ email, password });
  if (error) return refused;
  return NextResponse.json({ ok: true });
}
