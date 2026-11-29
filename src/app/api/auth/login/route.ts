import { NextRequest, NextResponse } from 'next/server';

import {
  assertSameOrigin,
  consumeAuthRateLimit,
  normalizeUsername,
  validateUsername
} from '@/lib/auth';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { createServerSupabaseClient } from '@/lib/supabase/server';

const INVALID_CREDENTIALS = 'Incorrect username or password.';

export async function POST(request: NextRequest) {
  if (!assertSameOrigin(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const username = normalizeUsername(body?.username);
  const password = typeof body?.password === 'string' ? body.password : '';

  if (validateUsername(username, true) || !password) {
    return NextResponse.json({ error: INVALID_CREDENTIALS }, { status: 401 });
  }

  const admin = createAdminSupabaseClient();
  // The rate limit and the username lookup do not depend on each other.
  const [allowedUser, allowedIp, profileResult] = await Promise.all([
    consumeAuthRateLimit(request, 'login', username, 10),
    consumeAuthRateLimit(request, 'login', '*', 30),
    admin.from('profiles').select('id').eq('username', username).maybeSingle()
  ]);
  if (!allowedUser || !allowedIp) {
    return NextResponse.json(
      { error: 'Too many attempts. Try again in 15 minutes.' },
      { status: 429 }
    );
  }

  const profile = profileResult.data;

  let authEmail: string | null = null;
  let mustChangePassword = false;
  if (profile?.id) {
    const [{ data: account }, { data: security }] = await Promise.all([
      admin.from('account_private').select('auth_email').eq('user_id', profile.id).maybeSingle(),
      admin
        .from('user_security')
        .select('must_change_password')
        .eq('user_id', profile.id)
        .maybeSingle()
    ]);
    authEmail = account?.auth_email || null;
    mustChangePassword = security?.must_change_password === true;
  }

  if (!authEmail || !profile?.id) {
    return NextResponse.json({ error: INVALID_CREDENTIALS }, { status: 401 });
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: authEmail,
    password
  });
  if (error) {
    return NextResponse.json({ error: INVALID_CREDENTIALS }, { status: 401 });
  }

  return NextResponse.json(
    {
      ok: true,
      username,
      // Null lets the sign-in page go back to where the visitor came from.
      redirectTo: mustChangePassword ? '/account?security=required' : null
    },
    { headers: { 'Cache-Control': 'private, no-store' } }
  );
}
