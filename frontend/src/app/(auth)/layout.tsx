import './auth.css';
import AuthNav from '@/components/auth/AuthNav';

/**
 * The auth pages wear the landing page: its fonts, its nav and its hero's emerald ground, read straight from
 * /landing/hero.css so the two never drift apart (see auth.css for what is shared and what is the form's own).
 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="ra">
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Geist:wght@400..700&family=Geist+Mono:wght@400..500&display=swap"
        precedence="default"
      />
      <link rel="stylesheet" href="/landing/hero.css" precedence="default" />
      <AuthNav />
      <main className="rm-hero ra-ground">{children}</main>
    </div>
  );
}
