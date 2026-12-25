"use client";
import { ChatLink } from "@/components/chat";
import { TransactionTracker } from "@/components/deal-guidance";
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
  const target = tx.next_action.target;
  const missingContact = !tx.buyer_contact.method || !tx.buyer_contact.value;
  const active = tx.status === "pending" || tx.status === "in_progress";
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
    <div className="form-page stack transaction-page">
        <header className="row wrap">
          <h1>Transaction detail</h1>
          <StatusTag status={tx.status} />
        </header>
        <section className="next-step stack small-gap">
          <h2>What to do now</h2>
          <p>{tx.next_action.message}</p>
          <div className="deal-summary">
            <div className="deal-summary-item"><Link href={`/listings/${tx.listing.id}`}>{tx.listing.title}</Link>
              <p className="caption">{tx.listing.condition} · {tx.listing.category}</p>
              <ChatLink outlined target={"deal/"+tx.id}>Message {user?.id===tx.seller.id?"buyer":"seller"}</ChatLink>
            </div>
            <div><span className="caption">{tx.listing.kind === "auction" ? "Recorded bid" : "Agreed price"}</span>
              <p className="price">{money(tx.price)}</p>
            </div>
          </div>
          {target === "accept-deal" && (
            <>
              {missingContact && (
                <div
                  className="contact-warning stack small-gap"
                  id="contact-warning"
                  role="alert"
                >
                  <p>Add your contact method and value before accepting.</p>
                  <Link
                    className="button"
                    href={`/profile/${tx.buyer.id}?next=/transactions/${tx.id}#edit-contact`}
                  >
                    Add contact info
                  </Link>
                </div>
              )}
              <button
                className="primary"
                id="accept-deal"
                disabled={missingContact || action.busy}
                aria-describedby={missingContact ? "contact-warning" : undefined}
                onClick={() => act("accept")}
              >
                Accept transaction
              </button>
              <ErrorText>{actionName === "accept" && action.error}</ErrorText>
            </>
          )}
          {target === "complete-deal" && <>
            <button className="primary" id="complete-deal" disabled={action.busy} onClick={() => act("confirm")}>Mark as completed</button>
            <ErrorText>{actionName === "confirm" && action.error}</ErrorText>
          </>}
          {target === "review-deal" && (
            <form
              id="review-deal" className="stack small-gap"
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
                Leave review
              </button>
              <ErrorText>{actionName === "review" && (Object.values(action.fields).join(" ") || action.error)}</ErrorText>
            </form>
          )}
          <div className="row wrap deal-tools">
            {target === "accept-deal" && <button className="ghost" disabled={action.busy}
              onClick={() => { if (window.confirm("Decline this transaction?")) void act("decline"); }}>Decline transaction</button>}
            {active && <button className="ghost" disabled={action.busy}
              onClick={() => { if (window.confirm("Cancel this transaction and make the listing available again?")) void act("cancel"); }}>Cancel transaction</button>}
            <button className="ghost" disabled={result.loading} onClick={result.reload}>Refresh transaction</button>
          </div>
          <ErrorText>{["cancel", "decline"].includes(actionName) && action.error}</ErrorText>
          {feedback && <p className="success" role="status">{feedback}</p>}
          <ErrorText>{result.error}</ErrorText>
        </section>
        <TransactionTracker transaction={tx} />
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
        </section>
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
