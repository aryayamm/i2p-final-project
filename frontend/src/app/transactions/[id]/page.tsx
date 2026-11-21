"use client";
import { NextStep, TransactionTracker } from "@/components/deal-guidance";
import Link from "next/link";
import { use, useState } from "react";
import { money, send, useAction, useResource } from "@/lib/api";
import type { Transaction } from "@/lib/types";
import { useSession } from "@/components/shell";
import {
  Identity,
  ContactCard,
  ErrorText,
  Field,
  Gate,
  RatingStars,
  StatusTag,
} from "@/components/ui";

function TransactionContent({ id }: { id: string }) {
  const result = useResource<Transaction>(`/transactions/${id}`);
  const { user } = useSession();
  const action = useAction();
  const [actionName, setActionName] = useState("");
  const [feedback, setFeedback] = useState("");
  const tx = result.data;
  if (!tx)
    return (
      <div className="content">
        <ErrorText>{result.error}</ErrorText>
        {result.loading && (
          <p className="loading" role="status">
            Loading transaction…
          </p>
        )}
      </div>
    );
  const buyer = user?.id === tx.buyer.id;
  const confirmed = buyer ? tx.buyer_confirmed : tx.seller_confirmed;
  const ended = ["completed", "declined", "cancelled"].includes(tx.status);
  const ownReview = tx.reviews.find((review) => review.author_id === user?.id);
  const act = (name: string) => {
    setActionName(name);
    return action.run(async () => {
      await send(`/transactions/${id}/actions`, { action: name });
      setFeedback(
        name === "confirm"
          ? "Your completion confirmation was saved."
          : `Transaction ${name === "accept" ? "accepted" : name === "decline" ? "declined" : "cancelled"}.`,
      );
      result.reload();
    });
  };
  return (
    <div className="split">
      <div className="main-column stack">
        <header className="row wrap">
          <h1>Transaction detail</h1>
          <StatusTag status={tx.status} />
        </header>
        <TransactionTracker transaction={tx} />
        <NextStep action={tx.next_action} waitingOn={tx.waiting_on} />
        <section className="stack small-gap">
          <h2>Item summary</h2>
          <Link href={`/listings/${tx.listing.id}`}>{tx.listing.title}</Link>
          <p>
            {tx.listing.condition} · {tx.listing.category}
          </p>
          <p>Agreed price: {money(tx.price)}</p>
          <p className="caption">
            Payment and exchange happen outside AgoraP2P.
          </p>
        </section>
        <section>
          <h2>Participants</h2>
          <dl className="details">
            <dt>Seller</dt>
            <dd>
              <Identity person={tx.seller} />
            </dd>
            <dt>Buyer</dt>
            <dd>
              <Identity person={tx.buyer} />
            </dd>
          </dl>
        </section>
        <section className="stack small-gap">
          <h2>Exchange arrangements</h2>
          <h3>Seller contact</h3>
          <ContactCard contact={tx.seller_contact} />
          <h3>Buyer contact</h3>
          <ContactCard contact={tx.buyer_contact} />
          <p>Pickup note: {tx.listing.pickup_note}</p>
        </section>
        <section className="stack small-gap">
          <h2>Completion confirmations</h2>
          <p>Seller: {tx.seller_confirmed ? "Confirmed" : "Not confirmed"}</p>
          <p>Buyer: {tx.buyer_confirmed ? "Confirmed" : "Not confirmed"}</p>
          <p className="caption">
            The listing becomes sold only after both participants confirm.
          </p>
        </section>
        <section>
          <h2>Reviews</h2>
          {tx.reviews.map((review) => (
            <article key={review.author_id} className="review">
              <Identity
                person={review.author_id === tx.buyer.id ? tx.buyer : tx.seller}
              />
              <p className="caption">
                {review.author_id === tx.buyer.id
                  ? "Buyer’s review of seller"
                  : "Seller’s review of buyer"}
              </p>
              <RatingStars rating={{ average: review.rating, count: 1 }} />
              <p>{review.body || "No written review."}</p>
            </article>
          ))}
          {tx.status !== "completed" && (
            <p className="caption">
              Reviews unlock after both participants confirm completion.
              Declined and cancelled transactions cannot be reviewed.
            </p>
          )}
          {tx.status === "completed" && !ownReview && (
            <form
              id="review-deal" className="stack mt-4"
              onSubmit={(event) => {
                event.preventDefault();
                const values = Object.fromEntries(
                  new FormData(event.currentTarget),
                );
                setActionName("review");
                void action.run(async () => {
                  await send(`/transactions/${id}/reviews`, {
                    rating: Number(values.rating),
                    body: values.body,
                  });
                  setFeedback("Your review was saved.");
                  result.reload();
                });
              }}
            >
              <Field label={`Rate the ${buyer ? "seller" : "buyer"}`}>
                <select name="rating" required defaultValue="">
                  <option value="" disabled>
                    Select 1–5 stars
                  </option>
                  {[1, 2, 3, 4, 5].map((value) => (
                    <option key={value} value={value}>
                      {value} {value === 1 ? "star" : "stars"}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Written review (optional)">
                <textarea name="body" maxLength={2000} />
              </Field>
              <button className="primary" disabled={action.busy}>
                Submit review
              </button>
              <ErrorText>{actionName === "review" && (Object.values(action.fields).join(" ") || action.error)}</ErrorText>
            </form>
          )}
        </section>
      </div>
      <aside className="side-column stack">
        <h2>Transaction actions</h2>
        {tx.status === "pending" &&
          (buyer ? (
            <>
              <p>Review the item and agreed price before accepting.</p>
              <p className="caption">
                Add contact information to your Profile before acceptance.
              </p>
              <button
                className="primary"
                disabled={action.busy}
                id="accept-deal" onClick={() => act("accept")}
              >
                Accept transaction
              </button>
              <ErrorText>{actionName === "accept" && action.error}</ErrorText>
              <button disabled={action.busy} onClick={() => act("decline")}>
                Decline transaction
              </button>
              <ErrorText>{actionName === "decline" && action.error}</ErrorText>
            </>
          ) : (
            <p>Waiting for the selected buyer to accept.</p>
          ))}
        {tx.status === "in_progress" &&
          (confirmed ? (
            <p>You confirmed completion. Waiting for the other participant.</p>
          ) : (
            <>
              <p>Confirm only after payment and item exchange are complete.</p>
              <button
                className="primary"
                disabled={action.busy}
                id="complete-deal" onClick={() => act("confirm")}
              >
                Mark as completed
              </button>
              <ErrorText>{actionName === "confirm" && action.error}</ErrorText>
            </>
          ))}
        {!ended && (
          <>
          <button
            disabled={action.busy}
            onClick={() => {
              if (
                window.confirm(
                  "Cancel this transaction and make the listing available again?",
                )
              )
                void act("cancel");
            }}
          >
            Cancel transaction
          </button>
              <ErrorText>{actionName === "cancel" && action.error}</ErrorText>
          </>
        )}
        {ended && (
          <p>
            {tx.status === "completed"
              ? "Both participants confirmed the exchange."
              : "This transaction ended without a completed exchange."}
          </p>
        )}
        <button onClick={result.reload} disabled={result.loading}>
          Refresh transaction
        </button>
        {feedback && (
          <p className="success" role="status">
            {feedback}
          </p>
        )}
        <ErrorText>{result.error}</ErrorText>
      </aside>
    </div>
  );
}
export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <Gate>
      <TransactionContent id={id} />
    </Gate>
  );
}
