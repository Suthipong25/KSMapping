'use client';
import { createBrowserClient } from '@supabase/ssr';
import { useState } from 'react';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [error, setError] = useState('');

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setState('sending');
    const sb = createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!);
    // shouldCreateUser false: only invited users can sign in
    const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: `${location.origin}/auth/callback` } });
    if (error) { setError('ส่งลิงก์ไม่ได้ อีเมลนี้อาจยังไม่ได้รับเชิญ ติดต่อผู้ดูแลระบบ'); setState('error'); }
    else setState('sent');
  }

  return (
    <main className="mx-auto mt-24 max-w-sm rounded-lg bg-surface p-8">
      <h1 className="text-xl font-bold">เข้าสู่ระบบ KSMapping</h1>
      <p className="mt-1 text-sm text-muted">กระทบยอดบัญชีกรุงศรี 284-1-35535-3</p>
      {state === 'sent' ? (
        <p className="mt-6" role="status">ส่งลิงก์เข้าสู่ระบบไปที่ {email} แล้ว เปิดอีเมลแล้วกดลิงก์</p>
      ) : (
        <form onSubmit={send} className="mt-6 flex flex-col gap-3">
          <label htmlFor="email" className="text-sm">อีเมล</label>
          <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="rounded-md border border-line px-3 py-2" />
          {state === 'error' && <p className="text-sm text-missing" role="alert">{error}</p>}
          <button disabled={state === 'sending'} className="btn-primary">{state === 'sending' ? 'กำลังส่ง…' : 'ส่งลิงก์เข้าสู่ระบบ'}</button>
        </form>
      )}
    </main>
  );
}
