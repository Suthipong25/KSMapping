import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

import { isAllowed } from '@/lib/auth/allowlist';
import { MISSING_ENV } from '@/lib/db/env';

/** Refreshes the Supabase session cookie and sends signed-out or not-allowed visitors of pages to /login. */
export async function proxy(request: NextRequest) {
  // API routes check the user themselves (requireUser): skip a second auth round trip here
  if (request.nextUrl.pathname.startsWith('/api/')) return NextResponse.next();
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return new NextResponse(MISSING_ENV, { status: 500, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
  let response = NextResponse.next({ request });
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
      },
    },
  });
  const { data } = await sb.auth.getUser();
  const path = request.nextUrl.pathname;
  // a signed-in user no longer in ALLOWED_EMAILS is treated as signed out
  if (!isAllowed(data.user?.email) && !path.startsWith('/login') && !path.startsWith('/auth')) {
    return NextResponse.redirect(new URL('/login', request.url));
  }
  return response;
}

export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'] };
