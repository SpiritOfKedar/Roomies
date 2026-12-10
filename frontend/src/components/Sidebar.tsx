'use client';
import { useCallback, useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import { useAuth } from '@/hooks/useAuth';
import { Icon } from '@/components/Icon';
import { RailToc, type RailTocItem } from '@/components/ui/rare/rail-toc';
import { housesApi } from '@/lib/endpoints';

const navItems = [
  { label: 'My Houses', href: '/dashboard', icon: 'dashboard' },
  { label: 'My Tasks',  href: '/tasks',     icon: 'check_circle' },
  { label: 'Expenses',  href: '/expenses',  icon: 'payments' },
  { label: 'Community', href: '/community', icon: 'group' },
];

const iconFor: Record<string, string> = Object.fromEntries(navItems.map((n) => [n.href, n.icon]));

const mobileItems = [
  { label: 'Houses', href: '/dashboard', icon: 'dashboard' },
  { label: 'Tasks', href: '/tasks', icon: 'check_circle' },
  { label: 'Expenses', href: '/expenses', icon: 'payments' },
  { label: 'Community', href: '/community', icon: 'group' },
  { label: 'Profile', href: '/profile', icon: 'person' },
];

/** Desktop widths (px). The app layout reads the live one from `--sidebar-w`. */
const EXPANDED_W = 256;
const COLLAPSED_W = 72;
const STORAGE_KEY = 'roomies:sidebar-collapsed';

/** House pages count as "Houses" so the dock never sits with nothing selected. */
function isMobileActive(href: string, pathname: string): boolean {
  if (href === '/dashboard') return pathname === '/dashboard' || pathname.startsWith('/houses');
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Houses listed under "My Houses" in the rail; more than this and the list links to the dashboard. */
const MAX_RAIL_HOUSES = 5;

/**
 * Rail items: the main sections, with your houses nested under "My Houses"
 * (one indent level, which is what gives the rail its bends).
 */
function buildRail(houses: { id: string; name: string }[]): RailTocItem[] {
  const [home, ...rest] = navItems;
  return [
    { id: home.href, label: home.label, href: home.href },
    ...houses.slice(0, MAX_RAIL_HOUSES).map((h) => ({
      id: `house-${h.id}`,
      label: h.name,
      href: `/houses/${h.id}`,
      depth: 1,
    })),
    ...rest.map((item) => ({ id: item.href, label: item.label, href: item.href })),
  ];
}

/** The rail item for this route, or -1 for pages that aren't in the menu (e.g. Settings). */
function activeRailIndex(items: RailTocItem[], pathname: string): number {
  // Deepest match wins, so /houses/abc/chores/xyz highlights house "abc".
  let best = -1;
  let bestLength = 0;
  items.forEach((item, i) => {
    const href = item.href ?? '';
    if ((pathname === href || pathname.startsWith(`${href}/`)) && href.length > bestLength) {
      best = i;
      bestLength = href.length;
    }
  });
  // A house that isn't listed in the rail still belongs under "My Houses".
  if (best === -1 && pathname.startsWith('/houses/')) return 0;
  return best;
}

function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? '') + (words[1]?.[0] ?? '')).toUpperCase() || '?';
}

/**
 * Collapsed state, remembered per browser. Ctrl/⌘+B toggles it.
 * `ready` stays false for the first frame so a remembered collapse doesn't animate on load.
 */
function useCollapsedSidebar() {
  const [collapsed, setCollapsed] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(STORAGE_KEY) === '1');
    } catch {}
    const frame = requestAnimationFrame(() => {
      setReady(true);
      document.documentElement.dataset.sidebarReady = '';
    });
    return () => {
      cancelAnimationFrame(frame);
      delete document.documentElement.dataset.sidebarReady;
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--sidebar-w', `${collapsed ? COLLAPSED_W : EXPANDED_W}px`);
    return () => {
      root.style.removeProperty('--sidebar-w');
    };
  }, [collapsed]);

  const toggle = useCallback(() => {
    setCollapsed((c) => {
      try {
        localStorage.setItem(STORAGE_KEY, c ? '0' : '1');
      } catch {}
      return !c;
    });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // e.key can be undefined (e.g. Chrome fires keydown on autofill without a key)
      if (e.key?.toLowerCase() !== 'b' || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      e.preventDefault();
      toggle();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle]);

  return { collapsed, toggle, ready };
}

/** Hover/focus label for icon-only controls. */
function Tip({ label, side = 'right', children }: { label: ReactNode; side?: 'right' | 'top' | 'bottom'; children: ReactNode }) {
  return (
    <div className="group/tip relative flex">
      {children}
      <span
        role="tooltip"
        className={`pointer-events-none absolute z-[60] whitespace-nowrap rounded-lg bg-[#171717] px-2.5 py-1.5 text-xs font-medium text-white opacity-0 shadow-lg transition duration-150 group-hover/tip:opacity-100 group-has-[:focus-visible]/tip:opacity-100 ${
          side === 'right'
            ? 'left-full top-1/2 ml-3 -translate-x-1 -translate-y-1/2 group-hover/tip:translate-x-0 group-has-[:focus-visible]/tip:translate-x-0'
            : side === 'bottom'
              ? // right-aligned so it opens leftward and stays inside the (clipped) sidebar
                'right-0 top-full mt-1.5 -translate-y-1 group-hover/tip:translate-y-0 group-has-[:focus-visible]/tip:translate-y-0'
              : 'bottom-full left-1/2 mb-2 -translate-x-1/2 translate-y-1 group-hover/tip:translate-y-0 group-has-[:focus-visible]/tip:translate-y-0'
        }`}
      >
        {label}
      </span>
    </div>
  );
}

function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="ml-2 rounded border border-white/20 bg-white/10 px-1 py-px font-sans text-[10px] font-medium text-white/80">
      {children}
    </kbd>
  );
}

function Avatar({ name, src, size = 36 }: { name?: string; src?: string | null; size?: number }) {
  const initial = name?.[0]?.toUpperCase() ?? '?';
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      className="shrink-0 rounded-full object-cover ring-1 ring-black/5"
      style={{ width: size, height: size }}
    />
  ) : (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#3a3a3a] to-[#0d0d0d] text-[13px] font-semibold text-white ring-1 ring-black/5"
      style={{ width: size, height: size }}
    >
      {initial}
    </span>
  );
}

function LogoMark({ className = '' }: { className?: string }) {
  return (
    <span
      className={`grid h-9 w-9 shrink-0 place-items-center rounded-[11px] bg-gradient-to-b from-[#2b2b2b] to-[#0a0a0a] text-white shadow-[0_1px_2px_rgba(0,0,0,0.25),inset_0_1px_0_rgba(255,255,255,0.12)] ${className}`}
    >
      <Icon name="roofing" size={18} />
    </span>
  );
}

/**
 * Panel glyph: a window with a sidebar pane. The divider sits where the sidebar is
 * and, on hover of the parent `group/toggle`, leans the way a click will move it.
 */
function SidebarGlyph({ collapsed, size = 18 }: { collapsed: boolean; size?: number }) {
  const clip = `sb-glyph-${useId().replace(/[^\w-]/g, '')}`;
  // divider x in the 20-unit viewBox: wide pane when expanded, slim when collapsed
  const at = collapsed ? 6.25 : 8.5;
  const lean = collapsed ? 'group-hover/toggle:translate-x-[1.5px]' : 'group-hover/toggle:-translate-x-[1.5px]';
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" fill="none" aria-hidden className="overflow-visible">
      <clipPath id={clip}>
        <rect x="2.5" y="3.5" width="15" height="13" rx="3.25" />
      </clipPath>
      <g clipPath={`url(#${clip})`}>
        <rect
          x="2.5"
          y="3.5"
          height="13"
          width={at - 2.5}
          fill="currentColor"
          className={`opacity-[0.14] transition-[width,transform] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${lean}`}
        />
      </g>
      <rect x="2.5" y="3.5" width="15" height="13" rx="3.25" stroke="currentColor" strokeWidth="1.5" />
      <line
        x1={at}
        x2={at}
        y1="3.5"
        y2="16.5"
        stroke="currentColor"
        strokeWidth="1.5"
        className={`transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${lean}`}
      />
      {/* two short "menu" ticks in the pane */}
      {!collapsed && (
        <g stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" className={`transition-transform duration-300 ${lean}`}>
          <line x1="4.6" x2="6.4" y1="7" y2="7" />
          <line x1="4.6" x2="6.4" y1="9.5" y2="9.5" />
        </g>
      )}
    </svg>
  );
}

const fade = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: 0.18, delay: 0.08 } },
  exit: { opacity: 0, transition: { duration: 0.1 } },
};

export default function Sidebar() {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const { collapsed, toggle, ready } = useCollapsedSidebar();
  const [mod, setMod] = useState('Ctrl');

  useEffect(() => {
    if (/Mac|iPhone|iPad/.test(navigator.platform)) setMod('⌘');
  }, []);

  // Same query as the My Tasks page, so the list is shared from cache.
  const { data: houses = [] } = useQuery({
    queryKey: ['houses'],
    queryFn: async () => (await housesApi.list()).data.data ?? [],
    enabled: !!user,
  });
  const railItems = useMemo(() => buildRail(houses), [houses]);
  const activeRail = activeRailIndex(railItems, pathname);
  // A house page shows its own section dock on phones (see HouseTabs), so this one steps aside.
  const houseDock = /^\/houses\/[^/]+\/?$/.test(pathname);
  const onProfile = pathname === '/profile';
  const houseCount = houses.length;

  return (
    <>
      {/* Desktop sidebar */}
      <aside
        id="app-sidebar"
        aria-label="Sidebar"
        style={{ width: collapsed ? COLLAPSED_W : EXPANDED_W }}
        className={`glass-thick fixed left-0 top-0 z-50 hidden h-screen flex-col !rounded-none !border-y-0 !border-l-0 md:flex ${
          ready ? 'transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none' : ''
        }`}
      >
        <AnimatePresence mode="wait" initial={false}>
          {collapsed ? (
            <motion.div key="collapsed" {...fade} className="flex h-full flex-col items-center py-5">
              {/* Logo doubles as the expand button */}
              <Tip label={<>Expand<Kbd>{mod} B</Kbd></>}>
                <button
                  type="button"
                  onClick={toggle}
                  aria-controls="app-sidebar"
                  aria-expanded={false}
                  aria-label="Expand sidebar"
                  className="group/toggle relative rounded-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black/20"
                >
                  <LogoMark className="transition-opacity duration-150 group-hover/toggle:opacity-0 group-focus-visible/toggle:opacity-0" />
                  <span className="absolute inset-0 grid place-items-center rounded-[11px] glass-chip text-[#171717] opacity-0 transition-opacity duration-150 group-hover/toggle:opacity-100 group-focus-visible/toggle:opacity-100">
                    <SidebarGlyph collapsed />
                  </span>
                </button>
              </Tip>

              <div className="my-5 h-px w-8 bg-[#EFEFEF]" />

              <nav aria-label="Menu" className="flex flex-col items-center gap-1">
                {railItems.map((item, i) => {
                  const active = i === activeRail;
                  const isHouse = (item.depth ?? 0) > 0;
                  const prevIsHouse = (railItems[i - 1]?.depth ?? 0) > 0;
                  const nextIsHouse = (railItems[i + 1]?.depth ?? 0) > 0;
                  return (
                    <Tip key={item.id} label={item.label}>
                      <Link
                        href={item.href!}
                        aria-label={item.label}
                        aria-current={active ? 'page' : undefined}
                        className={`relative grid place-items-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black/20 ${
                          isHouse
                            ? 'h-9 w-9 rounded-[10px] text-[11px] font-semibold tracking-wide'
                            : 'h-10 w-10 rounded-xl'
                        } ${active ? 'text-white' : 'text-[#8A8A8A] hover:bg-neutral-100 hover:text-[#171717]'}`}
                      >
                        {/* dashed spine tying the houses to "My Houses", echoing the rail */}
                        {isHouse && (
                          <span
                            aria-hidden
                            className={`absolute left-1/2 w-px -translate-x-1/2 [background-image:repeating-linear-gradient(to_bottom,#D4D4D4_0_2px,transparent_2px_5px)] ${
                              prevIsHouse ? '-top-1' : '-top-2'
                            } ${nextIsHouse ? '-bottom-1' : 'bottom-1/2'} -z-0`}
                          />
                        )}
                        {active && (
                          <motion.span
                            layoutId="sidebar-rail-active"
                            className="absolute inset-0 rounded-[inherit] bg-[#171717] shadow-[0_4px_12px_-4px_rgba(0,0,0,0.45)]"
                            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                          />
                        )}
                        {isHouse ? (
                          <span
                            className={`relative z-10 grid h-full w-full place-items-center rounded-[inherit] ${
                              active ? '' : 'border border-[#E5E5E5] bg-white/70'
                            }`}
                          >
                            {initialsOf(item.label)}
                          </span>
                        ) : (
                          <span className="relative z-10">
                            <Icon name={iconFor[item.href!] ?? 'dashboard'} size={20} />
                          </span>
                        )}
                      </Link>
                    </Tip>
                  );
                })}
              </nav>

              <div className="mt-auto flex flex-col items-center gap-1">
                <Tip label="Settings">
                  <Link
                    href="/profile"
                    aria-label="Settings"
                    aria-current={onProfile ? 'page' : undefined}
                    className={`grid h-10 w-10 place-items-center rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black/20 ${
                      onProfile ? 'bg-neutral-100 text-[#171717]' : 'text-[#8A8A8A] hover:bg-neutral-100 hover:text-[#171717]'
                    }`}
                  >
                    <Icon name="settings" size={20} />
                  </Link>
                </Tip>
                <Tip label="Log out">
                  <button
                    type="button"
                    onClick={logout}
                    aria-label="Log out"
                    className="grid h-10 w-10 place-items-center rounded-xl text-[#8A8A8A] transition-colors hover:bg-red-50 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black/20"
                  >
                    <Icon name="logout" size={20} />
                  </button>
                </Tip>
                <div className="my-2 h-px w-8 bg-[#EFEFEF]" />
                <Tip label={user?.name ?? 'Profile'}>
                  <Link
                    href="/profile"
                    aria-label="Profile"
                    className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black/20"
                  >
                    <Avatar name={user?.name} src={user?.avatarUrl} />
                  </Link>
                </Tip>
              </div>
            </motion.div>
          ) : (
            // Clipped to the sidebar so it never spills over the page while the width animates.
            <motion.div key="expanded" {...fade} className="absolute inset-0 overflow-hidden">
              <div className="flex h-full w-64 flex-col">
                {/* Brand + collapse */}
                <div className="mx-3 mt-4 flex items-center gap-1">
                <Link
                  href="/dashboard"
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black/20"
                >
                  <LogoMark />
                  <span className="min-w-0 leading-tight">
                    <span className="block text-[17px] font-bold tracking-tight text-[#171717]">Roomies</span>
                    <span className="block truncate text-xs text-[#8A8A8A]">
                      {houseCount === 0
                        ? 'Shared living, sorted'
                        : `${houseCount} ${houseCount === 1 ? 'house' : 'houses'}`}
                    </span>
                  </span>
                </Link>
                <Tip side="bottom" label={<>Collapse<Kbd>{mod} B</Kbd></>}>
                  <button
                    type="button"
                    onClick={toggle}
                    aria-controls="app-sidebar"
                    aria-expanded
                    aria-label="Collapse sidebar"
                    className="group/toggle grid h-8 w-8 place-items-center rounded-lg text-[#A3A3A3] transition-colors hover:bg-neutral-100 hover:text-[#171717] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black/20"
                  >
                    <SidebarGlyph collapsed={false} />
                  </button>
                </Tip>
                </div>

                <div className="mx-5 my-5 h-px bg-[#EFEFEF]" />

                {/* Nav — Rare UI rail: the plane flies to the page you're on */}
                <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-4">
                  <RailToc
                    title="Menu"
                    className="w-full text-[15px] [&_[data-slot=rail-toc-list]_a]:truncate [&_[data-slot=rail-toc-list]_a]:py-2 [&_[data-slot=rail-toc-title]]:text-[11px] [&_[data-slot=rail-toc-title]]:font-semibold [&_[data-slot=rail-toc-title]]:uppercase [&_[data-slot=rail-toc-title]]:tracking-[0.08em] [&_[data-slot=rail-toc-title]]:text-[#A3A3A3]"
                    indent={18}
                    items={railItems}
                    activeIndex={activeRail}
                  />
                </div>

                {/* Account */}
                <div className="p-3">
                  <div className="rounded-2xl glass-inset p-1.5">
                    <Link
                      href="/profile"
                      className="flex items-center gap-3 rounded-xl p-2 transition-colors hover:bg-white/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black/20"
                    >
                      <Avatar name={user?.name} src={user?.avatarUrl} />
                      <span className="min-w-0 leading-tight">
                        <span className="block truncate text-sm font-semibold text-[#171717]">
                          {user?.name ?? 'Guest'}
                        </span>
                        <span className="block truncate text-xs text-[#8A8A8A]">{user?.email ?? ''}</span>
                      </span>
                    </Link>
                    <div className="mt-1 grid grid-cols-2 gap-1">
                      <Link
                        href="/profile"
                        aria-current={onProfile ? 'page' : undefined}
                        className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black/20 ${
                          onProfile
                            ? 'bg-white/90 text-[#171717] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                            : 'text-[#737373] hover:bg-white/70 hover:text-[#171717]'
                        }`}
                      >
                        <Icon name="settings" size={15} />
                        Settings
                      </Link>
                      <button
                        type="button"
                        onClick={logout}
                        className="flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium text-[#737373] transition-colors hover:bg-white/70 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black/20"
                      >
                        <Icon name="logout" size={15} />
                        Log out
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </aside>

      {/* Mobile: floating glass dock. Icons only; the active item grows into a labelled pill. */}
      {!houseDock && (
      <nav
        aria-label="Main"
        className="md:hidden fixed inset-x-0 z-50 flex justify-center px-4 pointer-events-none"
        style={{ bottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}
      >
        <div className="pointer-events-auto flex items-center gap-1 rounded-full glass-thick p-1.5">
          {mobileItems.map((item) => {
            const active = isMobileActive(item.href, pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-label={item.label}
                aria-current={active ? 'page' : undefined}
                className={`relative flex h-11 items-center justify-center rounded-full text-sm font-semibold transition-colors ${
                  active ? 'px-4 text-white' : 'w-11 text-[#737373] active:text-[#171717]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="mobile-dock-pill"
                    className="absolute inset-0 rounded-full bg-[#171717]"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  />
                )}
                <span className="relative z-10 flex items-center gap-2">
                  <Icon name={item.icon} size={20} />
                  {active && (
                    <motion.span
                      initial={{ opacity: 0, x: -4 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.2, delay: 0.05 }}
                      className="whitespace-nowrap"
                    >
                      {item.label}
                    </motion.span>
                  )}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>
      )}
    </>
  );
}
