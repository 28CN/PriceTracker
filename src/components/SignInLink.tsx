'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';

import { buildSignInHref } from '@/lib/authValidation';

export default function SignInLink() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const href = buildSignInHref(pathname, searchParams.toString());

  return (
    <Link className="button topbar-signin" href={href}>
      Sign in
    </Link>
  );
}
