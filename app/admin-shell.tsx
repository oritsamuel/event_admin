"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

type SessionProfile = {
  companyId: string;
  companyName: string;
  personName: string;
};

const navigation = [
  { label: "Dashboard", href: "/dashboard", icon: "grid" },
  { label: "Event Management", href: "/", icon: "event" },
  { label: "Customers", href: "/customers", icon: "people" },
  { label: "Reports", href: "/report", icon: "chart" },
] as const;

function valueFor(record: Record<string, unknown>, ...keys: string[]) {
  const actualKey = Object.keys(record).find((key) =>
    keys.some((wanted) => wanted.toLowerCase() === key.toLowerCase())
  );
  const value = actualKey ? record[actualKey] : undefined;
  return typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
}

function getPersonName(user: Record<string, unknown>) {
  const name = [
    valueFor(user, "firstName", "givenName"),
    valueFor(user, "middleName"),
    valueFor(user, "lastName", "surname", "familyName"),
  ].filter(Boolean).join(" ");

  return name || valueFor(user, "fullName", "name", "userName", "username", "email") || "Signed-in user";
}

function getInitials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "HB";
}

function NavigationIcon({ name }: { name: (typeof navigation)[number]["icon"] }) {
  const common = {
    width: 18,
    height: 18,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };

  if (name === "grid") {
    return <svg {...common}><rect x="3.5" y="3.5" width="7" height="7" rx="1" /><rect x="13.5" y="3.5" width="7" height="7" rx="1" /><rect x="3.5" y="13.5" width="7" height="7" rx="1" /><rect x="13.5" y="13.5" width="7" height="7" rx="1" /></svg>;
  }
  if (name === "event") {
    return <svg {...common}><rect x="3.5" y="5" width="17" height="15.5" rx="2" /><path d="M8 3v4M16 3v4M3.5 9.5h17" /><path d="m8.5 14 2 2 5-5" /></svg>;
  }
  if (name === "people") {
    return <svg {...common}><circle cx="9" cy="8" r="3" /><path d="M3.5 20v-1.5a5.5 5.5 0 0 1 11 0V20z" /><path d="M16 5.5a3 3 0 0 1 0 5.8m1 3.2a5 5 0 0 1 3.5 4.8V20h-3" /></svg>;
  }
  return <svg {...common}><path d="M4 19.5h16" /><path d="M6.5 16V10m5 6V5m5 11v-8" /></svg>;
}

export default function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [profile, setProfile] = useState<SessionProfile | null>(null);
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);
  const [checkingSession, setCheckingSession] = useState(pathname !== "/login");

  const handleLogout = async () => {
    const data = window.sessionStorage.getItem("tenant-data")
      || new URLSearchParams(window.location.search).get("data");
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace(data ? `/login?data=${encodeURIComponent(data)}` : "/login");
  };

  useEffect(() => {
    if (pathname === "/login") {
      return;
    }

    let active = true;

    fetch("/api/auth/session", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) {
          const data = new URLSearchParams(window.location.search).get("data");
          router.replace(data ? `/login?data=${encodeURIComponent(data)}` : "/login");
          return;
        }

        const session = await response.json();
        const user = session.user && typeof session.user === "object"
          ? session.user as Record<string, unknown>
          : {};
        const companyId = String(session.companyId ?? "").trim();
        const companyName = String(session.companyName ?? "").trim();

        if (active) {
          setProfile({
            companyId,
            companyName: companyName || (companyId ? `Company ${companyId}` : "Company"),
            personName: getPersonName(user),
          });
        }
      })
      .catch(() => {
        const data = new URLSearchParams(window.location.search).get("data");
        router.replace(data ? `/login?data=${encodeURIComponent(data)}` : "/login");
      })
      .finally(() => {
        if (active) setCheckingSession(false);
      });

    return () => {
      active = false;
    };
  }, [pathname, router]);

  if (pathname === "/login") {
    return children;
  }

  if (checkingSession || !profile) {
    return <main className="admin-shell-loading" aria-live="polite">Loading workspace...</main>;
  }

  return (
    <div className="admin-shell">
      <aside className={`admin-sidebar${isMobileNavOpen ? " is-mobile-nav-open" : ""}`} aria-label="Primary navigation">
        <div className="admin-mobile-header">
          <button
            type="button"
            className="admin-mobile-menu-button"
            onClick={() => setIsMobileNavOpen((open) => !open)}
            aria-label={isMobileNavOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={isMobileNavOpen}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {isMobileNavOpen
                ? <path d="m6 6 12 12M18 6 6 18" />
                : <path d="M4 6h16M4 12h16M4 18h16" />}
            </svg>
          </button>
          <div className="admin-brand">
            <Image src="/HB logo.png" width={44} height={44} className="admin-brand-mark" alt="" aria-hidden="true" />
            <div className="admin-brand-copy">
              <div className="admin-brand-title">
                <span>Hulubeje</span>
                <span className="admin-brand-separator">&times;</span>
                <span className="admin-brand-company" title={profile.companyName}>{profile.companyName}</span>
              </div>
              <div className="admin-brand-subtitle">Admin · Organizer</div>
            </div>
          </div>
          <button
            type="button"
            className="admin-mobile-account-toggle"
            onClick={() => setIsMobileNavOpen((open) => !open)}
            aria-label={isMobileNavOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={isMobileNavOpen}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5" /></svg>
          </button>
        </div>

        <div className="admin-mobile-menu-panel">
          <nav className="admin-nav">
            {navigation.map((item) => {
              const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`admin-nav-link${active ? " is-active" : ""}`}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setIsMobileNavOpen(false)}
                >
                  <NavigationIcon name={item.icon} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="admin-profile">
            <div className="admin-profile-avatar" aria-hidden="true">{getInitials(profile.personName)}</div>
            <div className="admin-profile-copy">
              <strong title={profile.personName}>{profile.personName}</strong>
              <button type="button" className="admin-logout-button" onClick={handleLogout}>
                Log out
              </button>
            </div>
          </div>
        </div>
      </aside>

      {isMobileNavOpen && (
        <button
          type="button"
          className="admin-mobile-backdrop"
          onClick={() => setIsMobileNavOpen(false)}
          aria-label="Close navigation menu"
        />
      )}

      <main className="admin-main">{children}</main>
    </div>
  );
}