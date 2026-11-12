"use client";
import Link from "next/link";
import { use, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, money, send, taipei, useAction, useResource } from "@/lib/api";
import type { Bid, Listing, Person } from "@/lib/types";
import {
  SellerLine,
  ContactButton,
  Countdown,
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
  const [feedback, setFeedback] = useState("");
  const [photo, setPhoto] = useState(0);
  const [buyer, setBuyer] = useState<Person | null>(null);
  const [username, setUsername] = useState("");
  const [price, setPrice] = useState("");
  const [bid, setBid] = useState("");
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
        {result.loading && <p className="loading" role="status">Loading listing…</p>}
      </div>
    );
  const own = user?.id === listing.seller.id;
  const canSelect =
    own &&
    ((listing.kind === "negotiable" && listing.status === "available") ||
      listing.status === "awaiting_selection");
  return (
    <div className="split">
      <div className="main-column stack">
        <Link href="/">Marketplace</Link>
        <div className="stack small-gap">
          <div className="row wrap">
            <StatusTag status={listing.status} />
            {listing.seed_data && <span className="caption">Seed data</span>}
          </div>
          <h1>{listing.title}</h1>
          <SellerLine seller={listing.seller} />
          <p className="caption">
            {listing.category} · {listing.condition}
          </p>
        </div>
        <div>
          {listing.images.length ? (
            <>
              <img
                className="gallery-main"
                src={
                  listing.images[Math.min(photo, listing.images.length - 1)].url
                }
                alt={listing.title}
              />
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
        <section>
          <h2>Item details</h2>
          <p className="description">{listing.description}</p>
          <dl className="details mt-6">
            <dt>Condition</dt>
            <dd>{listing.condition}</dd>
            <dt>Category</dt>
            <dd>{listing.category}</dd>
            <dt>Pickup note</dt>
            <dd>{listing.pickup_note}</dd>
          </dl>
        </section>
        {listing.estimate && <EstimateView estimate={listing.estimate} />}
        {listing.kind === "auction" && (
          <section className="stack">
            <div>
              <h2>Bid ranking</h2>
              <ErrorText>{bids.error}</ErrorText>
              {!bids.data?.ranking.length ? (
                <p className="caption">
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
                            <Link href={`/profile/${entry.bidder.id}`}>
                              @{entry.bidder.username}
                            </Link>
                          </td>
                          <td>{money(entry.amount)}</td>
                          {own && listing.status === "awaiting_selection" && (
                            <td>
                              <ContactButton
                                endpoint={`/listings/${id}/bidders/${entry.bidder.id}/contact`}
                              />
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            <div>
              <h2>Bid history</h2>
              {bids.data?.history.map((entry) => (
                <p className="caption" key={entry.id}>
                  <Link href={`/profile/${entry.bidder.id}`}>
                    @{entry.bidder.username}
                  </Link>{" "}
                  · {money(entry.amount)} · {taipei(entry.created_at)} (Taipei)
                </p>
              ))}
            </div>
          </section>
        )}
      </div>
      <aside className="side-column stack">
        <section className="stack small-gap">
          <h2>
            {listing.kind === "auction" ? "Auction" : "Negotiable listing"}
          </h2>
          {listing.kind === "negotiable" ? (
            <>
              <p className="price">
                Asking price: {money(listing.price)} · Negotiable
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
                Starting price: {money(listing.price)}
                <br />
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
                      if (!window.confirm(`Place a bid of ${money(Number(bid))}? The seller selects a buyer after bidding closes. The highest bid does not guarantee purchase.`)) return;
                      void action.run(async () => {
                        await send(`/listings/${id}/bids`, {
                          amount: Number(bid),
                        });
                        setBid("");
                        setFeedback("Your bid was placed.");
                        result.reload();
                        bids.reload();
                      });
                    }}
                  >
                    <Field label="Your bid (NT$)">
                      <input
                        type="number"
                        min="0"
                        step="1"
                        required
                        value={bid}
                        onChange={(e) => setBid(e.target.value)}
                      />
                    </Field>
                    <button className="accent" disabled={action.busy}>
                      Place bid
                    </button>
                    <p className="caption">
                      Add your contact information to your Profile before
                      bidding.
                    </p>
                  </form>
                ) : (
                  <Link href={user ? "/verify-email" : "/login"}>
                    Verify your university email to bid
                  </Link>
                ))}
            </>
          )}
        </section>
        <section className="stack small-gap">
          <h2>Seller</h2>
          <Link href={`/profile/${listing.seller.id}`}>
            {listing.seller.display_name} · @{listing.seller.username}
          </Link>
          <p className="caption">{listing.seller.university}</p>
          <Verification verified={listing.seller.verified} />
          <RatingStars rating={listing.seller.ratings.seller} />
          <ContactButton endpoint={`/listings/${id}/contact`} />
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
        {canSelect && (
          <section className="stack">
            <h2>Select buyer</h2>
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
                void action.run(async () =>
                  setBuyer(
                    await api<Person>(
                      `/buyers/${encodeURIComponent(username)}`,
                    ),
                  ),
                );
              }}
            >
              <Field label="Exact public username">
                <input
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    setBuyer(null);
                  }}
                  required
                />
              </Field>
              <button disabled={action.busy}>Find buyer</button>
            </form>
            {buyer && (
              <div className="stack small-gap">
                <Link href={`/profile/${buyer.id}`}>
                  {buyer.display_name} · @{buyer.username}
                </Link>
                <p className="caption">{buyer.university}</p>
                <Verification verified={buyer.verified} />
                <form
                  className="stack small-gap"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void action.run(async () => {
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
                        onChange={(e) => setPrice(e.target.value)}
                      />
                    </Field>
                  )}
                  <button className="primary" disabled={action.busy}>
                    Select buyer
                  </button>
                </form>
              </div>
            )}
          </section>
        )}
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
                  <button
                    disabled={action.busy}
                    onClick={() =>
                      action.run(async () => {
                        await send(`/listings/${id}/close`);
                        setFeedback("Listing closed.");
                        result.reload();
                      })
                    }
                  >
                    Close listing
                  </button>
                )}
              {!listing.has_bids && listing.transaction_ids.length === 0 && (
                <button
                  disabled={action.busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        "Delete this listing? This cannot be undone.",
                      )
                    )
                      void action.run(async () => {
                        await send(`/listings/${id}`, undefined, "DELETE");
                        router.push(`/profile/${user!.id}`);
                      });
                  }}
                >
                  Delete listing
                </button>
              )}
            </section>
          )}
        {feedback && <p className="success" role="status">{feedback}</p>}
        <ErrorText>{action.error || result.error}</ErrorText>
      </aside>
    </div>
  );
}
