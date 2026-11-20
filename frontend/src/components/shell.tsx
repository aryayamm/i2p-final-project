"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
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
        <Link className="wordmark" href="/">
          <img src="/logo-navbar.png" alt="" />
          <span>AgoraP2P</span>
        </Link>
        <form
          className="header-search"
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            router.push(
              `/?q=${encodeURIComponent(String(data.get("q") || ""))}`,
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
          <button type="submit" className="text-button">
            Search
          </button>
        </form>
        <nav aria-label="Main navigation">
          <Link aria-current={path === "/" ? "page" : undefined} href="/">
            Marketplace
          </Link>
          <Link
            aria-current={path === "/forum" ? "page" : undefined}
            href="/forum"
          >
            Buyer forum
          </Link>
          <Link
            className="button accent sell-button"
            aria-current={path === "/sell" ? "page" : undefined}
            href="/sell"
          >
            Sell item
          </Link>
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
                aria-expanded={menu || hovered}
                aria-controls="profile-menu"
                onClick={() => setMenu(!menu)}
              >
                <Avatar person={user} />
                Profile
              </button>
              {(menu || hovered) && (
                <div id="profile-menu" className="profile-dropdown">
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
      <main id="content">{children}</main>
    </Session.Provider>
  );
}
