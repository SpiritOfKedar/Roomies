'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { AUTH_HREF, useAuthSwitch } from './useAuthSwitch';

/**
 * The landing page's nav (public/landing/index.html, styled by /landing/hero.css) on the auth pages: the same
 * markup and classes, with hero.js's behaviour ported to React: the dark block slides under the link you point at,
 * the bar turns solid once the page moves, and under 900px the links move into a full-screen sheet.
 * Its section links lead back to the landing; Sign in and Start a house switch the form in place.
 */
const LINKS = [
  { href: '/#chores', label: 'Chores' },
  { href: '/#turns', label: 'Voting' },
  { href: '/#house', label: 'Expenses' },
  { href: '/#questions', label: 'Questions' },
];
const GITHUB = 'https://github.com/SpiritOfKedar/Roomies';

export default function AuthNav() {
  const pathname = usePathname();
  const go = useAuthSwitch();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const [lit, setLit] = useState<number | null>(null);
  const [pill, setPill] = useState<{ x: number; w: number } | null>(null);
  const linkRefs = useRef<(HTMLAnchorElement | null)[]>([]);
  const burgerRef = useRef<HTMLButtonElement>(null);

  const place = useCallback((i: number | null) => {
    setLit(i);
    // with nothing hovered the block keeps its place and fades (data-on drops), as on the landing
    const a = i === null ? null : linkRefs.current[i];
    if (a) setPill({ x: a.offsetLeft, w: a.offsetWidth });
  }, []);

  // solid once the page moves
  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => { raf = 0; setScrolled(window.scrollY > 24); });
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf); };
  }, []);

  // the phone sheet: holds the page still, closes on Escape and when the screen grows past 900px
  useEffect(() => {
    document.documentElement.style.overflow = open ? 'hidden' : '';
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); burgerRef.current?.focus(); } };
    const wide = window.matchMedia('(min-width: 900px)');
    const onWide = (e: MediaQueryListEvent) => { if (e.matches) setOpen(false); };
    window.addEventListener('keydown', onKey);
    wide.addEventListener('change', onWide);
    return () => {
      document.documentElement.style.overflow = '';
      window.removeEventListener('keydown', onKey);
      wide.removeEventListener('change', onWide);
    };
  }, [open]);

  const close = () => setOpen(false);
  const onLogin = pathname === AUTH_HREF.login;
  const onRegister = pathname === AUTH_HREF.register;
  const pillStyle = pill ? ({ '--px': `${pill.x}px`, '--pw': `${pill.w}px` } as CSSProperties) : undefined;

  return (
    <header className="nav rm-nav" data-scrolled={scrolled ? '' : undefined} data-open={open ? '' : undefined}>
      <a className="skip-link" href="#auth">Skip to the form</a>
      <div className="rm-nav__bar">
        <a className="rm-nav__logo" href="/" aria-label="Roomies, back to the home page">
          <span className="rm-nav__mark" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              <path className="rm-roof" d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
              <path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" />
            </svg>
          </span>
          Roomies
        </a>

        <nav className="rm-nav__links" aria-label="Main" data-on={lit !== null ? '' : undefined} onPointerLeave={() => place(null)}>
          <span className="rm-nav__pill" aria-hidden="true" style={pillStyle} />
          {LINKS.map((l, i) => (
            <a
              key={l.href}
              ref={(el) => { linkRefs.current[i] = el; }}
              href={l.href}
              className={lit === i ? 'is-lit' : undefined}
              onPointerEnter={() => place(i)}
              onFocus={() => place(i)}
              onBlur={() => place(null)}
            >
              {l.label}
            </a>
          ))}
        </nav>

        <div className="rm-nav__actions">
          <a className="rm-nav__gh" href={GITHUB} aria-label="Roomies on GitHub">
            {/* eslint-disable-next-line @next/next/no-img-element -- the landing's own static mark */}
            <img src="/assets/icons/github.svg" alt="" width={20} height={20} />
            <span>GitHub</span>
          </a>
          <Link className="rm-nav__signin" href={AUTH_HREF.login} aria-current={onLogin ? 'page' : undefined} onClick={go(AUTH_HREF.login)}>
            Sign in
          </Link>
          <Link className="btn btn--primary rm-nav__cta" href={AUTH_HREF.register} aria-current={onRegister ? 'page' : undefined} onClick={go(AUTH_HREF.register)}>
            Start a house
          </Link>
          <button
            ref={burgerRef}
            className="rm-nav__burger"
            type="button"
            aria-expanded={open}
            aria-controls="rm-sheet"
            aria-label={open ? 'Close menu' : 'Open menu'}
            onClick={() => setOpen((o) => !o)}
          >
            <i />
            <i />
          </button>
        </div>
      </div>

      <div className="rm-sheet" id="rm-sheet" inert={!open}>
        {LINKS.map((l) => (
          <a key={l.href} href={l.href} onClick={close}>{l.label}</a>
        ))}
        <a href={GITHUB} onClick={close}>GitHub</a>
        <Link href={AUTH_HREF.login} aria-current={onLogin ? 'page' : undefined} onClick={go(AUTH_HREF.login, close)}>Sign in</Link>
        <Link className="btn btn--primary" href={AUTH_HREF.register} aria-current={onRegister ? 'page' : undefined} onClick={go(AUTH_HREF.register, close)}>
          Start a house
        </Link>
      </div>
    </header>
  );
}
