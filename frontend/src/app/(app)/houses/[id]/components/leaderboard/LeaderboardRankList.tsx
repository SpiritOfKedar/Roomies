'use client';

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

interface Props {
  /** Sorted by points, highest first */
  entries: LeaderboardEntry[];
  currentUserId?: string;
  /** Optional extra line per member, e.g. which house they're in */
  detailOf?: (entry: LeaderboardEntry) => string | undefined;
}

/** One row per member: rank, name, a bar against the leader's points, and the points. */
export default function LeaderboardRankList({ entries, currentUserId, detailOf }: Props) {
  if (entries.length === 0) return null;

  const ranks = ranksOf(entries);
  const top = Math.max(...entries.map(pointsOf), 0);

  return (
    <ol className="divide-y divide-neutral-100 rounded-xl border border-neutral-200">
      {entries.map((entry, i) => {
        const rank = ranks[i];
        const isMe = entry.userId === currentUserId;
        const name = nameOf(entry);
        const points = pointsOf(entry);
        const share = top > 0 ? Math.max(0, points) / top : 0;
        const detail = detailOf?.(entry);

        return (
          <li
            key={entry.userId}
            className={`flex items-center gap-4 px-4 py-3.5 ${isMe ? 'bg-neutral-50' : ''}`}
          >
            <span
              className={`w-6 shrink-0 text-center text-sm font-bold tabular-nums ${
                rank === 1 && points > 0 ? 'text-amber-600' : 'text-neutral-400'
              }`}
            >
              {rank}
            </span>

            <span
              aria-hidden
              className={`flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                isMe ? 'bg-neutral-900 text-white' : 'bg-neutral-100 text-neutral-700'
              }`}
            >
              {name[0]?.toUpperCase() ?? '?'}
            </span>

            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold text-neutral-900">
                {name}
                {isMe && <span className="ml-1.5 text-sm font-medium text-neutral-400">you</span>}
              </p>
              <p className="mt-0.5 truncate text-sm text-neutral-500">
                {entry.completedTasks} {entry.completedTasks === 1 ? 'task' : 'tasks'} done
                {entry.penaltyPoints > 0 && (
                  <span className="text-red-600"> · −{entry.penaltyPoints} penalty</span>
                )}
                {detail && <span> · {detail}</span>}
              </p>
            </div>

            <div aria-hidden className="hidden h-1.5 w-32 shrink-0 overflow-hidden rounded-full bg-neutral-100 sm:block lg:w-48">
              <div
                className={`h-full rounded-full ${isMe ? 'bg-neutral-900' : 'bg-neutral-400'}`}
                style={{ width: `${share * 100}%` }}
              />
            </div>

            <div className="w-16 shrink-0 text-right">
              <AnimatedCounter value={points} className="text-lg font-bold tabular-nums text-neutral-900" />
              <p className="text-[11px] font-medium text-neutral-400">pts</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
