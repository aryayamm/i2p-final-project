"use client";
import Link from "next/link";
import { useEffect } from "react";
import { money, useResource } from "@/lib/api";
import type { Deals } from "@/lib/types";
import { ErrorText, Gate, Identity, StatusTag } from "@/components/ui";

const groups = [
  ["action_needed", "Action needed", "You’re all caught up."],
  ["in_progress", "In progress", "You have no exchanges in progress."],
  ["done", "Done", "Your finished deals will appear here."],
] as const;

function DealList() {
  const result = useResource<Deals>("/me/deals");
  useEffect(() => {
    const refresh = () => { if (!document.hidden) result.reload(); };
    const timer = setInterval(refresh, 30000);
    document.addEventListener("visibilitychange", refresh);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [result.reload]);
  return <div className="form-page stack deals-page">
    <div className="toolbar"><h1>My deals</h1><button onClick={result.reload} disabled={result.loading}>Refresh deals</button></div>
    <ErrorText>{result.error}</ErrorText>
    {result.loading && !result.data && <p className="loading" role="status">Loading your deals…</p>}
    {result.data && groups.map(([key, label, emptyMessage]) =>
      <section className="stack small-gap" key={key}>
        <h2>{label} <span className="count-badge">{result.data!.groups[key].length}</span></h2>
        {result.data!.groups[key].length ? result.data!.groups[key].map((deal) =>
          <article key={deal.id} className="deal-row stack small-gap">
            <div className="row wrap"><h3>{deal.title}</h3><StatusTag status={deal.status} />{deal.price !== null && <span>{money(deal.price)}</span>}</div>
            {deal.other_party ? <Identity person={deal.other_party} /> : <p className="caption">Buyer not selected yet</p>}
            <p>Current step: {deal.current_step}</p>
            <p>{deal.next_action.message}</p>
            <Link className={`button${key === "action_needed" ? " primary" : ""}`} href={deal.link} aria-label={`Open deal: ${deal.title}`}>Open</Link>
          </article>) : <p className="empty">{emptyMessage}</p>}
      </section>)}
    <Link href="/guide">How it works</Link>
  </div>;
}

export default function Page() { return <Gate><DealList /></Gate>; }
