"use client";
import { Check } from "lucide-react";
import { useState } from "react";
import { useAction, taipei } from "@/lib/api";
import type { NextAction, Transaction } from "@/lib/types";
import { ErrorText } from "./ui";

export function CopyUsername({ value }: { value: string }) {
  const action = useAction();
  const [copied, setCopied] = useState(false);
  return <div className="stack small-gap">
    <p>Your username: <strong>@{value}</strong></p>
    <button type="button" disabled={action.busy} onClick={() => {
      setCopied(false);
      void action.run(async () => {
        if (!navigator.clipboard) throw new Error("Copy is unavailable. Select and copy your username above.");
        await navigator.clipboard.writeText(value);
        setCopied(true);
      });
    }}>Copy username</button>
    <ErrorText>{action.error}</ErrorText>
    {copied && <p role="status">Username copied.</p>}
  </div>;
}

export function NextStep({ action, waitingOn }: { action: NextAction; waitingOn: string | null }) {
  return <section className="next-step stack small-gap" aria-label="What to do now">
    <h2>What to do now</h2>
    <p>{action.message}</p>
    {waitingOn && <p className="caption">Waiting on @{waitingOn}</p>}
    {action.button && action.target && <a className="button primary" href={`#${action.target}`}>{action.button}</a>}
  </section>;
}

export function TransactionTracker({ transaction }: { transaction: Transaction }) {
  return <section className="stack small-gap" aria-label="Deal progress">
    <h2>Deal progress</h2>
    {["declined", "cancelled"].includes(transaction.status) &&
      <p className="warning">This deal was {transaction.status}. The exchange was not completed.</p>}
    <ol className="deal-timeline">
      {transaction.timeline.map((step, index) => <li key={step.label} className={`timeline-${step.state}`}
        aria-current={step.state === "current" ? "step" : undefined}>
        <span className="timeline-marker" aria-hidden="true">{step.state === "completed" ? <Check size={18} /> : index + 1}</span>
        <div><p><strong>{step.label}</strong><span className="caption"> · {step.state === "completed" ? "Finished" : step.state === "current" ? "Current step" : "Later"}</span></p>
          {step.timestamp && <p className="caption">{taipei(step.timestamp)} (Taipei)</p>}
        </div>
      </li>)}
    </ol>
  </section>;
}
