'use client';
import { useState, useMemo } from 'react';
import Link from 'next/link';
import { useQueries, useQuery } from '@tanstack/react-query';
import { ArrowRight, Home } from 'lucide-react';
import { housesApi, leaderboardApi } from '@/lib/endpoints';
import { queryKeys } from '@/lib/query-keys';
import type { House, LeaderboardEntry } from '@/types';
import { useAuth } from '@/hooks/useAuth';
import Loader from '@/components/ui/Loader';
import EmptyState from '@/components/ui/EmptyState';
import ErrorState from '@/components/ui/ErrorState';
import LeaderboardRankList, {
  pointsOf,
  ranksOf,
  standingLine,
} from '../houses/[id]/components/leaderboard/LeaderboardRankList';

function SectionTitle({ children, count }: { children: React.ReactNode; count?: number }) {
  return (
    <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-neutral-500">
      {children}
      {count != null && <span className="ml-1.5 text-neutral-400">{count}</span>}
    </h2>
  );
}

function memberCount(h: House) {
  const n = (h.members ?? []).filter((m) => m.status !== 'inactive').length;
  return `${n} ${n === 1 ? 'member' : 'members'}`;
}

export default function CommunityPage() {
  const { user } = useAuth();
  const [activeHouse, setActiveHouse] = useState<string>('all');

  // Same queries (and cache) as the sidebar and each house's Leaderboard tab.
  const housesQ = useQuery({
    queryKey: ['houses'],
    queryFn: async () => (await housesApi.list()).data.data ?? [],
  });
  const houses = useMemo(() => housesQ.data ?? [], [housesQ.data]);
  const leaderboardQs = useQueries({
    queries: houses.map((h) => ({
      queryKey: queryKeys.leaderboard(h.id),
      queryFn: async () => (await leaderboardApi.get(h.id)).data.data ?? [],
    })),
  });
  const houseLeaderboards = useMemo(
    () =>
      new Map<string, LeaderboardEntry[]>(
        houses.flatMap((h, i) => (leaderboardQs[i]?.data ? [[h.id, leaderboardQs[i].data!] as const] : [])),
      ),
    [houses, leaderboardQs],
  );
  const loading = housesQ.isLoading || leaderboardQs.some((q) => q.isLoading && !q.data);
  // Houses whose scores couldn't be loaded, so the rankings would be incomplete.
  const failedBoards = houses.filter((_, i) => leaderboardQs[i]?.isError && !leaderboardQs[i]?.data);
  const retryBoards = () =>
    leaderboardQs.forEach((q) => {
      if (q.isError) void q.refetch();
    });

  const visibleHouses = useMemo(
    () => (activeHouse === 'all' ? houses : houses.filter((h) => h.id === activeHouse)),
    [houses, activeHouse],
  );

  // One leaderboard for the selected house, or everyone's points summed across houses.
  const leaderboard = useMemo((): LeaderboardEntry[] => {
    if (activeHouse !== 'all') return houseLeaderboards.get(activeHouse) ?? [];
    const merged = new Map<string, LeaderboardEntry>();
    houseLeaderboards.forEach((entries) => {
      entries.forEach((entry) => {
        const existing = merged.get(entry.userId);
        merged.set(
          entry.userId,
          existing
            ? {
                ...existing,
                completedTasks: existing.completedTasks + entry.completedTasks,
                penaltyPoints: existing.penaltyPoints + entry.penaltyPoints,
                totalPoints: (existing.totalPoints ?? 0) + (entry.totalPoints ?? 0),
                score: (existing.score ?? 0) + (entry.score ?? 0),
              }
            : { ...entry },
        );
      });
    });
    return Array.from(merged.values()).sort((a, b) => pointsOf(b) - pointsOf(a));
  }, [activeHouse, houseLeaderboards]);

  // Current members of the houses in view, each listed once with the houses they share with you.
  const members = useMemo(() => {
    const byUser = new Map<string, { name: string; email: string; houses: string[] }>();
    visibleHouses.forEach((h) => {
      (h.members ?? [])
        .filter((m) => m.status !== 'inactive')
        .forEach((m) => {
          const existing = byUser.get(m.userId);
          if (existing) existing.houses.push(h.name);
          else byUser.set(m.userId, { name: m.user?.name ?? 'Unknown', email: m.user?.email ?? '', houses: [h.name] });
        });
    });
    // You first, then alphabetical.
    return Array.from(byUser.entries()).sort(([a, ma], [b, mb]) =>
      a === user?.id ? -1 : b === user?.id ? 1 : ma.name.localeCompare(mb.name),
    );
  }, [visibleHouses, user?.id]);

  const housesOf = useMemo(() => new Map(members.map(([id, m]) => [id, m.houses])), [members]);

  const visibleBoardsFailed =
    activeHouse === 'all' ? failedBoards.length > 0 : failedBoards.some((h) => h.id === activeHouse);

  const myIndex = leaderboard.findIndex((e) => e.userId === user?.id);
  const myRank = myIndex >= 0 ? ranksOf(leaderboard)[myIndex] : null;
  const myPoints = myIndex >= 0 ? pointsOf(leaderboard[myIndex]) : 0;

  const stats = [
    { label: activeHouse === 'all' ? 'Houses' : 'House', value: activeHouse === 'all' ? String(houses.length) : '1' },
    { label: 'Members', value: String(members.length) },
    { label: 'Your rank', value: !visibleBoardsFailed && myRank ? `#${myRank}` : '—' },
    { label: 'Your points', value: visibleBoardsFailed ? '—' : String(myPoints) },
  ];

  if (housesQ.isError && !housesQ.data) {
    return (
      <div className="glass rounded-2xl">
        <ErrorState
          title="Couldn't load your houses"
          onRetry={() => housesQ.refetch()}
          retrying={housesQ.isFetching}
        />
      </div>
    );
  }

  if (loading) return <Loader label="Loading community" />;

  if (houses.length === 0) {
    return (
      <EmptyState
        title="No houses yet"
        description="Create or join a house to see your housemates and how you rank."
        action={
          <Link href="/dashboard" className="btn-primary">
            Go to dashboard
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-black tracking-tight text-neutral-900">Community</h1>
          <p className="mt-1 text-sm text-neutral-500">Everyone you share a house with, and how you rank.</p>
        </div>

        {houses.length > 1 && (
          // Glass shell stays still; the row inside scrolls.
          <div className="max-w-full rounded-full glass-chip p-1">
          <div
            role="tablist"
            aria-label="Filter by house"
            className="flex max-w-full gap-1 overflow-x-auto rounded-full [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            {[{ id: 'all', name: 'All houses' }, ...houses].map((h) => {
              const active = activeHouse === h.id;
              return (
                <button
                  key={h.id}
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveHouse(h.id)}
                  className={`whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${
                    active ? 'bg-white text-neutral-900 shadow-sm' : 'text-neutral-500 hover:text-neutral-900'
                  }`}
                >
                  {h.name}
                </button>
              );
            })}
          </div>
          </div>
        )}
      </div>

      <dl className="grid grid-cols-2 overflow-hidden glass rounded-2xl md:grid-cols-4">
        {stats.map((s, i) => (
          <div
            key={s.label}
            className={`px-5 py-4 ${i % 2 === 1 ? 'border-l border-neutral-200' : ''} ${
              i >= 2 ? 'border-t border-neutral-200 md:border-t-0' : ''
            } ${i === 2 ? 'md:border-l' : ''}`}
          >
            <dt className="text-xs font-bold uppercase tracking-wider text-neutral-500">{s.label}</dt>
            <dd className="mt-1 text-2xl font-extrabold tabular-nums tracking-tight text-neutral-900">{s.value}</dd>
          </div>
        ))}
      </dl>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
        <section className="lg:col-span-2">
          <SectionTitle>Leaderboard</SectionTitle>
          {visibleBoardsFailed ? (
            <div className="glass rounded-2xl">
              <ErrorState
                compact
                title={
                  activeHouse === 'all' && failedBoards.length < houses.length
                    ? `Couldn't load scores for ${failedBoards.map((h) => h.name).join(', ')}`
                    : "Couldn't load the leaderboard"
                }
                description={
                  activeHouse === 'all' && failedBoards.length < houses.length
                    ? 'Rankings would be incomplete without them. Check your connection and try again.'
                    : 'Check your connection and try again.'
                }
                onRetry={retryBoards}
                retrying={leaderboardQs.some((q) => q.isError && q.isFetching)}
              />
            </div>
          ) : leaderboard.length === 0 ? (
            <div className="glass rounded-2xl">
              <EmptyState title="No scores yet" description="Finish turns in your houses to start earning points." />
            </div>
          ) : (
            <div>
              <p className="mb-3 text-sm text-neutral-600">{standingLine(leaderboard, user?.id)}</p>
              <LeaderboardRankList
                entries={leaderboard}
                currentUserId={user?.id}
                detailOf={
                  activeHouse === 'all' && houses.length > 1
                    ? (e) => housesOf.get(e.userId)?.join(', ')
                    : undefined
                }
              />
            </div>
          )}
        </section>

        <div className="space-y-8">
          <section>
            <SectionTitle count={members.length}>Members</SectionTitle>
            <ul className="divide-y divide-neutral-100 glass rounded-2xl">
              {members.map(([userId, member]) => {
                const isMe = userId === user?.id;
                return (
                  <li key={userId} className="flex items-center gap-3 px-4 py-3">
                    <span
                      aria-hidden
                      className={`flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                        isMe ? 'bg-neutral-900 text-white' : 'bg-neutral-100 text-neutral-700'
                      }`}
                    >
                      {member.name[0]?.toUpperCase() ?? '?'}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-neutral-900">
                        {member.name}
                        {isMe && <span className="ml-1.5 font-medium text-neutral-400">you</span>}
                      </p>
                      <p className="truncate text-sm text-neutral-500">{member.email}</p>
                    </div>
                    {houses.length > 1 && activeHouse === 'all' && (
                      <span className="shrink-0 text-xs text-neutral-400">
                        {member.houses.length === 1 ? member.houses[0] : `${member.houses.length} houses`}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

          <section>
            <SectionTitle count={houses.length}>Your houses</SectionTitle>
            <ul className="divide-y divide-neutral-100 glass rounded-2xl">
              {houses.map((h) => (
                <li key={h.id}>
                  <Link
                    href={`/houses/${h.id}`}
                    className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-neutral-50"
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-neutral-100 text-neutral-700">
                      <Home className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-neutral-900">{h.name}</p>
                      <p className="text-sm text-neutral-500">{memberCount(h)}</p>
                    </div>
                    <ArrowRight className="size-4 text-neutral-400 transition-transform group-hover:translate-x-0.5 group-hover:text-neutral-900" />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
