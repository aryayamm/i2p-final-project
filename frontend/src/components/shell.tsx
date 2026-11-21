"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { SellLink } from "./sell-link";
import { Welcome } from "./getting-started";
import { Notifications } from "./notifications";
import "./header-dialog.css";
import type { ActionInbox } from "@/lib/types";
import { Handshake, Search } from "lucide-react";
import { Avatar } from "./ui";
import { api, send, useAction } from "@/lib/api";
import type { SessionUser } from "@/lib/types";

const Session = createContext<{
  user: SessionUser | null;
  loading: boolean;
  refresh: () => Promise<void>;
}>({
  user: null,
  loading: true,
  refresh: async () => {
    throw new Error("Session provider is missing.");
  },
});
export const useSession = () => useContext(Session);

function Wordmark() {
  return (
    <Link className="wordmark" href="/">
      <img src="/logo-navbar.png" alt="" />
      <span>AgoraP2P</span>
    </Link>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [dev, setDev] = useState(false);
  const [error, setError] = useState("");
  const logout = useAction();
  const [menu, setMenu] = useState(false);
  const [hovered, setHovered] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) {
        setMenu(false);
        setHovered(false);
      }
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, []);
  const path = usePathname();
  const [inbox, setInbox] = useState<ActionInbox>({count: 0, items: []});
  const [inboxError, setInboxError] = useState("");
  useEffect(() => {
    let alive = true; let busy = false;
    setInbox({count: 0, items: []});
    if (!user?.verified) return;
    const refreshActions = async () => {
      if (document.hidden || busy) return;
      busy = true;
      try { const data = await api<ActionInbox>("/me/actions"); if (alive) { setInbox(data); setInboxError(""); } }
      catch { if (alive) setInboxError("Could not refresh actions. Try opening My deals."); }
      finally { busy = false; }
    };
    void refreshActions();
    const timer = setInterval(refreshActions, 30000);
    document.addEventListener("visibilitychange", refreshActions);
    window.addEventListener("agora-actions-changed", refreshActions);
    return () => { alive = false; clearInterval(timer); document.removeEventListener("visibilitychange", refreshActions); window.removeEventListener("agora-actions-changed", refreshActions); };
  }, [user?.id, user?.verified, path]);
  const router = useRouter();
  async function refresh() {
    try {
      const result = await api<{ user: SessionUser | null; dev_mode: boolean }>(
        "/auth/me",
      );
      setUser(result.user);
      setDev(result.dev_mode);
      setError("");
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  return (
    <Session.Provider value={{ user, loading, refresh }}>
      <a className="skip" href="#content">
        Skip to content
      </a>
      <header className="header">
        <Wordmark />
        <form
          className="header-search"
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            router.push(
              `/marketplace?q=${encodeURIComponent(String(data.get("q") || ""))}`,
            );
          }}
        >
          <Search size={18} strokeWidth={1.5} aria-hidden="true" />
          <input
            name="q"
            aria-label="Search listings"
            placeholder="Search listings"
            maxLength={120}
          />
          <button type="submit" className="text-button ghost">
            Search
          </button>
        </form>
        <nav aria-label="Main navigation">
          <Link aria-current={path === "/marketplace" ? "page" : undefined} href="/marketplace">
            Marketplace
          </Link>
          <Link
            aria-current={path.startsWith("/forum") ? "page" : undefined}
            href="/forum"
          >
            Buyer forum
          </Link>
          <SellLink current={path === "/sell"} />
          <Link className="nav-icon" href="/deals" aria-label={`My deals, ${inbox.count} need action`}
            aria-current={path === "/deals" ? "page" : undefined}>
            <Handshake size={20} aria-hidden="true" /><span className="count-badge">{inbox.count}</span>
          </Link>
          <Notifications inbox={inbox} error={inboxError} verified={!!user?.verified} />
          {user ? (
            <div
              className="profile-menu"
              ref={menuRef}
              onPointerEnter={(event) => {
                if (event.pointerType === "mouse") setHovered(true);
              }}
              onPointerLeave={() => setHovered(false)}
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) {
                  setMenu(false);
                  setHovered(false);
                }
              }}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  setMenu(false);
                  setHovered(false);
                }
              }}
            >
              <button
                aria-label="Profile"
                aria-expanded={menu || hovered}
                aria-controls="profile-menu"
                onClick={() => setMenu(!menu)}
              >
                <Avatar person={user} />
                <span className="profile-label">Profile</span>
              </button>
              {(menu || hovered) && (
                <div id="profile-menu" className="profile-dropdown">
                  <Link href="/deals" onClick={() => { setMenu(false); setHovered(false); }}>My deals ({inbox.count})</Link>
                  <Link href="/guide" onClick={() => { setMenu(false); setHovered(false); }}>How it works</Link>
                  <Link
                    href={`/profile/${user.id}`}
                    onClick={() => {
                      setMenu(false);
                      setHovered(false);
                    }}
                  >
                    View profile
                  </Link>
                  <button
                    disabled={logout.busy}
                    onClick={() =>
                      void logout.run(async () => {
                        await send("/auth/logout");
                        await refresh();
                        setMenu(false);
                        router.push("/login");
                      })
                    }
                  >
                    {logout.busy ? "Logging out…" : "Logout"}
                  </button>
                  {logout.error && (
                    <p className="error" role="alert">
                      {logout.error}
                    </p>
                  )}
                </div>
              )}
            </div>
          ) : (
            <Link href="/login">Profile</Link>
          )}
        </nav>
      </header>
      {dev && (
        <div className="dev-banner">
          Local/demo verification is enabled. Verification links do not prove
          mailbox ownership. Use seed data only.
        </div>
      )}
      {error && (
        <div className="notice">
          <p role="alert">{error}</p>
          <button onClick={() => void refresh()}>Retry connection</button>
        </div>
      )}
      {user && !user.verified && (
        <div className="notice">
          Your university email is not verified.{" "}
          <Link href="/verify-email">Resend verification</Link>
        </div>
      )}
      {user && <Welcome key={user.id} userId={user.id} />}
      <main id="content">{children}</main>
      <footer className="site-footer">
        <div className="site-footer-inner">
          <Wordmark />
          <nav aria-label="Footer navigation">
            <Link href="/guide">How it works</Link>
            <Link href="/marketplace">Marketplace</Link>
            <Link href="/forum">Buyer forum</Link>
          </nav>
          <p>A student project for NTHU and NYCU. No payments are handled here.</p>
        </div>
      </footer>
    </Session.Provider>
  );
}
