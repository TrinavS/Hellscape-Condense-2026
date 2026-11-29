"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode, type UIEvent } from "react";
import { navItems } from "../lib/constants";
import type { Section } from "../lib/types";
import { pathToSection } from "../providers/FleetProvider";
import { useFleet } from "../providers/FleetProvider";
import { Avatar } from "./Avatar";
import { Icon } from "./Icon";

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { authReady, authSession, role, allowedSections, login, signOut, dark, setDark, backendStatus, toast, notify } = useFleet();
  const [loginError, setLoginError] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [navbarVisible, setNavbarVisible] = useState(true);
  const contentPaneRef = useRef<HTMLDivElement>(null);
  const floatingNavRef = useRef<HTMLElement>(null);
  const previousScrollTop = useRef(0);
  const section = pathToSection(pathname);

  const visibleNav = navItems.filter(item => allowedSections.includes(item.label));
  const userName = authSession?.user.username ?? "";
  const userInitials = userName.split(/[\s._-]+/).filter(Boolean).map(part => part[0]).join("").slice(0, 2).toUpperCase() || "U";

  useEffect(() => {
    setNavbarVisible(true);
    previousScrollTop.current = 0;
    contentPaneRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, [pathname]);

  useEffect(() => {
    const navElement = floatingNavRef.current;
    const activeLink = navElement?.querySelector<HTMLAnchorElement>(".floating-nav-link.active");
    if (!navElement || !activeLink) return;
    const linkLeft = activeLink.getBoundingClientRect().left - navElement.getBoundingClientRect().left + navElement.scrollLeft;
    const linkRight = linkLeft + activeLink.offsetWidth;
    if (linkLeft < navElement.scrollLeft || linkRight > navElement.scrollLeft + navElement.clientWidth) {
      navElement.scrollTo({ left: Math.max(0, linkLeft - 12), behavior: "smooth" });
    }
  }, [pathname]);

  function handleContentScroll(event: UIEvent<HTMLDivElement>) {
    const nextScrollTop = event.currentTarget.scrollTop;
    const movement = nextScrollTop - previousScrollTop.current;
    if (nextScrollTop <= 8 || movement < -6) setNavbarVisible(true);
    else if (movement > 6) setNavbarVisible(false);
    previousScrollTop.current = nextScrollTop;
  }

  async function submitLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setLoginBusy(true);
    setLoginError("");
    try {
      await login(String(data.get("username") ?? "").trim(), String(data.get("password") ?? ""));
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : "Could not sign in. Check your credentials and backend connection.");
    } finally {
      setLoginBusy(false);
    }
  }

  if (!authReady) return <main className={`app-frame ${dark ? "theme-dark" : ""}`}><div className="auth-loading">Restoring your Wayfinder session…</div></main>;
  if (!authSession) return <LoginScreen dark={dark} error={loginError} busy={loginBusy} onSubmit={submitLogin} />;

  const isAllowed = allowedSections.includes(section);

  return <main className={`app-frame ${dark ? "theme-dark" : ""} ${section === "Costing" ? "printing-costing" : ""}`}>
    <section className="main-area">
      <header className={`topbar floating-navbar ${navbarVisible ? "navbar-visible" : "navbar-hidden"}`}>
        <Link className="floating-brand" href="/" aria-label="Wayfinder overview"><span className="brand-mark"><Icon name="route" size={19} /></span><span>wayfinder<span className="brand-period">.</span></span></Link>
        <nav ref={floatingNavRef} className="floating-nav" aria-label="Workspace navigation">
          {visibleNav.map(item => (
            <Link key={item.label} href={item.href} className={`floating-nav-link ${pathname === item.href ? "active" : ""}`} aria-current={pathname === item.href ? "page" : undefined}>
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="top-actions">
          <span className="connection" aria-live="polite"><i />{backendStatus === "connecting" ? "Connecting to backend" : backendStatus === "connected" ? "Backend connected" : backendStatus === "partial" ? "Backend partially available" : "Backend unavailable · sample data"}</span>
          <button className="icon-button theme-toggle" aria-label="Toggle color theme" aria-pressed={dark} onClick={() => setDark(!dark)}><Icon name={dark ? "sun" : "moon"} /></button>
          <button className="icon-button notification-button" aria-label="Notifications" onClick={() => notify("You’re all caught up")}><Icon name="bell" /><i /></button>
          <span className="top-divider" />
          <span className="top-role">{role}</span>
          <button type="button" className="top-user" onClick={signOut} aria-label={`Sign out ${userName}`} title="Sign out"><Avatar initials={userInitials} tint="teal" /><span>Sign out</span></button>
        </div>
      </header>
      <div className="content" ref={contentPaneRef} onScroll={handleContentScroll}>
        {isAllowed ? children : <AccessDenied role={role} section={section} />}
      </div>
      <footer className="page-footer">
        <span>© 2026 Northstar Logistics</span>
        <span><i />{backendStatus === "connected" ? "Vehicles, drivers and trips loaded from Flask" : backendStatus === "partial" ? "Some fleet lists use sample data" : "Sample fleet data · backend not connected"}</span>
        <a href="#help" onClick={e => { e.preventDefault(); notify("Help center is coming soon"); }}>Help & feedback <Icon name="arrow" size={12} /></a>
      </footer>
    </section>
    {toast && <div className="toast" role="status" aria-live="polite"><span className="toast-check">✓</span>{toast}</div>}
  </main>;
}

function AccessDenied({ role, section }: { role: string | null; section: Section }) {
  return <div className="empty-state" style={{ minHeight: 240 }}>
    <strong>Access not available</strong>
    <p>{role ? `${role} accounts do not have access to ${section}.` : "You do not have access to this section."}</p>
  </div>;
}

function LoginScreen({ dark, error, busy, onSubmit }: { dark: boolean; error: string; busy: boolean; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  return <main className={`app-frame auth-frame ${dark ? "theme-dark" : ""}`}>
    <section className="auth-screen">
      <div className="auth-card">
        <a className="auth-brand" href="#wayfinder" aria-label="Wayfinder"><span className="brand-mark"><Icon name="route" size={20} /></span><span>wayfinder<span className="brand-period">.</span></span></a>
        <span className="eyebrow"><span className="eyebrow-line" />FLEET INTELLIGENCE</span>
        <h1>Sign in to Wayfinder</h1>
        <p>Use your fleet workspace account to continue.</p>
        <form className="auth-form" onSubmit={onSubmit}>
          <label>Username<input name="username" autoComplete="username" required autoFocus /></label>
          <label>Password<input name="password" type="password" autoComplete="current-password" required /></label>
          {error && <p className="auth-error" role="alert">{error}</p>}
          <button className="button-primary" type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        </form>
        <small>Access and navigation are based on your backend account role.</small>
      </div>
    </section>
  </main>;
}
