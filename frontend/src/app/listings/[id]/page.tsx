"use client";
import { ChatLink } from "@/components/chat";
import { BuyerRequest, SellerRequests } from "@/components/purchase-requests";
import { Modal } from "@/components/modal";
import { CopyUsername } from "@/components/deal-guidance";
import Link from "next/link";
import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, money, send, taipei, useAction, useResource } from "@/lib/api";
import type { Bid, Listing, Person } from "@/lib/types";
import {
  BidConfirmation,
  ContactDetails,
  Countdown,
  Identity,
  ErrorText,
  EstimateView,
  Field,
  RatingStars,
  StatusTag,
  Verification,
} from "@/components/ui";
import { useSession } from "@/components/shell";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const result = useResource<Listing>(`/listings/${id}`);
  const bids = useResource<{ ranking: Bid[]; history: Bid[] }>(
    result.data?.kind === "auction" ? `/listings/${id}/bids` : null,
  );
  const { user } = useSession();
  const router = useRouter();
  const action = useAction();
  const [actionName, setActionName] = useState("");
  const runAction = (name: string, task: () => Promise<void>) => {
    setActionName(name);
    return action.run(task);
  };
  const [feedback, setFeedback] = useState("");
  const [photo, setPhoto] = useState(0);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [shareMessage, setShareMessage] = useState("");
  const [shareFallback, setShareFallback] = useState("");
  const [buyer, setBuyer] = useState<Person | null>(null);
  const [username, setUsername] = useState("");
  const [price, setPrice] = useState("");
  const [bid, setBid] = useState("");
  const [confirmBid, setConfirmBid] = useState(false);
  const listing = result.data;
  useEffect(() => {
    if (
      !listing ||
      listing.kind !== "auction" ||
      listing.status !== "available"
    )
      return;
    const refresh = () => {
      if (!document.hidden) {
        result.reload();
        bids.reload();
      }
    };
    const timer = setInterval(refresh, 15000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [listing?.kind, listing?.status, result.reload, bids.reload]);
  if (!listing)
    return (
      <div className="content">
        <ErrorText>{result.error}</ErrorText>
        {result.loading && (
          <p className="loading" role="status">
            Loading listing…
          </p>
        )}
      </div>
    );
  const own = user?.id === listing.seller.id;
  const messageSeller = (!user || user.verified) && !own && listing.status === "available" && (
    <ChatLink outlined target={`listing/${listing.id}`}>Message seller</ChatLink>
  );
  const canSelect =
    own &&
    ((listing.kind === "negotiable" && listing.status === "available") ||
      listing.status === "awaiting_selection");
  const SelectionPanel = listing.kind === "negotiable" ? "details" : "section";
  return (
    <div className="listing-detail-page">
      <div className="listing-tools">
        <Link className="listing-back" href="/marketplace">← Marketplace</Link>
        <button onClick={async () => {
          const url = `${window.location.origin}/listings/${encodeURIComponent(id)}`;
          try { await navigator.clipboard.writeText(url); setShareMessage("Link copied — ready to share."); setShareFallback(""); }
          catch { setShareMessage("Copy the link below to share this item."); setShareFallback(url); }
        }}>Copy link</button>
      </div>
      {shareMessage && <p className="caption" role="status">{shareMessage}</p>}
      {shareFallback && <label className="field"><span>Listing link</span><input readOnly value={shareFallback} onFocus={event => event.currentTarget.select()} /></label>}
      <ErrorText>{result.error}</ErrorText>
      {own && <div className="listing-owner-bar"><span className="listing-owner-label">Your listing</span>
        {(listing.kind === "auction" || ["available", "reserved", "in_progress"].includes(listing.status)) && <a href="#listing-activity">{listing.kind === "auction" ? "View bids ↓" : "View buyer requests ↓"}</a>}
      </div>}
      <div className="listing-overview">
        <div className="listing-gallery">
        <div>
          {listing.images.length ? (
            <>
              <button className="listing-photo-open" aria-label="Enlarge item photo" onClick={() => setPhotoOpen(true)}>
              <img
                className="gallery-main"
                src={
                  listing.images[Math.min(photo, listing.images.length - 1)].url
                }
                alt={listing.title}
              />
              <span className="listing-photo-hint">View larger · {Math.min(photo + 1, listing.images.length)} / {listing.images.length}</span>
              </button>
              <div className="thumbnails">
                {listing.images.map((image, index) => (
                  <button
                    key={image.id}
                    aria-label={`Show photo ${index + 1}`}
                    aria-pressed={photo === index}
                    onClick={() => setPhoto(index)}
                  >
                    <img src={image.thumbnail_url} alt="" />
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="gallery-empty">No photo supplied</div>
          )}
        </div>
        </div>
        <div className="listing-summary stack">
        <div className="stack small-gap">
          <div className="row wrap">
            <StatusTag status={listing.status} />
            {listing.seed_data && <span className="caption">Seed data</span>}
          </div>
          <h1>{listing.title}</h1>
          <p className="caption">
            {listing.category} · {listing.condition}
          </p>
        </div>
        <section className="stack small-gap">
          <h2>
            {listing.kind === "auction" ? "Auction" : "Negotiable listing"}
          </h2>
          {listing.kind === "negotiable" ? (
            <>
              <p className="price">
                {money(listing.price)} <span className="listing-price-note">Negotiable</span>
              </p>
              <p className="caption">
                Price, payment, and pickup are arranged externally. Contact the
                seller to negotiate.
              </p>
            </>
          ) : (
            <>
              <p className="price">
                {listing.has_bids ? "Highest bid" : "Starting price"}:{" "}
                {money(listing.current_price)}
              </p>
              <p className="caption">
                {listing.has_bids && <>Starting price: {money(listing.price)}<br /></>}
                Minimum increment: {money(listing.minimum_increment!)}
                <br />
                Deadline: {taipei(listing.ends_at!)} (Asia/Taipei)
              </p>
              <Countdown deadline={listing.ends_at!} />
              <p>
                The seller selects a buyer after bidding closes. The highest bid
                does not guarantee purchase.
              </p>
              <p className="caption">
                False bids can disrupt bidding. University email verification
                does not guarantee payment ability.
              </p>
              {!own &&
                listing.status === "available" &&
                (user?.verified ? (
                  <form
                    className="stack small-gap"
                    onSubmit={(event) => {
                      event.preventDefault();
                      setConfirmBid(true);
                    }}
                  >
                    <label className="field">
                      <span>Your bid (NT$)</span>
                      <input
                        type="number"
                        min={listing.has_bids ? listing.current_price + listing.minimum_increment! : listing.price}
                        step="1"
                        required
                        value={bid}
                        disabled={action.busy}
                        aria-invalid={actionName === "bid" && !!action.error}
                        aria-describedby={actionName === "bid" && action.error ? "minimum-bid bid-error" : "minimum-bid"}
                        onInvalid={(event) => {
                          event.preventDefault();
                          setActionName("bid");
                          action.setError(event.currentTarget.validationMessage);
                          event.currentTarget.focus();
                        }}
                        onChange={(e) => { setBid(e.target.value); action.setError(""); }}
                      />
                    </label>
                    <p id="minimum-bid" className="caption">Minimum bid: {money(listing.has_bids ? listing.current_price + listing.minimum_increment! : listing.price)}</p>
                    <div className="listing-action-row">
                      {messageSeller}
                      <button className="primary" disabled={action.busy}>Place bid</button>
                    </div>
                    <div id="bid-error"><ErrorText>{actionName === "bid" && action.error ? Object.values(action.fields).join(" ") || action.error : ""}</ErrorText></div>
                    <p className="caption">
                      Contact details are required to bid. <Link href={`/profile/${user.id}#edit-contact`}>Edit profile contact</Link>
                    </p>
                  </form>
                ) : (
                  <div className="listing-action-row">
                    {messageSeller}
                    <Link className="button primary" href={user ? "/verify-email" : `/login?next=/listings/${id}`}>
                    {user ? "Verify your university email to bid" : "Log in to bid"}
                    </Link>
                  </div>
                ))}
            </>
          )}
        </section>
        {!own && listing.kind === "negotiable" && listing.status === "available" &&
          <div className="listing-action-row">
            {messageSeller}
            <BuyerRequest key={`${id}:${user?.id}:${listing.request_status}`} listing={listing} reload={result.reload} />
          </div>}
        {listing.deal_guidance && <section className="next-step stack small-gap"><h2>{listing.deal_guidance.title}</h2><p>{listing.deal_guidance.message}</p>{listing.deal_guidance.copy_value && <CopyUsername value={listing.deal_guidance.copy_value} />}</section>}
        <section className="stack small-gap">
          <h2>Seller</h2>
          <Identity person={listing.seller} />
          <p className="caption">{listing.seller.university}</p>
          <Verification verified={listing.seller.verified} />
          <RatingStars rating={listing.seller.ratings.seller} />
          <ContactDetails endpoint={`/listings/${id}/contact`} />
        </section>
        {listing.transaction_ids.length > 0 && (
          <section className="stack small-gap">
            <h2>My transactions</h2>
            {listing.transaction_ids.map((tx, index) => (
              <Link key={tx} href={`/transactions/${tx}`}>
                View transaction {index + 1}
              </Link>
            ))}
          </section>
        )}
        {feedback && (
          <p className="success" role="status">
            {feedback}
          </p>
        )}
        </div>
      </div>
      <div className="listing-description">
        <section>
          <div className="stack small-gap">
            <h2>Item details</h2>
            <p className="description">{listing.description}</p>
          </div>
          <dl className="details mt-6">
            <dt>Condition</dt>
            <dd>{listing.condition}</dd>
            <dt>Category</dt>
            <dd>{listing.category}</dd>
            <dt>Pickup note</dt>
            <dd>{listing.pickup_note}</dd>
          </dl>
        </section>
        {listing.estimate && <EstimateView estimate={listing.estimate} editHref={own ? `/sell?listing=${id}` : undefined} />}
      </div>
      <div id="listing-activity" className="listing-activity stack">
        {listing.kind === "auction" && (
          <section className="stack">
            <div>
              <h2>Bid ranking</h2>
              <ErrorText>{bids.error}</ErrorText>
              {!bids.data && bids.loading && <p className="loading" role="status">Loading bids…</p>}
              {bids.data && (bids.data.ranking.length === 0 ? (
                <p className="empty">
                  No bids yet. The first bid must meet the starting price.
                </p>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Bidder</th>
                        <th>Highest bid</th>
                        {own && listing.status === "awaiting_selection" && (
                          <th>Contact</th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {bids.data.ranking.map((entry) => (
                        <tr key={entry.bidder.id}>
                          <td>
                            <Identity person={entry.bidder} />
                          </td>
                          <td>{money(entry.amount)}</td>
                          {own && listing.status === "awaiting_selection" && (
                            <td>
                              <ContactDetails
                                endpoint={`/listings/${id}/bidders/${entry.bidder.id}/contact`}
                              />
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
            {!!bids.data?.history.length && <div>
              <h2>Bid history</h2>
              {bids.data?.history.map((entry) => (
                <p className="caption" key={entry.id}>
                  <Identity person={entry.bidder} /> · {money(entry.amount)} ·{" "}
                  {taipei(entry.created_at)} (Taipei)
                </p>
              ))}
            </div>}
          </section>
        )}
        {own && listing.kind === "negotiable" && ["available", "reserved", "in_progress"].includes(listing.status) &&
          <SellerRequests key={id} listing={listing} canSelect={canSelect} />}
        {canSelect && (
          <SelectionPanel className="stack">
            {listing.kind === "negotiable" ? <summary>Select by username</summary> : <h2>Select buyer</h2>}
            <p className="caption">
              Agree externally first.{" "}
              {listing.kind === "auction"
                ? "Select a bidder; their highest recorded bid is the transaction price."
                : "Enter the exact public username and agreed price."}
            </p>
            <form
              className="stack small-gap"
              onSubmit={(event) => {
                event.preventDefault();
                void runAction("lookup", async () =>
                  setBuyer(
                    await api<Person>(
                      `/buyers/${encodeURIComponent(username)}`,
                    ),
                  ),
                );
              }}
            >
              <Field label="Buyer’s exact public username">
                <input
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    action.setError("");
                    setBuyer(null);
                  }}
                  required
                />
              </Field>
              <button disabled={action.busy}>Find buyer</button>
              <ErrorText>{actionName === "lookup" && action.error}</ErrorText>
            </form>
            {buyer && (
              <div className="stack small-gap">
                <Identity person={buyer} />
                <p className="caption">{buyer.university}</p>
                <Verification verified={buyer.verified} />
                <RatingStars rating={buyer.ratings.buyer} />
                <form
                  className="stack small-gap"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void runAction("select", async () => {
                      const tx = await send<{ id: string }>(
                        `/listings/${id}/select-buyer`,
                        {
                          username: buyer.username,
                          ...(listing.kind === "negotiable"
                            ? { price: Number(price) }
                            : {}),
                        },
                      );
                      router.push(`/transactions/${tx.id}`);
                    });
                  }}
                >
                  {listing.kind === "negotiable" && (
                    <Field label="Agreed price (NT$)">
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={price}
                        required
                        onChange={(e) => { setPrice(e.target.value); action.setError(""); }}
                      />
                    </Field>
                  )}
                  <button className="primary" disabled={action.busy}>
                    Select this buyer
                  </button>
                  <ErrorText>{actionName === "select" && action.error && (Object.values(action.fields).join(" ") || action.error)}</ErrorText>
                </form>
              </div>
            )}
          </SelectionPanel>
        )}
      </div>
      <div className="listing-management">
        {own &&
          [
            "available",
            "awaiting_selection",
            "ended_without_bids",
            "closed",
          ].includes(listing.status) && (
            <section className="stack small-gap">
              <h2>Manage listing</h2>
              {listing.status === "available" && !listing.has_bids && (
                <Link className="button" href={`/sell?listing=${id}`}>
                  Edit listing
                </Link>
              )}
              {listing.status !== "closed" &&
                (!listing.has_bids ||
                  listing.status === "awaiting_selection") && (
                  <>
                  <button
                    disabled={action.busy}
                    onClick={() =>
                      runAction("close", async () => {
                        await send(`/listings/${id}/close`);
                        setFeedback("Listing closed.");
                        result.reload();
                      })
                    }
                  >
                    Close listing
                  </button>
                  <ErrorText>{actionName === "close" && action.error}</ErrorText>
                  </>
                )}
              {!listing.has_bids && listing.transaction_ids.length === 0 && (
                <>
                <button
                  className="danger"
                  disabled={action.busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        "Delete this listing? This cannot be undone.",
                      )
                    )
                      void runAction("delete", async () => {
                        await send(`/listings/${id}`, undefined, "DELETE");
                        router.push(`/profile/${user!.id}`);
                      });
                  }}
                >
                  Delete listing
                </button>
                <ErrorText>{actionName === "delete" && action.error}</ErrorText>
                </>
              )}
            </section>
          )}
      </div>
      {photoOpen && listing.images.length > 0 && <Modal aria-labelledby="photo-viewer-title" onCancel={() => setPhotoOpen(false)} onKeyDown={event => {
        if (event.key === "ArrowRight") { event.preventDefault(); setPhoto((Math.min(photo, listing.images.length - 1) + 1) % listing.images.length); }
        if (event.key === "ArrowLeft") { event.preventDefault(); setPhoto((Math.min(photo, listing.images.length - 1) - 1 + listing.images.length) % listing.images.length); }
      }}>
        <div className="listing-photo-viewer">
          <div className="listing-tools"><h2 id="photo-viewer-title">{listing.title}</h2><button autoFocus onClick={() => setPhotoOpen(false)}>Close</button></div>
          <img src={listing.images[Math.min(photo, listing.images.length - 1)].url} alt={`${listing.title}, photo ${Math.min(photo + 1, listing.images.length)}`} />
          <div className="listing-photo-controls">
            <button disabled={listing.images.length < 2} onClick={() => setPhoto((Math.min(photo, listing.images.length - 1) - 1 + listing.images.length) % listing.images.length)}>Previous photo</button>
            <span role="status">{Math.min(photo + 1, listing.images.length)} / {listing.images.length}</span>
            <button disabled={listing.images.length < 2} onClick={() => setPhoto((Math.min(photo, listing.images.length - 1) + 1) % listing.images.length)}>Next photo</button>
          </div>
        </div>
      </Modal>}
      {confirmBid && (
        <BidConfirmation
          amount={Number(bid)}
          busy={action.busy}
          close={() => setConfirmBid(false)}
          confirm={() => {
            setConfirmBid(false);
            void runAction("bid", async () => {
              await send(`/listings/${id}/bids`, { amount: Number(bid) });
              setBid("");
              setFeedback("Your bid was placed.");
              result.reload();
              bids.reload();
            });
          }}
        />
      )}
    </div>
  );
}
