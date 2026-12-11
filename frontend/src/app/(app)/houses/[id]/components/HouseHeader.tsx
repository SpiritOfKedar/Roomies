'use client';

import clsx from 'clsx';
import { Settings } from 'lucide-react';
import BellToggle from '@/components/ui/reactbits/bell-toggle';
import type { House, HouseMember } from '@/types';

type Props = {
  house: House;
  members: HouseMember[];
  isAdmin: boolean;
  viewerId?: string;
  alertsEnabled: boolean;
  onAlertsChange: (on: boolean) => void;
  needsCount: number;
  /** Opens the members panel (invite, roles, away, leave) */
  onOpenMembers: () => void;
  /** Admins: opens house settings (rename, invite code, delete) */
  onOpenSettings?: () => void;
};

const MAX_AVATARS = 4;

/**
 * House page header: the house name and a one-line summary on the left;
 * alerts and the members button on the right. Everything about people
 * (inviting, roles, away, leaving) lives behind the members button.
 */
export default function HouseHeader({
  house,
  members,
  isAdmin,
  viewerId,
  alertsEnabled,
  onAlertsChange,
  needsCount,
  onOpenMembers,
  onOpenSettings,
}: Props) {
  const current = members.filter((m) => m.status !== 'inactive');
  // You first, so your own avatar is always in the stack.
  const ordered = [...current].sort((a, b) => (a.userId === viewerId ? -1 : b.userId === viewerId ? 1 : 0));
  const shown = ordered.slice(0, MAX_AVATARS);
  const extra = ordered.length - shown.length;
  const away = current.filter((m) => m.status === 'on_leave').length;

  const summary = [
    `${current.length} ${current.length === 1 ? 'roommate' : 'roommates'}`,
    away > 0 && `${away} away`,
    isAdmin && 'you’re an admin',
  ]
    .filter(Boolean)
    .join(' · ');

  // Wraps on phones: the actions drop under the name instead of squeezing it.
  return (
    <header className="mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <div className="flex min-w-[14rem] flex-1 items-center gap-4">
        <div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-neutral-900 text-lg font-bold text-white md:size-14 md:rounded-2xl md:text-xl">
          {house.name[0]?.toUpperCase() ?? '?'}
        </div>
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-bold tracking-tight text-neutral-900 md:text-3xl">{house.name}</h1>
          <p className="mt-0.5 truncate text-sm text-neutral-500">{summary}</p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <BellToggle
          pressed={alertsEnabled}
          onChange={onAlertsChange}
          offLabel="Alerts off"
          onLabel="Alerts on"
          label={
            alertsEnabled
              ? `Alerts on${needsCount ? `, ${needsCount} waiting on you` : ''}. Turn off`
              : 'Alerts off. Turn on'
          }
          badge
          count={needsCount}
          color="#171717"
          background="rgba(255,255,255,0.58)"
          onColor="#ffffff"
          onBackground="#171717"
          size="sm"
        />
        <button
          type="button"
          onClick={onOpenMembers}
          aria-label={`Members, ${current.length}`}
          className="inline-flex h-9 items-center gap-2 rounded-full glass-chip p-1 text-[13px] sm:pr-3.5 font-semibold text-neutral-900 transition-colors hover:bg-white/90"
        >
          <span className="flex -space-x-1.5">
            {shown.map((m) => (
              <span
                key={m.userId}
                aria-hidden
                className={clsx(
                  'flex size-7 items-center justify-center rounded-full text-[11px] font-bold ring-2 ring-white',
                  m.userId === viewerId ? 'bg-neutral-900 text-white' : 'bg-neutral-200 text-neutral-700',
                  m.status === 'on_leave' && 'opacity-50',
                )}
              >
                {m.user?.name?.[0]?.toUpperCase() ?? '?'}
              </span>
            ))}
            {extra > 0 && (
              <span
                aria-hidden
                className="flex size-7 items-center justify-center rounded-full bg-neutral-100 text-[10px] font-bold text-neutral-600 ring-2 ring-white"
              >
                +{extra}
              </span>
            )}
          </span>
          <span className="hidden sm:inline">Members</span>
        </button>
        {isAdmin && onOpenSettings && (
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="House settings"
            title="House settings"
            className="grid size-9 place-items-center rounded-full glass-chip text-neutral-700 transition-colors hover:bg-white/90 hover:text-neutral-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black/20"
          >
            <Settings className="size-[18px]" aria-hidden />
          </button>
        )}
      </div>
    </header>
  );
}
