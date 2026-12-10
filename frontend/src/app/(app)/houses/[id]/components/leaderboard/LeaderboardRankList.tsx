'use client';

import { Crown } from 'lucide-react';
import { AnimatedCounter } from '@/components/ui/rare/animated-counter';
import type { LeaderboardEntry } from './types';

export const pointsOf = (e: LeaderboardEntry) => e.totalPoints ?? e.score ?? 0;
export const nameOf = (e: LeaderboardEntry) => e.user?.name ?? e.name ?? 'Member';

/** Standard competition ranks: equal points share a rank (1, 2, 2, 4). */
export function ranksOf(entries: LeaderboardEntry[]): number[] {
  const ranks: number[] = [];
  entries.forEach((e, i) => {
    ranks.push(i > 0 && pointsOf(e) === pointsOf(entries[i - 1]) ? ranks[i - 1] : i + 1);
  });
  return ranks;
}

const pts = (n: number) => `${n} ${n === 1 ? 'point' : 'points'}`;

/** Where the viewer stands, in one sentence. */
export function standingLine(entries: LeaderboardEntry[], userId?: string): string {
  const ranks = ranksOf(entries);
  const i = entries.findIndex((e) => e.userId === userId);
  if (entries.length === 1) return 'Just you so far. Invite your housemates to start the race.';
  if (i < 0) return `${entries.length} members ranked by points.`;
  const mine = pointsOf(entries[i]);
  const top = pointsOf(entries[0]);
  if (top === 0) return 'Nobody has scored yet. Finish a turn to take the lead.';
  if (ranks[i] === 1) {
    const tied = entries.filter((e, j) => j !== i && pointsOf(e) === mine).length;
    if (tied > 0) return `You're tied for first.`;
    return `You're in the lead, ${pts(mine - pointsOf(entries[1]))} ahead of ${nameOf(entries[1])}.`;
  }
  const ahead = entries[ranks[i] - 2];
  return `You're #${ranks[i]} of ${entries.length}, ${pts(pointsOf(ahead) - mine)} behind ${nameOf(ahead)}.`;
}

/** Gold, silver and bronze for the top three, once anyone has scored. */
const MEDAL: Record<number, string> = {
  1: 'bg-amber-100 text-amber-700 ring-amber-200',
  2: 'bg-slate-100 text-slate-600 ring-slate-200',
  3: 'bg-orange-100 text-orange-700 ring-orange-200',
};

function RankBadge({ rank, scored }: { rank: number; scored: boolean }) {
  if (!scored) {
    return <span className="w-7 shrink-0 text-center text-sm font-semibold text-neutral-300">–</span>;
  }
  const medal = MEDAL[rank];
  return (
    <span
      className={`flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums ${
        medal ? `ring-1 ${medal}` : 'text-neutral-400'
      }`}
    >
      {rank}
    </span>
  );
}

export function Avatar({ name, isMe, size = 'md' }: { name: string; isMe: boolean; size?: 'md' | 'lg' }) {
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-full font-bold ${
        size === 'lg' ? 'size-14 text-lg' : 'size-10 text-sm'
      } ${isMe ? 'bg-neutral-900 text-white' : 'bg-neutral-100 text-neutral-700'}`}
    >
      {name[0]?.toUpperCase() ?? '?'}
    </span>
  );
}

function YouTag() {
  return (
    <span className="shrink-0 rounded-full bg-neutral-900 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">
      You
    </span>
  );
}

interface Props {
  /** Sorted by points, highest first */
  entries: LeaderboardEntry[];
  currentUserId?: string;
  /** Optional extra line per member, e.g. which house they're in */
  detailOf?: (entry: LeaderboardEntry) => string | undefined;
  /** Skip this many leading entries (already shown on the podium); ranks stay as in the full list */
  offset?: number;
}

/** One row per member: rank, name, progress against the leader, and the points. */
export default function LeaderboardRankList({ entries, currentUserId, detailOf, offset = 0 }: Props) {
  if (entries.length <= offset) return null;

  const ranks = ranksOf(entries);
  const top = Math.max(...entries.map(pointsOf), 0);
  const scored = top > 0;
  // A bar against the leader only means something once there's a race.
  const showBars = scored && entries.length > 1;

  return (
    <ol className="glass-inset divide-y divide-neutral-100 overflow-hidden rounded-2xl">
      {entries.slice(offset).map((entry, j) => {
        const i = j + offset;
        const isMe = entry.userId === currentUserId;
        const name = nameOf(entry);
        const points = pointsOf(entry);
        const share = scored ? Math.max(0, points) / top : 0;
        const detail = detailOf?.(entry);

        return (
          <li
            key={entry.userId}
            className={`flex items-center gap-3 px-4 py-3.5 sm:gap-4 sm:px-5 ${isMe ? 'bg-neutral-50' : ''}`}
          >
            <RankBadge rank={ranks[i]} scored={scored} />
            <Avatar name={name} isMe={isMe} />

            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-2">
                <p className="truncate font-semibold text-neutral-900">{name}</p>
                {isMe && <YouTag />}
              </div>
              <p className="mt-0.5 truncate text-sm text-neutral-500">
                {entry.completedTasks} {entry.completedTasks === 1 ? 'task' : 'tasks'} done
                {entry.penaltyPoints > 0 && (
                  <span className="text-red-600"> · −{entry.penaltyPoints} penalty</span>
                )}
                {detail && <span> · {detail}</span>}
              </p>
              {showBars && (
                <div aria-hidden className="mt-2 h-1 max-w-sm overflow-hidden rounded-full bg-neutral-100">
                  <div
                    className={`h-full rounded-full transition-[width] duration-700 ${
                      isMe ? 'bg-neutral-900' : 'bg-neutral-400'
                    }`}
                    style={{ width: `${share * 100}%` }}
                  />
                </div>
              )}
            </div>

            <div className="flex shrink-0 items-baseline gap-1">
              <AnimatedCounter value={points} className="text-xl font-bold tabular-nums text-neutral-900" />
              <span className="text-xs font-medium text-neutral-400">pts</span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/** The top three on steps, leader in the middle. Only worth showing once three people are racing. */
export function LeaderboardPodium({ entries, currentUserId }: Omit<Props, 'detailOf' | 'offset'>) {
  const ranks = ranksOf(entries);
  const top3 = entries.slice(0, 3).map((entry, i) => ({ entry, rank: ranks[i] }));
  // Visual order: 2nd, 1st, 3rd
  const order = [top3[1], top3[0], top3[2]];
  const step = ['min-h-36', 'min-h-44', 'min-h-32'];

  return (
    <ol className="grid grid-cols-3 items-end gap-2 sm:gap-3">
      {order.map(({ entry, rank }, k) => {
        const isMe = entry.userId === currentUserId;
        const name = nameOf(entry);
        const leader = k === 1;
        return (
          <li
            key={entry.userId}
            className={`glass-inset flex flex-col items-center justify-end rounded-2xl px-2 pb-4 pt-5 text-center sm:px-4 ${step[k]} ${
              isMe ? 'ring-1 ring-neutral-900/15' : ''
            }`}
          >
            {leader && <Crown aria-hidden className="mb-1.5 size-5 text-amber-500" strokeWidth={2.25} />}
            <div className="relative">
              <Avatar name={name} isMe={isMe} size={leader ? 'lg' : 'md'} />
              <span
                className={`absolute -bottom-1 -right-1 flex size-5 items-center justify-center rounded-full text-[10px] font-bold ring-2 ring-white ${
                  MEDAL[rank] ?? 'bg-neutral-100 text-neutral-500'
                }`}
              >
                {rank}
              </span>
            </div>
            <p className="mt-3 flex w-full min-w-0 items-center justify-center gap-1.5 text-sm font-semibold text-neutral-900">
              <span className="truncate">{name}</span>
              {isMe && <YouTag />}
            </p>
            <div className="mt-1 flex items-baseline gap-1">
              <AnimatedCounter
                value={pointsOf(entry)}
                className={`font-bold tabular-nums text-neutral-900 ${leader ? 'text-2xl' : 'text-xl'}`}
              />
              <span className="text-xs font-medium text-neutral-400">pts</span>
            </div>
            <p className="mt-0.5 hidden text-xs text-neutral-500 sm:block">
              {entry.completedTasks} {entry.completedTasks === 1 ? 'task' : 'tasks'} done
            </p>
          </li>
        );
      })}
    </ol>
  );
}
