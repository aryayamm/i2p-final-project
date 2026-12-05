"use client";

import Link from "next/link";
import { Handshake } from "lucide-react";
import { useEffect } from "react";
import { money, useResource } from "@/lib/api";
import type { Deals } from "@/lib/types";
import { ErrorText, Gate, Identity, StatusTag } from "@/components/ui";
import styles from "./deals.module.css";

const groups = [
  ["action_needed", "Action needed", "Your turn"],
  ["in_progress", "In progress", "Waiting or meeting"],
  ["done", "Done", "Past exchanges"],
] as const;

function DealList() {
  const result = useResource<Deals>("/me/deals");
  useEffect(() => {
    const refresh = () => { if (!document.hidden) result.reload(); };
    const timer = setInterval(refresh, 30000);
    document.addEventListener("visibilitychange", refresh);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, [result.reload]);

  const hasDeals = result.data && groups.some(([key]) => result.data!.groups[key].length > 0);

  return <div className={styles.page}>
    <header className={styles.heading}>
      <div>
        <p className={styles.eyebrow}>YOUR EXCHANGES</p>
        <h1>My deals</h1>
        <p className={styles.intro}>See what needs your attention and follow each exchange through to the end.</p>
      </div>
      <button className={styles.refresh} onClick={result.reload} disabled={result.loading}>Refresh deals</button>
    </header>

    <ErrorText>{result.error}</ErrorText>
    {result.loading && !result.data && <p className="loading" role="status">Loading your deals…</p>}

    {result.data && <>
      <div className={styles.overview} aria-label="Deal status summary">
        {groups.map(([key, label, description]) =>
          <div className={`${styles.overviewItem} ${key === "action_needed" ? styles.priority : ""}`} key={key}>
            <span className={styles.overviewLabel}>{label}</span>
            <strong className={styles.overviewCount}>{result.data!.groups[key].length}</strong>
            <span className={styles.overviewDescription}>{description}</span>
          </div>)}
      </div>

      {!hasDeals ? <section className={styles.allEmpty}>
        <span className={styles.emptyIcon}><Handshake size={30} strokeWidth={1.6} aria-hidden="true" /></span>
        <h2>No deals yet</h2>
        <p>Your requests, selected bids, and exchanges will appear here as they move forward.</p>
        <Link className="button primary" href="/marketplace">Browse the marketplace</Link>
      </section> : <div className={styles.sections}>
        {groups.map(([key, label]) => result.data!.groups[key].length > 0 &&
          <section className={styles.group} key={key} aria-labelledby={`deals-${key}`}>
            <div className={styles.groupHeading}>
              <h2 id={`deals-${key}`}>{label}</h2>
              <span className={styles.groupCount}>{result.data!.groups[key].length}</span>
            </div>
            <div className={styles.cards}>
              {result.data!.groups[key].map((deal) =>
                <article key={deal.id} className={styles.card}>
                  <div className={styles.cardHeading}>
                    <h3>{deal.title}</h3>
                    <StatusTag status={deal.status} />
                  </div>
                  <div className={styles.meta}>
                    {deal.price !== null && <strong>{money(deal.price)}</strong>}
                    {deal.other_party ? <Identity person={deal.other_party} /> : <span>Buyer not selected yet</span>}
                  </div>
                  <div className={styles.step}>
                    <span>Current step</span>
                    <strong>{deal.current_step}</strong>
                    <p>{deal.next_action.message}</p>
                  </div>
                  <Link className={`button ${key === "action_needed" ? "primary" : "secondary"}`} href={deal.link} aria-label={`Open deal: ${deal.title}`}>
                    {key === "action_needed" ? "See what to do" : "View details"}
                  </Link>
                </article>)}
            </div>
          </section>)}
      </div>}
    </>}

    <p className={styles.help}>New to campus exchanges? <Link href="/guide">Read how it works</Link></p>
  </div>;
}

export default function Page() { return <Gate><DealList /></Gate>; }
