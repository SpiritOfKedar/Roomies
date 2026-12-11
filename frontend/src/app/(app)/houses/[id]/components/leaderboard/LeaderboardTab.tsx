'use client';

import { UserPlus } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useHouseLeaderboard } from './useHouseLeaderboard';
import LeaderboardRankList, { LeaderboardPodium, pointsOf, standingLine } from './LeaderboardRankList';
import Loader from '@/components/ui/Loader';
import EmptyState from '@/components/ui/EmptyState';
import ErrorState from '@/components/ui/ErrorState';

interface Props {
  houseId: string;
  /** Opens the members panel, where admins share the invite code */
  onInvite?: () => void;
  canInvite?: boolean;
}

export default function LeaderboardTab({ houseId, onInvite, canInvite }: Props) {
  const { user } = useAuth();
  const leaderboardQ = useHouseLeaderboard(houseId);
  const { data: entries = [], isLoading } = leaderboardQ;

  if (leaderboardQ.isError && !leaderboardQ.data) {
    return (
      <ErrorState
        title="Couldn't load the leaderboard"
        onRetry={() => leaderboardQ.refetch()}
        retrying={leaderboardQ.isFetching}
      />
    );
  }
  if (isLoading) return <Loader label="Loading leaderboard" />;

  if (entries.length === 0) {
    return (
      <EmptyState title="No scores yet" description="Points appear here once housemates finish approved turns." />
    );
  }

  const solo = entries.length === 1;
  const podium = entries.length >= 3 && pointsOf(entries[0]) > 0;

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h2 className="text-lg font-semibold tracking-tight text-neutral-900">
          {solo ? 'Just you so far' : standingLine(entries, user?.id)}
        </h2>
        <p className="mt-1 text-sm text-neutral-500">Points from finished turns, minus unpaid penalties.</p>
      </header>

      {podium && <LeaderboardPodium entries={entries} currentUserId={user?.id} />}
      <LeaderboardRankList entries={entries} currentUserId={user?.id} offset={podium ? 3 : 0} />

      {solo && (
        <div className="flex flex-col items-start gap-4 rounded-2xl border border-dashed border-neutral-300 p-5 sm:flex-row sm:items-center">
          <div aria-hidden className="flex -space-x-2">
            {[0, 1, 2].map((n) => (
              <span
                key={n}
                className="flex size-9 items-center justify-center rounded-full border border-dashed border-neutral-300 bg-white/60 text-sm font-semibold text-neutral-300"
              >
                ?
              </span>
            ))}
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-neutral-900">A race needs runners</p>
            <p className="mt-0.5 text-sm text-neutral-500">
              Bring your housemates in and every finished turn counts toward the standings.
            </p>
          </div>
          {onInvite && (
            <button type="button" onClick={onInvite} className="btn-primary inline-flex shrink-0 items-center gap-2">
              <UserPlus className="size-4" />
              {canInvite ? 'Invite housemates' : 'View members'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
