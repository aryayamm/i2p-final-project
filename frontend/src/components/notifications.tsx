"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Bell, BellRing, CheckCheck, ChevronRight, Gavel, Handshake, Star, UserCheck } from "lucide-react";
import type { ActionInbox } from "@/lib/types";

const kinds = {
  accept: [UserCheck, "Press Accept"],
  complete: [Handshake, "Confirm your exchange"],
  review: [Star, "Leave a review"],
  select_buyer: [UserCheck, "Pick a buyer"],
  select_bidder: [Gavel, "Pick the winner"],
} as const;

export function Notifications({ inbox, error, verified }: {
  inbox: ActionInbox; error: string; verified: boolean;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  function close() { setOpen(false); }
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) close();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !open) return;
      if (root.current?.contains(document.activeElement)) trigger.current?.focus();
      close();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return <div className="notification-menu" ref={root}
    onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) close(); }}>
    <button className="nav-icon" ref={trigger} aria-expanded={open} aria-controls={open ? "notifications-panel" : undefined}
      aria-label={`Notifications, ${inbox.count} need action`}
      onClick={() => setOpen(value => !value)}>
      <Bell size={20} aria-hidden="true"/><span className="count-badge">{inbox.count}</span>
    </button>
    {open && <section id="notifications-panel" className="notification-panel" aria-label="Notifications">
      <header><h2>Action needed <span className="count-badge">{inbox.count}</span></h2>
        <Link href="/deals" onClick={close}>See all deals</Link></header>
      {error && <p role="alert">{error}</p>}
      {inbox.items.map(item => {
        const [Icon, subtitle] = kinds[item.type as keyof typeof kinds] ?? [BellRing, "Open deal"];
        return <Link key={item.link} href={item.link} className="notification-row" onClick={close}>
          <Icon className="notification-type" size={20} aria-hidden="true"/>
          <span><strong>{item.title}</strong><small>{subtitle}</small></span><ChevronRight size={16} aria-hidden="true"/>
        </Link>;
      })}
      {!error && !inbox.items.length && <p className="notification-empty"><CheckCheck size={20} aria-hidden="true"/>
        {verified ? "You're all caught up." : "Log in with a verified account to see actions."}</p>}
    </section>}
  </div>;
}
