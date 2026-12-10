'use client';

import { useAuth } from '@/hooks/useAuth';
import { useHouseLeaderboard } from './useHouseLeaderboard';
import LeaderboardRankList, { standingLine } from './LeaderboardRankList';
import Loader from '@/components/ui/Loader';
import EmptyState from '@/components/ui/EmptyState';

interface Props {
  houseId: string;
}

export default function LeaderboardTab({ houseId }: Props) {
  const { user } = useAuth();
  const { data: entries = [], isLoading } = useHouseLeaderboard(houseId);

  if (isLoading) return <Loader label="Loading leaderboard" />;

  if (entries.length === 0) {
    return (
      <EmptyState title="No scores yet" description="Points appear here once housemates finish approved turns." />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
        <p className="font-semibold text-neutral-900">{standingLine(entries, user?.id)}</p>
        <p className="text-sm text-neutral-500">Points from finished turns, minus unpaid penalties</p>
      </div>
      <LeaderboardRankList entries={entries} currentUserId={user?.id} />
    </div>
  );
}
