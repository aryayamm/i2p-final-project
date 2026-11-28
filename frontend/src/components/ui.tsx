"use client";
import { Modal } from "./modal";
import Link from "next/link";
import {
  Children,
  cloneElement,
  createContext,
  isValidElement,
  useContext,
  useEffect,
  useId,
  useState,
} from "react";
import { Check, Clock, Star } from "lucide-react";
import { api, money, useAction } from "@/lib/api";
import type { Contact, Listing, Rating, Estimate, Person } from "@/lib/types";
import { useSession } from "./shell";

export function ErrorText({ children }: { children: React.ReactNode }) {
  return children ? (
    <p className="error" role="alert">
      {children}
    </p>
  ) : null;
}
export const FieldErrors = createContext<Record<string, string>>({});
export function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  const errors = useContext(FieldErrors);
  const id = useId();
  const [nativeError, setNativeError] = useState("");
  const controls = Children.toArray(children);
  const control = controls.find(
    (child) => isValidElement<{ name?: string }>(child) && child.props.name,
  );
  const name = isValidElement<{ name?: string }>(control)
    ? control.props.name
    : undefined;
  const error = (name ? errors[name] : "") || nativeError;
  return (
    <label
      className="field"
      onInvalid={(event) => {
        event.preventDefault();
        setNativeError((event.target as HTMLInputElement).validationMessage);
        const target = event.target as HTMLInputElement;
        if (target.form?.querySelector(":invalid") === target) target.focus();
      }}
      onInput={() => setNativeError("")}
    >
      <span id={`${id}-label`}>{label}</span>
      {controls.map((child) =>
        isValidElement(child) &&
        typeof child.type === "string" &&
        ["input", "select", "textarea"].includes(child.type)
          ? cloneElement(child as React.ReactElement<Record<string, unknown>>, {
              "aria-labelledby": `${id}-label`,
              "aria-invalid": error ? true : undefined,
              "aria-describedby": error ? id : undefined,
            })
          : child,
      )}
      {error && (
        <span id={id} className="field-error" role="alert">
          {error}
        </span>
      )}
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
  return (
    <span className={`tag status-${status}`}>{statuses[status] || status}</span>
  );
}
export function Countdown({ deadline, compact = false }: { deadline: string; compact?: boolean }) {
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
  if (compact) {
    if (!minutes) return <span>Bidding ended</span>;
    const left = minutes >= 1440 ? Math.ceil(minutes / 1440) + "d" : minutes >= 60 ? Math.ceil(minutes / 60) + "h" : minutes + "m";
    return <span>Auction · {left} left</span>;
  }
  return (
    <span className="inline countdown">
      <Clock size={16} strokeWidth={1.5} />
      Auction ·{" "}
      {remaining === 0
        ? "bidding ended"
        : `ends in ${Math.floor(minutes / 60)}h ${minutes % 60}m`}
    </span>
  );
}
export function Avatar({
  person,
  large = false,
}: {
  person: Pick<Person, "display_name" | "avatar_thumbnail_url">;
  large?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [person.avatar_thumbnail_url]);
  const initials = person.display_name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => Array.from(part)[0])
    .join("")
    .toUpperCase();
  return (
    <span
      className={`avatar${large ? " avatar-large" : ""}`}
      aria-hidden="true"
    >
      {person.avatar_thumbnail_url && !failed ? (
        <img
          src={person.avatar_thumbnail_url}
          alt=""
          onError={() => setFailed(true)}
        />
      ) : (
        initials
      )}
    </span>
  );
}
export function Identity({
  person,
}: {
  person: Pick<
    Person,
    "id" | "display_name" | "username" | "avatar_thumbnail_url"
  >;
}) {
  return (
    <Link className="identity" href={`/profile/${person.id}`}>
      <Avatar person={person} />
      <span>
        {person.display_name} · @{person.username}
      </span>
    </Link>
  );
}
export function SellerLine({ seller }: { seller: Listing["seller"] }) {
  return (
    <Link className="seller-line" href={`/profile/${seller.id}`}>
      <Avatar person={seller} /> {seller.display_name} · @{seller.username} ·{" "}
      {seller.ratings.seller.count ? (
        <RatingStars rating={seller.ratings.seller} />
      ) : (
        <span>New seller</span>
      )}
    </Link>
  );
}
export function ListingCard({
  listing,
  hideSeller = false,
}: {
  listing: Listing;
  hideSeller?: boolean;
}) {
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
      {listing.status !== "available" ? (
        <span className={`card-state tag status-${listing.status}`}>
          {["awaiting_selection", "ended_without_bids"].includes(listing.status) ? "Bidding ended" : listing.status === "reserved" ? "Reserved" : statuses[listing.status] || listing.status}
        </span>
      ) : listing.kind === "auction" && listing.ends_at ? (
        <span className="card-state tag"><Countdown deadline={listing.ends_at} compact /></span>
      ) : null}
      <div className="listing-copy">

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
              : "Negotiable"}
          </span>
        </p>
        {!hideSeller && <div className="card-seller">
          <Link href={`/profile/${listing.seller.id}`}><Avatar person={listing.seller} /><span>{listing.seller.display_name}</span></Link>
          <RatingStars rating={listing.seller.ratings.seller} />
        </div>}
        <p className="caption">
          {listing.condition} · {listing.seller.university}
        </p>
        {listing.seed_data && <p className="caption">Seed data</p>}
      </div>
    </article>
  );
}
export function ListingGrid({
  listings,
  hideSeller = false,
  showSell = false,
}: {
  listings: Listing[];
  hideSeller?: boolean;
  showSell?: boolean;
}) {
  return listings.length || showSell ? (
    <div className="listing-grid">
      {showSell && <Link className="sell-card" href="/sell">+ Sell item</Link>}
      {listings.map((item) => (
        <ListingCard key={item.id} listing={item} hideSeller={hideSeller} />
      ))}
    </div>
  ) : (
    <p className="empty">
      No listings match. Change the filters or{" "}
      <Link href="/sell">publish a listing</Link>.
    </p>
  );
}
export function ContactDetails({ endpoint }: { endpoint: string }) {
  const { user } = useSession();
  // Keep responses scoped to both the endpoint and the current session.
  return user?.verified ? (
    <LoadedContact key={`${user.id}:${endpoint}`} endpoint={endpoint} />
  ) : (
    <p className="caption">
      <Link href={user ? "/verify-email" : "/login"}>Verify your university email</Link>{" "}
      to show contact information.
    </p>
  );
}
function LoadedContact({ endpoint }: { endpoint: string }) {
  const [contact, setContact] = useState<Contact | null>(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let alive = true;
    setError("");
    api<Contact>(endpoint).then((value) => {
      if (alive) setContact(value);
    }).catch((error: Error) => {
      if (alive) setError(error.message);
    });
    return () => { alive = false; };
  }, [endpoint, revision]);
  if (contact) return <ContactCard contact={contact} />;
  return error ? (
    <div className="stack small-gap">
      <button onClick={() => setRevision((value) => value + 1)}>Retry loading contact</button>
      <ErrorText>{error}</ErrorText>
    </div>
  ) : <p role="status">Loading contact…</p>;
}
export function ContactCard({ contact }: { contact: Contact }) {
  const copy = useAction();
  const [copied, setCopied] = useState(false);
  useEffect(() => { setCopied(false); copy.setError(""); }, [contact.method, contact.value]);
  return (
    <div className="contact-card stack small-gap">
      <p className="caption">{contact.method || "Contact"}</p>
      <p className="contact-value">{contact.value || "This user has not supplied contact information."}</p>
      {contact.value && <button type="button" disabled={copy.busy} onClick={() => {
        setCopied(false);
        void copy.run(async () => {
          if (!navigator.clipboard) throw new Error("Copy is unavailable. Select and copy the contact value above.");
          await navigator.clipboard.writeText(contact.value);
          setCopied(true);
        });
      }}>Copy contact</button>}
      <ErrorText>{copy.error}</ErrorText>
      {copied && <p role="status">Contact copied.</p>}
    </div>
  );
}
export function EstimateView({ estimate, seller = false, editHref }: { estimate: Estimate; seller?: boolean; editHref?: string }) {
  return (
    <section className="estimate">
      <h2>{seller ? "AI price estimate" : "AI estimate made when posted"}</h2>
      <p>
        {money(estimate.low)}–{money(estimate.high)}, confidence {estimate.confidence}
      </p>
      {estimate.factors.length > 0 && <ul>{estimate.factors.map((factor, index) => <li key={index}>{factor}</li>)}</ul>}
      <p>{estimate.explanation}</p>
      {estimate.volatile && <p className="warning">Prices for this item change fast. Check current listings.</p>}
      <p className="caption">Based on general knowledge, may be out of date.</p>
      <p className="caption">{estimate.label}</p>
      {editHref && <Link href={editHref}>Manage published estimate</Link>}
    </section>
  );
}
export function Gate({ children }: { children: React.ReactNode }) {
  const { user, loading } = useSession();
  if (loading)
    return (
      <p className="loading" role="status">
        Checking your session…
      </p>
    );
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

export function BidConfirmation({
  amount,
  close,
  confirm,
  busy,
}: {
  amount: number;
  close: () => void;
  confirm: () => void;
  busy: boolean;
}) {
  return (
    <Modal
      aria-labelledby="bid-confirmation-title"
      onCancel={close}
    >
      <div className="stack">
        <h2 id="bid-confirmation-title">Confirm your bid</h2>
        <p>Place a bid of {money(amount)}?</p>
        <p>
          The seller selects a buyer after bidding closes. The highest bid does
          not guarantee purchase.
        </p>
        <div className="row wrap">
          <button autoFocus disabled={busy} onClick={close}>
            Cancel
          </button>
          <button className="accent" disabled={busy} onClick={confirm}>
            Confirm bid
          </button>
        </div>
      </div>
    </Modal>
  );
}
