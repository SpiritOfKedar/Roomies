'use client';
import { useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import Sidebar from '@/components/Sidebar';
import Loader from '@/components/ui/Loader';

const SKIP_AUTH = process.env.NEXT_PUBLIC_SKIP_AUTH === 'true';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const isHousePage = /^\/houses\/[^/]+/.test(pathname);

  useEffect(() => {
    if (!SKIP_AUTH && !loading && !user) router.replace('/login');
  }, [user, loading, router]);

  if (!SKIP_AUTH && (loading || !user)) {
    return <Loader fullscreen size={80} label="Signing you in" />;
  }

  return (
    <div className="app-glass relative isolate min-h-screen">
      {/* Fixed colour fields behind everything, so the glass has something to frost. */}
      <div aria-hidden className="app-backdrop pointer-events-none fixed inset-0 -z-10" />
      <Sidebar />
      <main className="md:ml-[var(--sidebar-w,16rem)] [html[data-sidebar-ready]_&]:transition-[margin-left] [html[data-sidebar-ready]_&]:duration-300 [html[data-sidebar-ready]_&]:ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none p-6 md:p-12 pb-28 md:pb-12 min-h-screen max-w-7xl mx-auto">
        {children}
      </main>
    </div>
  );
}
