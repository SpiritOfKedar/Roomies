'use client';

import { usePathname } from 'next/navigation';
import type { MouseEvent } from 'react';

export type AuthMode = 'login' | 'register';

export const AUTH_HREF: Record<AuthMode, string> = { login: '/login', register: '/register' };

/** /login and /register are one form in two modes; the URL says which. */
export function modeOf(pathname: string | null): AuthMode {
  return pathname === AUTH_HREF.register ? 'register' : 'login';
}

/**
 * Click handler for links to /login or /register. While one of the two is open it only changes the URL
 * (history.pushState, which the Next.js router picks up, so usePathname updates): the mounted form stays
 * and morphs into the other mode instead of the page being swapped. Back and forward move between the
 * modes the same way. Anywhere else (or a modified click) the link navigates as usual.
 */
export function useAuthSwitch() {
  const pathname = usePathname();
  const onAuthForm = pathname === AUTH_HREF.login || pathname === AUTH_HREF.register;

  return (href: string, after?: () => void) => (e: MouseEvent<HTMLAnchorElement>) => {
    after?.();
    if (!onAuthForm || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (pathname !== href) window.history.pushState(null, '', href);
  };
}
