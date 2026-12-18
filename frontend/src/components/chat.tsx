"use client";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Minus,
  X,
  Send,
  MessagesSquare,
} from "lucide-react";
import { api, ApiError, send } from "@/lib/api";
import { useSession } from "./shell";
import { Avatar } from "./ui";
import { Modal } from "./modal";
import "./chat.css";
type Summary = {
  id: string;
  title: string;
  person: string;
  latest: string;
  created: string;
  unread: number;
};
type Message = {
  id: number;
  mine: boolean;
  body: string;
  created: string;
  unread: boolean;
};
type Conversation = {
  id: string | null;
  kind: string;
  source: string;
  title: string;
  status: string;
  person: string;
  blocked: boolean;
  messages: Message[];
};
const href = (target: string) =>
  "/messages" + (target ? "?chat=" + encodeURIComponent(target) : "");
const login = (next: string) => "/login?next=" + encodeURIComponent(next);
const current = () =>
  window.location.pathname + window.location.search + window.location.hash;
const stamp = (value: string) =>
  new Date(value).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
function day(value: string) {
  const date = new Date(value),
    today = new Date(),
    yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString();
}
function friendly(error: unknown, fallback: string) {
  if (error instanceof ApiError) {
    if (error.status === 401) return "Sign in to message sellers.";
    if (error.status === 403) return "You don’t have access to this chat.";
    if (error.status === 404 || error.status === 409)
      return "This conversation isn’t available.";
    if (error.status === 429) return "Too many requests. Try again shortly.";
  }
  return fallback;
}
function useFailure() {
  const router = useRouter();
  return useCallback(
    (e: unknown, fallback: string) => {
      if (e instanceof ApiError && e.status === 401)
        router.replace(login(current()));
      return friendly(e, fallback);
    },
    [router],
  );
}
function useFeed<T>(path: string | null, delay: number) {
  const [data, setData] = useState<T | null>(null),
    [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision((v) => v + 1), []);
  const fail = useFailure();
  useEffect(() => {
    if (!path) return;
    let alive = true,
      busy = false;
    async function refresh() {
      if (!alive || busy || document.hidden) return;
      busy = true;
      try {
        const value = await api<T>(path!);
        if (alive) {
          setData(value);
          setError("");
        }
      } catch (e) {
        if (alive) setError(fail(e, "Couldn’t load messages. Try again."));
      } finally {
        busy = false;
      }
    }
    void refresh();
    const timer = setInterval(refresh, delay);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      alive = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [path, delay, revision, fail]);
  return { data, error, reload };
}
export function ChatLink({
  outlined = false,
  target,
  children,
}: {
  target: string;
  outlined?: boolean;
  children: React.ReactNode;
}) {
  const { user } = useSession(),
    path = usePathname(),
    router = useRouter();
  return (
    <Link
      className={outlined ? "button chat-action message-outline" : "button primary chat-action"}
      href={
        user
          ? href(target)
          : login(
              target.startsWith("forum/")
                ? "/forum?view=" + target.slice(6)
                : path,
            )
      }
      onClick={(e) => {
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        if (!user) router.push(login(current()));
        else
          window.dispatchEvent(
            new CustomEvent("open-chat", { detail: target }),
          );
      }}
    >
      {outlined && <MessagesSquare size={16} aria-hidden="true" />}
      {children}
    </Link>
  );
}
function Face({ name }: { name: string }) {
  return <Avatar person={{ display_name: name, avatar_thumbnail_url: null }} />;
}
function Loading() {
  return (
    <div className="chat-loading" role="status" aria-label="Loading messages">
      <i />
      <i />
      <i />
    </div>
  );
}
function Notice({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className="chat-notice" role="status">
      {message} <button onClick={retry}>Retry</button>
    </div>
  );
}
function Inbox({
  feed,
  select,
}: {
  feed: ReturnType<typeof useFeed<Summary[]>>;
  select: (s: string) => void;
}) {
  return (
    <div className="chat-list">
      {feed.error && <Notice message={feed.error} retry={feed.reload} />}
      {!feed.data && !feed.error && <Loading />}
      {feed.data?.length === 0 && (
        <p>
          Your conversations will appear here when you message someone about an
          item.
        </p>
      )}
      {feed.data?.map((r) => (
        <button
          className="chat-row"
          key={r.id}
          onClick={() => select("thread/" + r.id)}
        >
          <Face name={r.person} />
          <span>
            <strong>{r.person}</strong>
            <span>{r.title}</span>
            <small>{r.latest}</small>
          </span>
          <span>
            <small>{stamp(r.created)}</small>
            {r.unread > 0 && (
              <b className="chat-dot" aria-label={r.unread + " unread"} />
            )}
          </span>
        </button>
      ))}
    </div>
  );
}
function Thread({
  target,
  changed,
  controls,
}: {
  target: string;
  changed: () => void;
  controls?: React.ReactNode;
}) {
  const { user } = useSession();
  const feed = useFeed<Conversation>("/chat/" + target, 4000),
    data = feed.data;
  const fail = useFailure();
  const [draft, setDraft] = useState(""),
    [older, setOlder] = useState<Message[]>([]),
    [end, setEnd] = useState(false);
  const [busy, setBusy] = useState(false),
    lock = useRef(false);
  const [problem, setProblem] = useState<{
    message: string;
    retry: () => void;
  } | null>(null);
  const [action, setAction] = useState<"block" | "report" | null>(null),
    [notice, setNotice] = useState("");
  const [jump, setJump] = useState(false);
  const box = useRef<HTMLDivElement>(null),
    input = useRef<HTMLTextAreaElement>(null),
    bottom = useRef(true);
  const previous = useRef<number | undefined>(undefined);
  const draftKey = "chat-draft:" + user?.id + ":" + target;
  useEffect(() => {
    try {
      setDraft(sessionStorage.getItem(draftKey) || "");
    } catch {}
  }, [draftKey]);
  function write(value: string) {
    setDraft(value);
    try {
      if (value) sessionStorage.setItem(draftKey, value);
      else sessionStorage.removeItem(draftKey);
    } catch {}
  }
  useLayoutEffect(() => {
    const el = input.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = Math.min(el.scrollHeight, 96) + "px";
    }
  }, [draft, !!data]);
  const latest = data?.messages.at(-1)?.id;
  function scrollDown() {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
    bottom.current = true;
    setJump(false);
  }
  useLayoutEffect(() => {
    if (bottom.current) scrollDown();
    else if (previous.current !== undefined && latest !== previous.current)
      setJump(true);
    previous.current = latest;
  }, [latest]);
  useEffect(() => {
    if (data?.id && !document.hidden && data.messages.some((m) => m.unread)) {
      let active = true;
      const mark = () =>
        send("/chat/thread/" + data.id + "/read/" + latest)
          .then(changed)
          .catch((e) => {
            if (active)
              setProblem({
                message: fail(e, "Couldn’t update unread messages."),
                retry: feed.reload,
              });
          });
      void mark();
      return () => {
        active = false;
      };
    }
  }, [data, latest, changed, fail, feed.reload]);
  async function perform(operation: () => Promise<void>, fallback: string) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setProblem(null);
    try {
      await operation();
    } catch (e) {
      setProblem({
        message: fail(e, fallback),
        retry: () => void perform(operation, fallback),
      });
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function submit() {
    const body = draft.trim();
    if (!body || lock.current) return;
    void perform(async () => {
      await send("/chat/" + target, { body });
      write("");
      bottom.current = true;
      feed.reload();
      changed();
    }, "Couldn’t send. Tap to retry.");
  }
  if (!data)
    return (
      <>
        {controls}
        {feed.error ? (
          <Notice message={feed.error} retry={feed.reload} />
        ) : (
          <Loading />
        )}
      </>
    );
  const messages = [
    ...new Map([...older, ...data.messages].map((m) => [m.id, m])).values(),
  ].sort((a, b) => a.id - b.id);
  return (
    <section className="chat-thread">
      <header className="chat-head">
        <Face name={data.person} />
        <div>
          <strong>{data.person}</strong>
          <Link
            href={
              data.kind === "listing"
                ? "/listings/" + data.source
                : "/forum?view=" + data.source
            }
          >
            {data.title}
          </Link>
        </div>
        {controls}
      </header>
      <div
        className="chat-history"
        ref={box}
        onScroll={(e) => {
          const el = e.currentTarget;
          bottom.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < 24;
          if (bottom.current) setJump(false);
        }}
      >
        {messages.length >= 50 && !end && (
          <button
            disabled={busy}
            onClick={() =>
              void perform(async () => {
                const h = box.current?.scrollHeight || 0;
                const page = await api<Conversation>(
                  "/chat/" + target + "?before=" + messages[0].id,
                );
                setOlder([...page.messages, ...messages]);
                setEnd(page.messages.length < 50);
                requestAnimationFrame(() => {
                  if (box.current)
                    box.current.scrollTop += box.current.scrollHeight - h;
                });
              }, "Couldn’t load earlier messages.")
            }
          >
            Earlier messages
          </button>
        )}
        {!messages.length && (
          <div className="chat-empty">
            <MessagesSquare />
            <p>Say hi and ask about the item.</p>
            {!data.blocked &&
              ["Is this still available?", "Can we meet on campus?"].map(
                (s) => (
                  <button
                    key={s}
                    onClick={() => {
                      write(s);
                      input.current?.focus();
                    }}
                  >
                    {s}
                  </button>
                ),
              )}
          </div>
        )}
        {messages.map((m, i) => {
          const label = day(m.created),
            next = messages[i + 1],
            last = !next || next.mine !== m.mine || day(next.created) !== label;
          return (
            <div key={m.id}>
              {(!i || day(messages[i - 1].created) !== label) && (
                <div className="chat-date">{label}</div>
              )}
              <div
                className={
                  "chat-line" + (m.mine ? " mine" : "") + (last ? " last" : "")
                }
              >
                {!m.mine && last && <Face name={data.person} />}
                <div className="chat-bubble">{m.body}</div>
              </div>
              {last && (
                <small className={"chat-time" + (m.mine ? " mine" : "")}>
                  {m.mine ? "Sent · " : ""}
                  {stamp(m.created)}
                </small>
              )}
            </div>
          );
        })}
      </div>
      {jump && (
        <button className="chat-jump" onClick={scrollDown}>
          New messages ↓
        </button>
      )}
      {feed.error && <Notice message={feed.error} retry={feed.reload} />}
      {data.blocked ? (
        <p>Messaging is blocked.</p>
      ) : (
        <form
          className="chat-compose"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <textarea
            rows={1}
            ref={input}
            maxLength={2000}
            aria-label="Message"
            placeholder="Write a message…"
            value={draft}
            disabled={busy}
            onChange={(e) => {
              write(e.target.value);
              setProblem(null);
            }}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                submit();
              }
            }}
          />
          <button
            aria-label="Send message"
            className="primary chat-action"
            disabled={busy || !draft.trim()}
          >
            <Send size={18} />
          </button>
          {draft.length >= 1800 && <small>{draft.length}/2000</small>}
        </form>
      )}
      {problem && <Notice message={problem.message} retry={problem.retry} />}
      {notice && <small role="status">{notice}</small>}
      {data.id && (
        <details className="chat-options">
          <summary>Conversation options</summary>
          {(["block", "report"] as const).map((a) => (
            <button
              key={a}
              disabled={busy || (a === "block" && data.blocked)}
              onClick={() => setAction(a)}
            >
              {a === "block" ? "Block user" : "Report conversation"}
            </button>
          ))}
        </details>
      )}
      {action && (
        <Modal aria-label="Confirm action" onCancel={() => setAction(null)}>
          <p>
            {action === "block"
              ? "Block messages between you and this person?"
              : "Report this conversation?"}
          </p>
          <button onClick={() => setAction(null)}>Cancel</button>
          <button
            className="primary"
            onClick={() => {
              const a = action;
              setAction(null);
              void perform(async () => {
                await send("/chat/thread/" + data.id + "/" + a);
                setNotice(a === "block" ? "User blocked." : "Report recorded.");
                feed.reload();
              }, "Couldn’t save this action.");
            }}
          >
            Confirm
          </button>
        </Modal>
      )}
    </section>
  );
}
export function ChatLauncher() {
  const feed = useFeed<Summary[]>("/chat", 8000);
  const [open, setOpen] = useState(false),
    [target, setTarget] = useState("");
  const [closing, setClosing] = useState(false);
  const panel = useRef<HTMLElement>(null),
    pill = useRef<HTMLButtonElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const start = (e: Event) => {
      setTarget((e as CustomEvent<string>).detail);
      setOpen(true);
    };
    window.addEventListener("open-chat", start);
    return () => {
      window.removeEventListener("open-chat", start);
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);
  useEffect(() => {
    if (open) panel.current?.focus();
  }, [open, target]);
  function hide(close = false) {
    setClosing(true);
    timer.current = setTimeout(
      () => {
        setOpen(false);
        setClosing(false);
        if (close) setTarget("");
        requestAnimationFrame(() => pill.current?.focus());
      },
      matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 140,
    );
  }
  const count = feed.data?.reduce((n, r) => n + r.unread, 0) || 0;
  const controls = (
    <div className="chat-tools">
      {target && (
        <button aria-label="Conversation list" onClick={() => setTarget("")}>
          <ArrowLeft />
        </button>
      )}
      <button aria-label="Minimize chat" onClick={() => hide()}>
        <Minus />
      </button>
      <Link aria-label="Expand chat" href={href(target)}>
        <ArrowUpRight />
      </Link>
      <button aria-label="Close chat" onClick={() => hide(true)}>
        <X />
      </button>
    </div>
  );
  return (
    <div className="chat-dock">
      {open ? (
        <aside
          role="dialog"
          aria-label="Chats"
          tabIndex={-1}
          ref={panel}
          className={"chat-panel" + (closing ? " closing" : "")}
          onKeyDown={(e) => {
            if (e.key === "Escape" && !e.defaultPrevented) {
              e.stopPropagation();
              hide();
            }
          }}
        >
          {target ? (
            <Thread
              key={target}
              target={target}
              changed={feed.reload}
              controls={controls}
            />
          ) : (
            <>
              <header className="chat-head">
                <strong>Chats</strong>
                {controls}
              </header>
              <Inbox feed={feed} select={setTarget} />
            </>
          )}
        </aside>
      ) : (
        <button
          ref={pill}
          className="primary chat-action chat-pill"
          onClick={() => setOpen(true)}
        >
          <MessagesSquare size={20} />
          <span className="chat-label">Chats</span>
          {count > 0 && <span className="chat-unread" aria-label={count + " unread"}>{count > 99 ? "99+" : count}</span>}
        </button>
      )}
    </div>
  );
}
export function MessagesPage() {
  const { user, loading } = useSession(),
    params = useSearchParams(),
    router = useRouter();
  const target = params.get("chat") || "",
    feed = useFeed<Summary[]>(user?.verified ? "/chat" : null, 8000);
  useEffect(() => {
    if (!loading && !user) router.replace(login(current()));
  }, [loading, user, router]);
  if (!user)
    return <p role="status">{loading ? "Loading…" : "Opening sign in…"}</p>;
  if (!user.verified)
    return (
      <Link href="/verify-email">
        Verify your university email to use Messages
      </Link>
    );
  return (
    <section>
      <h1>Messages</h1>
      <div className={"chat-layout" + (target ? " selected" : "")}>
        <aside>
          <Inbox feed={feed} select={(id) => router.push(href(id))} />
        </aside>
        <div className="chat-detail">
          {target && (
            <Link className="chat-back" href="/messages">
              ← Inbox
            </Link>
          )}
          {target ? (
            /^(listing|forum|deal|thread)\/[a-zA-Z0-9-]+$/.test(target) ? (
              <Thread
                key={user.id + target}
                target={target}
                changed={feed.reload}
              />
            ) : (
              <p>This conversation isn’t available.</p>
            )
          ) : (
            <p>Select a conversation to read your messages.</p>
          )}
        </div>
      </div>
    </section>
  );
}
