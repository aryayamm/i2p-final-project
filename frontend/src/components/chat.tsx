"use client";
import Link from "next/link";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { MessageCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, send, useResource } from "@/lib/api";
import { useSession } from "./shell";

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

export function ChatLink({
  target,
  children,
}: {
  target: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      className="button"
      href={href(target)}
      onClick={(event) => {
        if (
          window.innerWidth >= 768 &&
          !event.ctrlKey &&
          !event.metaKey &&
          !event.shiftKey
        ) {
          event.preventDefault();
          window.dispatchEvent(
            new CustomEvent("open-chat", { detail: target }),
          );
        }
      }}
    >
      {children}
    </Link>
  );
}

function useInbox(enabled: boolean) {
  const inbox = useResource<Summary[]>(enabled ? "/chat" : null);
  useEffect(() => {
    if (!enabled) return;
    const refresh = () => {
      if (!document.hidden) inbox.reload();
    };
    const timer = setInterval(refresh, 8000);
    window.addEventListener("chat-updated", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("chat-updated", refresh);
    };
  }, [enabled, inbox.reload]);
  return inbox;
}

function ConversationView({
  target,
  owner,
}: {
  target: string;
  owner: string;
}) {
  const chat = useResource<Conversation>("/chat/" + target);
  const data = chat.data;
  const draftKey = "chat-draft:" + owner + ":" + target;
  const [draft, setDraft] = useState("");
  const [older, setOlder] = useState<Message[]>([]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [exhausted, setExhausted] = useState(false);
  const lock = useRef(false);
  const history = useRef<HTMLDivElement>(null);
  const bottom = useRef(true);
  useEffect(() => {
    setDraft(sessionStorage.getItem(draftKey) || "");
  }, [draftKey]);
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) chat.reload();
    }, 4000);
    return () => clearInterval(timer);
  }, [chat.reload]);
  const last = data?.messages.at(-1)?.id;
  useEffect(() => {
    if (bottom.current && history.current)
      history.current.scrollTop = history.current.scrollHeight;
  }, [last]);
  useEffect(() => {
    if (data?.id && !document.hidden && data.messages.some((m) => m.unread)) {
      void send("/chat/thread/" + data.id + "/read/" + last)
        .then(() => window.dispatchEvent(new Event("chat-updated")))
        .catch(() => {});
    }
  }, [data, last]);
  async function perform(fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setFeedback("");
    try {
      await fn();
    } catch (e) {
      setFeedback((e as Error).message);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  if (!data)
    return <p role="status">{chat.error || "Loading conversation…"}</p>;
  const messages = [
    ...new Map([...older, ...data.messages].map((m) => [m.id, m])).values(),
  ].sort((a, b) => a.id - b.id);
  return (
    <div className="chat-conversation stack">
      <header>
        <strong>{data.person}</strong>
        <div>
          <Link
            href={
              data.kind === "listing"
                ? "/listings/" + data.source
                : "/forum?view=" + data.source
            }
          >
            {data.title}
          </Link>{" "}
          · {data.status}
        </div>
      </header>
      <div
        className="chat-history"
        ref={history}
        onScroll={(e) => {
          const el = e.currentTarget;
          bottom.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < 48;
        }}
      >
        {messages.length >= 50 && !exhausted && (
          <button
            disabled={busy}
            onClick={() =>
              void perform(async () => {
                const page = await api<Conversation>(
                  "/chat/" + target + "?before=" + messages[0].id,
                );
                setOlder([...page.messages, ...messages]);
                setExhausted(page.messages.length < 50);
              })
            }
          >
            Earlier messages
          </button>
        )}
        {messages.map((m) => (
          <div key={m.id} className={"chat-bubble" + (m.mine ? " mine" : "")}>
            <span>{m.body}</span>
            <small>{new Date(m.created).toLocaleString()}</small>
          </div>
        ))}
      </div>
      {data.blocked ? (
        <p>Messaging is blocked.</p>
      ) : (
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault();
            if (!draft.trim()) return;
            void perform(async () => {
              await send("/chat/" + target, { body: draft.trim() });
              setDraft("");
              sessionStorage.removeItem(draftKey);
              bottom.current = true;
              chat.reload();
              window.dispatchEvent(new Event("chat-updated"));
            });
          }}
        >
          <textarea
            aria-label="Message"
            placeholder="Write a message"
            required
            maxLength={2000}
            disabled={busy}
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              sessionStorage.setItem(draftKey, e.target.value);
            }}
          />
          <button className="primary" disabled={busy || !draft.trim()}>
            Send
          </button>
        </form>
      )}
      {data.id && (
        <details>
          <summary>Conversation options</summary>
          {(["block", "report"] as const).map((action) => (
            <button
              key={action}
              disabled={busy || (action === "block" && data.blocked)}
              onClick={() => {
                if (
                  !window.confirm(
                    action === "block"
                      ? "Block messages between you and this person?"
                      : "Report this conversation?",
                  )
                )
                  return;
                void perform(async () => {
                  await send("/chat/thread/" + data.id + "/" + action);
                  setFeedback(
                    action === "block" ? "User blocked." : "Report recorded.",
                  );
                  chat.reload();
                });
              }}
            >
              {action === "block" ? "Block user" : "Report conversation"}
            </button>
          ))}
        </details>
      )}
      {(feedback || chat.error) && (
        <p role="status">{feedback || chat.error}</p>
      )}
    </div>
  );
}

function InboxList({
  rows,
  select,
}: {
  rows: Summary[];
  select: (s: string) => void;
}) {
  return (
    <div className="chat-list">
      {rows.length === 0 && <p>No conversations yet.</p>}
      {rows.map((r) => (
        <button key={r.id} onClick={() => select("thread/" + r.id)}>
          <strong>
            {r.person} {r.unread > 0 && <span>({r.unread} unread)</span>}
          </strong>
          <span>{r.title}</span>
          <small>
            {r.latest} · {new Date(r.created).toLocaleDateString()}
          </small>
        </button>
      ))}
    </div>
  );
}

export function ChatLauncher() {
  const { user } = useSession();
  const inbox = useInbox(!!user?.verified);
  const router = useRouter();
  const path = usePathname();
  const [target, setTarget] = useState<string | null>(null);
  useEffect(() => {
    setTarget(null);
  }, [path, user?.id]);
  useEffect(() => {
    const open = (event: Event) =>
      setTarget((event as CustomEvent<string>).detail);
    window.addEventListener("open-chat", open);
    return () => window.removeEventListener("open-chat", open);
  }, []);
  if (!user?.verified) return null;
  const count = inbox.data?.reduce((sum, row) => sum + row.unread, 0) || 0;
  return (
    <>
      <button
        title="Messages"
        aria-label={`Messages, ${count} unread`}
        className="header-deals"
        onClick={() => {
          if (window.innerWidth < 768 || path === "/messages")
            router.push("/messages");
          else setTarget(target === null ? "" : null);
        }}
      >
        <MessageCircle />
        {count > 0 && <span className="count-badge">{count}</span>}
      </button>
      {target !== null && (
        <aside className="chat-popup" aria-label="Chat">
          <div className="row">
            <button onClick={() => setTarget("")}>Inbox</button>
            <Link href={href(target)} onClick={() => setTarget(null)}>
              Expand
            </Link>
            <button aria-label="Close chat" onClick={() => setTarget(null)}>
              Close
            </button>
          </div>
          {target ? (
            <ConversationView
              key={user.id + target}
              target={target}
              owner={user.id}
            />
          ) : inbox.error ? (
            <p>{inbox.error}</p>
          ) : (
            inbox.data && <InboxList rows={inbox.data} select={setTarget} />
          )}
        </aside>
      )}
    </>
  );
}

export function MessagesPage() {
  const { user, loading } = useSession();
  const target = useSearchParams().get("chat") || "";
  const router = useRouter();
  const inbox = useInbox(!!user?.verified);
  if (loading) return <p>Loading messages…</p>;
  if (!user?.verified)
    return (
      <Link href={user ? "/verify-email" : "/login"}>
        {user ? "Verify your email" : "Log in"} to open Messages
      </Link>
    );
  return (
    <section>
      <h1>Messages</h1>
      <div className={"chat-layout" + (target ? " selected" : "")}>
        <aside>
          {inbox.error && <p>{inbox.error}</p>}
          {inbox.data && (
            <InboxList rows={inbox.data} select={(s) => router.push(href(s))} />
          )}
        </aside>
        {target &&
          /^(listing|forum|deal|thread)\/[a-zA-Z0-9-]+$/.test(target) && (
            <div>
              <Link className="chat-back" href="/messages">
                Back to inbox
              </Link>
              <ConversationView
                key={user.id + target}
                target={target}
                owner={user.id}
              />
            </div>
          )}
      </div>
    </section>
  );
}
