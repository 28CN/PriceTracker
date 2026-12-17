import { createHash } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';

import { assertSameOrigin, consumeAuthRateLimit, validatePassword } from '@/lib/auth';
import { DEMO_USER_ID, demoReadOnlyResponse } from '@/lib/demo';
import { resolveUserAuthEmail } from '@/lib/passwordChange';
import { isPwnedPassword, PWNED_PASSWORD_MESSAGE } from '@/lib/pwned';
import { createAdminSupabaseClient } from '@/lib/supabase/admin';
import { getSupabasePublishableKey, getSupabaseUrl } from '@/lib/supabase/config';

export async function POST(request: NextRequest) {
  if (!assertSameOrigin(request)) {
    return NextResponse.json({ error: 'Invalid request origin.' }, { status: 403 });
  }
  const allowedIp = await consumeAuthRateLimit(request, 'recover', 'reset-confirm', 20);
  if (!allowedIp) {
    return NextResponse.json(
      { error: 'Too many attempts. Try again in 15 minutes.' },
      { status: 429 }
    );
  }
  const body = await request.json().catch(() => null);
  const token = typeof body?.token === 'string' ? body.token : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  const passwordError = validatePassword(password);
  if (!token || passwordError) {
    return NextResponse.json(
      { error: passwordError || 'Reset link is invalid.' },
      { status: 400 }
    );
  }
  if (await isPwnedPassword(password)) {
    return NextResponse.json({ error: PWNED_PASSWORD_MESSAGE }, { status: 400 });
  }

  const tokenHash = createHash('sha256').update(token).digest('hex');
  const admin = createAdminSupabaseClient();
  const { data: record } = await admin
    .from('email_verification_tokens')
    .select('id, user_id, expires_at, consumed_at')
    .eq('token_hash', tokenHash)
    .eq('purpose', 'recover_password')
    .maybeSingle();
  if (
    !record ||
    record.consumed_at ||
    new Date(record.expires_at).getTime() <= Date.now()
  ) {
    return NextResponse.json(
      { error: 'This reset link is invalid or has expired.' },
      { status: 400 }
    );
  }
  if (record.user_id === DEMO_USER_ID) {
    return demoReadOnlyResponse();
  }

  const now = new Date().toISOString();
  const { data: claimed } = await admin
    .from('email_verification_tokens')
    .update({ consumed_at: now })
    .eq('id', record.id)
    .is('consumed_at', null)
    .select('id')
    .maybeSingle();
  if (!claimed) {
    return NextResponse.json({ error: 'This reset link has already been used.' }, { status: 400 });
  }

  const { data: updated, error } = await admin.auth.admin.updateUserById(record.user_id, {
    password
  });
  if (error) {
    await admin
      .from('email_verification_tokens')
      .update({ consumed_at: null })
      .eq('id', record.id);
    return NextResponse.json({ error: 'Could not reset the password.' }, { status: 500 });
  }
  await admin
    .from('user_security')
    .update({ must_change_password: false, last_password_change_at: now })
    .eq('user_id', record.user_id);

  try {
    let authEmail = updated?.user?.email ?? null;
    if (!authEmail) {
      const [{ data: account }, { data: profile }] = await Promise.all([
        admin
          .from('account_private')
          .select('auth_email')
          .eq('user_id', record.user_id)
          .maybeSingle(),
        admin.from('profiles').select('username').eq('id', record.user_id).maybeSingle()
      ]);
      authEmail = resolveUserAuthEmail(account?.auth_email, profile?.username);
    }
    if (authEmail) {
      const sessionClient = createClient(getSupabaseUrl(), getSupabasePublishableKey(), {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false
        },
        global: {
          fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' })
        }
      });
      const { error: signInError } = await sessionClient.auth.signInWithPassword({
        email: authEmail,
        password
      });
      if (!signInError) {
        await sessionClient.auth.signOut({ scope: 'global' });
      } else {
        console.warn('[auth/reset-password] could not sign out sessions:', signInError.message);
      }
    }
  } catch (err) {
    console.warn(
      '[auth/reset-password] could not sign out sessions:',
      err instanceof Error ? err.message : err
    );
  }

  return NextResponse.json(
    { ok: true },
    { headers: { 'Cache-Control': 'private, no-store' } }
  );
}
