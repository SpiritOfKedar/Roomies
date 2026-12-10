'use client';

import { useState, useEffect, useMemo } from 'react';
import { useParams, useRouter, useSearchParams, usePathname } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { swapsApi } from '@/lib/endpoints';
import { queryKeys } from '@/lib/query-keys';
import HouseHeader from './components/HouseHeader';
import HouseTabs, { isHouseTab, type HouseTab } from './components/HouseTabs';
import { useHouseDashboard } from '@/hooks/useHouseDashboard';
import { useAuth } from '@/hooks/useAuth';
import TasksTab, { type TaskView } from './components/TasksTab';
import { useHouseAlerts, useNeedsNotifier } from '@/hooks/useHouseAlerts';
import Loader from '@/components/ui/Loader';
import { computeNeedsYou } from '@/lib/turn-status';
import ExpensesTab from './components/expenses/ExpensesTab';
import LeaderboardTab from './components/leaderboard/LeaderboardTab';
import SwapsTab from './components/SwapsTab';
import ChatTab from './components/chat/ChatTab';
import PenaltiesSection from './components/PenaltiesSection';
import MembersPanel from './components/MembersPanel';
import toast from 'react-hot-toast';

export default function HousePage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  // The open section lives in the URL (?tab=chat) so refresh, back and shared links keep it.
  const tabParam = searchParams.get('tab');
  const tab: HouseTab = isHouseTab(tabParam) ? tabParam : 'tasks';
  const setTab = (next: HouseTab) => {
    const params = new URLSearchParams(searchParams.toString());
    if (next === 'tasks') params.delete('tab');
    else params.set('tab', next);
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  const [taskView, setTaskView] = useState<TaskView>('needs');

  // Alerts on: poll every minute (also in the background) so new turns can notify.
  const alerts = useHouseAlerts(id);
  const { data: dashboard, isLoading, isError } = useHouseDashboard(id, 'active', {
    pollMs: alerts.enabled ? 60_000 : undefined,
  });

  const house = dashboard?.house ?? null;
  const members = house?.members ?? [];
  const isAdmin = members.find((m) => m.userId === user?.id)?.role === 'admin';

  // Turns to do, reviews to cast and fixes to make — drives the bell badge.
  const needsCount = useMemo(
    () =>
      computeNeedsYou(dashboard?.chores.items ?? [], dashboard?.voteStatuses ?? {}, user?.id, members).count,
    [dashboard, user?.id, members],
  );
  useNeedsNotifier(id, house?.name, dashboard ? needsCount : null, alerts.enabled);

  // Same query (and cache) as SwapsTab, so the badge and the tab stay in sync.
  const { data: swaps = [] } = useQuery({
    queryKey: queryKeys.swaps(id),
    queryFn: async () => (await swapsApi.list(id)).data.data ?? [],
    enabled: !!id,
  });
  const incomingSwaps = swaps.filter((s) => s.status === 'pending' && s.receiverId === user?.id).length;

  const [showMembers, setShowMembers] = useState(false);

  const refreshHouse = () => {
    queryClient.invalidateQueries({ queryKey: ['house', id] });
  };

  useEffect(() => {
    if (isError) {
      toast.error('House not found');
      router.push('/dashboard');
    }
  }, [isError, router]);

  return (
    <div>
      {house && (
        <HouseHeader
          house={house}
          members={members}
          isAdmin={!!isAdmin}
          viewerId={user?.id}
          alertsEnabled={alerts.enabled}
          onAlertsChange={alerts.setEnabled}
          needsCount={needsCount}
          onOpenMembers={() => setShowMembers(true)}
        />
      )}

      <HouseTabs
        active={tab}
        onChange={setTab}
        badges={{ tasks: needsCount, swaps: incomingSwaps }}
      />

      <div className="glass rounded-2xl p-6">
        {house && tab === 'tasks' && (
          <TasksTab
            house={house}
            members={members}
            isAdmin={!!isAdmin}
            prefetchedDashboard={dashboard}
            view={taskView}
            onViewChange={setTaskView}
          />
        )}
        {house && tab === 'chat' && (
          <ChatTab houseId={id as string} members={members} isActive={tab === 'chat'} />
        )}
        {house && tab === 'expenses' && <ExpensesTab houseId={id as string} members={members} />}
        {house && tab === 'leaderboard' && (
          <LeaderboardTab
            houseId={id as string}
            canInvite={!!isAdmin}
            onInvite={() => setShowMembers(true)}
          />
        )}
        {house && tab === 'swaps' && <SwapsTab houseId={id as string} members={members} />}
        {house && tab === 'penalties' && (
          <PenaltiesSection houseId={id as string} members={members} isAdmin={!!isAdmin} />
        )}
        {isLoading && !house && <Loader label="Loading house" />}
      </div>

      {house && (
        <MembersPanel
          open={showMembers}
          onClose={() => setShowMembers(false)}
          house={house}
          members={members}
          viewerId={user?.id}
          isAdmin={!!isAdmin}
          onChanged={refreshHouse}
          onLeft={() => router.push('/dashboard')}
        />
      )}
    </div>
  );
}
