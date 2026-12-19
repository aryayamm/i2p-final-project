"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ApiError, money, send, taipei, useAction, useResource } from "@/lib/api";
import type { Listing, Person } from "@/lib/types";
import { Modal } from "./modal";
import { useSession } from "./shell";
import { ErrorText, Field, Identity, RatingStars } from "./ui";

type RequestRow = {
  id: string;
  buyer: Person;
  updated_at: string;
  contact_method: string;
  contact_value: string;
};

export function BuyerRequest({ listing, reload }: { listing: Listing; reload: () => void }) {
  const { user, loading } = useSession();
  const [dialog, setDialog] = useState<"request" | "withdraw" | null>(null);
  const [confirmation, setConfirmation] = useState("");
  const [contactError, setContactError] = useState(false);
  const lock = useRef(false);
  const action = useAction();
  if (loading) return null;
  if (!user) return <Link className="button primary" href={`/login?next=/listings/${listing.id}`}>Request to buy</Link>;
  if (!user.verified) return <Link href="/verify-email">Verify your university email to request this item</Link>;
  const profileLink = <Link href={`/profile/${user.id}#edit-contact`}>Edit profile contact</Link>;
  function open(mode: "withdraw" | "request") {
    action.setError("");
    setDialog(mode);
  }
  async function confirm() {
    if (lock.current || !dialog) return;
    lock.current = true;
    try {
      await action.run(async () => {
        const path = `/listings/${listing.id}/requests`;
        try {
          if (dialog === "withdraw") await send(path + "/me", undefined, "DELETE");
          else await send(path);
        } catch (error) {
          if (error instanceof ApiError && error.requiresProfileContact) setContactError(true);
          throw error;
        }
        setConfirmation(dialog === "withdraw" ? "Request withdrawn." : "Request sent.");
        setDialog(null);
        reload();
      });
    } finally { lock.current = false; }
  }
  return <div className="stack small-gap">
    {listing.requires_profile_contact && <p className="contact-warning">Add a profile contact before requesting this item. {profileLink}</p>}
    {confirmation ? <p role="status">{confirmation}</p> :
      listing.request_status === "pending" ? <>
        <p role="status">Request sent</p>
        {listing.can_withdraw && <button className="ghost request-withdraw" onClick={() => open("withdraw")}>Withdraw request</button>}
      </> : <button className="primary" disabled={!listing.can_request || contactError} onClick={() => open("request")}>Request to buy</button>}
    {contactError && !dialog && <p className="contact-warning">Add a profile contact before requesting this item. {profileLink}</p>}
    {dialog && <Modal aria-labelledby="request-title" onCancel={event => { if (lock.current) event.preventDefault(); else setDialog(null); }}>
      <div className="stack">
        <h2 id="request-title">{dialog === "withdraw" ? "Withdraw request?" : "Request to buy?"}</h2>
        <p><strong>{listing.title}</strong> · Asking price {money(listing.price)}</p>
        {dialog === "request" && <>
          <p>The seller sets the final price when picking you. Your contact (method and value from your profile) will be shared with the seller.</p>
          <p>{user.contact_method} · {user.contact_value}</p>
        </>}
        <div className="row wrap"><button autoFocus disabled={action.busy} onClick={() => setDialog(null)}>Cancel</button>
          <button className={dialog === "request" ? "primary" : "danger"} disabled={action.busy} onClick={confirm}>Confirm</button></div>
        <ErrorText>{action.error}</ErrorText>{contactError && profileLink}
      </div>
    </Modal>}
  </div>;
}

export function SellerRequests({ listing, canSelect }: { listing: Listing; canSelect: boolean }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [selected, setSelected] = useState<RequestRow | null>(null);
  const lock = useRef(false);
  const action = useAction();
  useEffect(() => {
    const timer = setTimeout(() => setFilter(query.trim()), 250);
    return () => clearTimeout(timer);
  }, [query]);
  const queue = useResource<RequestRow[]>(`/listings/${listing.id}/requests?q=${encodeURIComponent(filter)}`);
  return <section className="stack small-gap purchase-queue">
    <div className="row wrap"><h2>Who wants this?</h2><button className="ghost" disabled={queue.loading} onClick={queue.reload}>Refresh requests</button></div>
    <Field label="Search by name or username"><input type="search" value={query} maxLength={120} onChange={event => setQuery(event.target.value)} /></Field>
    {queue.loading || filter !== query.trim() ? <p className="loading" role="status">Loading requests…</p> :
      queue.error ? <><ErrorText>{queue.error}</ErrorText><button onClick={queue.reload}>Retry</button></> :
      queue.data?.length ? queue.data.map(row => <article className="request-row stack small-gap" key={row.id}>
        <Identity person={row.buyer} />
        <p>{row.buyer.university} · {taipei(row.updated_at)} (Taipei)</p>
        <div>Buyer rating <RatingStars rating={row.buyer.ratings.buyer} /></div>
        <div>Seller rating <RatingStars rating={row.buyer.ratings.seller} /></div>
        <p>{row.contact_method} · {row.contact_value}</p>
        {canSelect && <button aria-label={`Select @${row.buyer.username}`} onClick={() => { action.setError(""); setSelected(row); }}>Select</button>}
      </article>) : <p className="empty">{filter ? "No requests match this search." : canSelect ? "No requests yet. Buyers can press Request to buy." : "No other pending requests."}</p>}
    {selected && <Modal aria-labelledby="select-request-title" onCancel={event => { if (lock.current) event.preventDefault(); else setSelected(null); }}>
      <form className="stack" onSubmit={async event => {
        event.preventDefault();
        if (lock.current) return;
        lock.current = true;
        const price = Number(new FormData(event.currentTarget).get("price"));
        try {
          await action.run(async () => {
            const tx = await send<{ id: string }>(`/listings/${listing.id}/select-buyer`, { request_id: selected.id, price });
            setSelected(null);
            router.push(`/transactions/${tx.id}`);
          });
        } finally { lock.current = false; }
      }}>
        <h2 id="select-request-title">Select buyer</h2>
        <p>Select <strong>{selected.buyer.display_name} · @{selected.buyer.username}</strong> for {listing.title}?</p>
        <Field label="Agreed price (NT$)"><input name="price" type="number" defaultValue={listing.price} min="0" max="100000000" step="1" required /></Field>
        <div className="row wrap"><button type="button" disabled={action.busy} onClick={() => setSelected(null)}>Cancel</button>
          <button className="primary" disabled={action.busy}>Confirm selection</button></div>
        <ErrorText>{Object.values(action.fields).join(" ") || action.error}</ErrorText>
      </form>
    </Modal>}
  </section>;
}
