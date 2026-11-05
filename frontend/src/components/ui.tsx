"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, Clock, Star } from "lucide-react";
import { api, money, useAction } from "@/lib/api";
import type { Contact, Listing, Rating, Estimate } from "@/lib/types";
import { useSession } from "./shell";

export function ErrorText({ children }: { children: React.ReactNode }) {
  return children ? (
    <p className="error" role="alert">
      {children}
    </p>
  ) : null;
}
export function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
export function Verification({ verified }: { verified: boolean }) {
  return verified ? (
    <span className="verification">
      <Check size={16} strokeWidth={1.5} />
      University email verified
    </span>
  ) : (
    <span className="caption">Email not verified</span>
  );
}
export function RatingStars({ rating }: { rating: Rating }) {
  return rating.count ? (
    <span className="rating">
      <Star size={16} strokeWidth={1.5} />
      {rating.average?.toFixed(1)}{" "}
      <span className="caption">
        ({rating.count} {rating.count === 1 ? "review" : "reviews"})
      </span>
    </span>
  ) : (
    <span className="caption">No reviews yet</span>
  );
}
const statuses: Record<string, string> = {
  available: "Available",
  reserved: "Pending acceptance",
  pending: "Pending acceptance",
  in_progress: "In progress",
  awaiting_selection: "Awaiting seller selection",
  ended_without_bids: "Ended without bids",
  sold: "Sold",
  closed: "Closed",
  open: "Open",
  completed: "Completed",
  cancelled: "Cancelled",
  declined: "Declined",
};
export function StatusTag({ status }: { status: string }) {
  return <span className="tag">{statuses[status] || status}</span>;
}
export function Countdown({ deadline }: { deadline: string }) {
  const [remaining, setRemaining] = useState<number | null>(null);
  useEffect(() => {
    const update = () =>
      setRemaining(Math.max(0, new Date(deadline).getTime() - Date.now()));
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [deadline]);
  if (remaining === null) return <span>Auction</span>;
  const minutes = Math.ceil(remaining / 60000);
  return (
    <span className="inline">
      <Clock size={16} strokeWidth={1.5} />
      Auction ·{" "}
      {remaining === 0
        ? "bidding ended"
        : `ends in ${Math.floor(minutes / 60)}h ${minutes % 60}m`}
    </span>
  );
}
export function ListingCard({ listing }: { listing: Listing }) {
  return (
    <article className="listing-card">
      <Link
        href={`/listings/${listing.id}`}
        className="photo-link"
        tabIndex={-1}
        aria-hidden="true"
      >
        {listing.images[0] ? (
          <img src={listing.images[0].thumbnail_url} alt="" loading="lazy" />
        ) : (
          <span className="no-photo">No photo supplied</span>
        )}
      </Link>
      <div className="listing-copy">
        <div className="row wrap">
          <span className="tag">
            {listing.kind === "auction" && listing.ends_at ? (
              <Countdown deadline={listing.ends_at} />
            ) : (
              "Negotiable"
            )}
          </span>
          <StatusTag status={listing.status} />
        </div>
        <h2>
          <Link href={`/listings/${listing.id}`}>{listing.title}</Link>
        </h2>
        <p className="price">
          {money(listing.current_price)}{" "}
          <span className="caption">
            {listing.kind === "auction"
              ? listing.has_bids
                ? "current bid"
                : "starting price"
              : "asking price"}
          </span>
        </p>
        <p className="caption">
          {listing.condition} · {listing.seller.university}
        </p>
        <RatingStars rating={listing.seller.ratings.seller} />
        {listing.seed_data && <p className="caption">Seed data</p>}
      </div>
    </article>
  );
}
export function ListingGrid({ listings }: { listings: Listing[] }) {
  return listings.length ? (
    <div className="listing-grid">
      {listings.map((item) => (
        <ListingCard key={item.id} listing={item} />
      ))}
    </div>
  ) : (
    <p className="empty">
      No listings match. Change the filters or{" "}
      <Link href="/sell">publish a listing</Link>.
    </p>
  );
}
export function ContactButton({ endpoint }: { endpoint: string }) {
  const { user } = useSession();
  const [contact, setContact] = useState<Contact | null>(null);
  const action = useAction();
  if (!user?.verified)
    return (
      <p className="caption">
        <Link href={user ? "/verify-email" : "/login"}>
          Verify your university email
        </Link>{" "}
        to show contact information.
      </p>
    );
  return (
    <div className="stack small-gap">
      {contact ? (
        <p className="contact">
          {contact.value
            ? `${contact.method}: ${contact.value}`
            : "This user has not supplied contact information."}
        </p>
      ) : (
        <button
          disabled={action.busy}
          onClick={() =>
            action.run(async () => setContact(await api<Contact>(endpoint)))
          }
        >
          Show contact
        </button>
      )}
      <ErrorText>{action.error}</ErrorText>
    </div>
  );
}
export function EstimateView({ estimate }: { estimate: Estimate }) {
  return (
    <section className="estimate">
      <h2>AI price estimate</h2>
      <p>
        {money(estimate.low)}–{money(estimate.high)}
      </p>
      <p>{estimate.explanation}</p>
      <p className="caption">{estimate.label}</p>
    </section>
  );
}
export function Gate({ children }: { children: React.ReactNode }) {
  const { user, loading } = useSession();
  if (loading) return <p className="empty">Checking your session…</p>;
  if (!user)
    return (
      <p className="empty">
        <Link href="/login">Log in</Link> to continue. You can browse listings
        without an account.
      </p>
    );
  if (!user.verified)
    return (
      <p className="empty">
        <Link href="/verify-email">Verify your university email</Link> to
        continue.
      </p>
    );
  return children;
}
export function Pagination({
  page,
  total,
  size,
  change,
}: {
  page: number;
  total: number;
  size: number;
  change: (page: number) => void;
}) {
  return (
    <div className="pagination">
      <button disabled={page <= 1} onClick={() => change(page - 1)}>
        Previous
      </button>
      <span className="caption">
        Page {page} of {Math.max(1, Math.ceil(total / size))}
      </span>
      <button disabled={page * size >= total} onClick={() => change(page + 1)}>
        Next
      </button>
    </div>
  );
}
