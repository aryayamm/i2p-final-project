"use client";
import Link from "next/link";
import { use, useState } from "react";
import { useRouter } from "next/navigation";
import { money, send, useAction, useResource } from "@/lib/api";
import type { Profile } from "@/lib/types";
import { useSession } from "@/components/shell";
import {
  ErrorText,
  Field,
  ListingGrid,
  RatingStars,
  StatusTag,
  Verification,
} from "@/components/ui";
import { WantedPost } from "@/components/wanted";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const result = useResource<Profile>(`/profile/${id}`);
  const session = useSession();
  const router = useRouter();
  const action = useAction();
  const [saved, setSaved] = useState(false);
  const profile = result.data;
  if (!profile)
    return (
      <div className="content">
        <ErrorText>{result.error}</ErrorText>
        {result.loading && <p className="loading" role="status">Loading Profile…</p>}
      </div>
    );
  const own = session.user?.id === id;
  return (
    <div className="split">
      <div className="main-column">
        <div className="stack small-gap">
          <h1>{profile.display_name}</h1>
          <p>@{profile.username}</p>
          <p className="caption">
            {profile.university}
            {profile.seed_data ? " · Seed data" : ""}
          </p>
          <Verification verified={profile.verified} />
        </div>
        <section>
          <h2>{own ? "My listings" : "Active listings"}</h2>
          <ListingGrid listings={profile.listings} />
          {own && (
            <p className="caption mt-4">
              Open a listing to edit, close, delete, or select a buyer.
              Historical listings are preserved.
            </p>
          )}
        </section>
        <section>
          <h2>{own ? "My wanted posts" : "Open wanted posts"}</h2>
          {profile.wanted_posts.length ? (
            profile.wanted_posts.map((post) => (
              <WantedPost key={post.id} post={post} reload={result.reload} />
            ))
          ) : (
            <p className="caption">
              No wanted posts. <Link href="/forum">View the buyer forum</Link>.
            </p>
          )}
        </section>
        {own && (
          <section>
            <h2>My transactions</h2>
            {profile.transactions.length ? (
              <div className="stack">
                {profile.transactions.map((tx) => (
                  <div className="row wrap" key={tx.id}>
                    <Link href={`/transactions/${tx.id}`}>{tx.title}</Link>
                    <StatusTag status={tx.status} />
                    <span>{money(tx.price)}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="caption">
                No transactions yet. A seller starts a transaction after
                agreeing with a buyer externally.
              </p>
            )}
          </section>
        )}
        <section>
          <h2>Reviews</h2>
          {profile.reviews.length ? (
            profile.reviews.map((review) => (
              <article className="review" key={review.id}>
                <div className="row wrap">
                  <RatingStars rating={{ average: review.rating, count: 1 }} />
                  <span className="caption">As {review.role}</span>
                </div>
                <p>{review.body || "No written review."}</p>
                <p className="caption">
                  <Link href={`/profile/${review.author.id}`}>
                    @{review.author.username}
                  </Link>{" "}
                  ·{" "}
                  <Link href={`/listings/${review.listing_id}`}>
                    View completed item
                  </Link>
                </p>
              </article>
            ))
          ) : (
            <p className="caption">
              No reviews yet. Reviews unlock after both participants confirm an
              exchange.
            </p>
          )}
        </section>
      </div>
      <aside className="side-column stack">
        <section className="stack small-gap">
          <h2>Transaction history</h2>
          <p>{profile.completed_sold} completed items sold</p>
          <p>{profile.completed_bought} completed items bought</p>
          <p className="caption">
            Counted only after both participants confirm completion.
          </p>
        </section>
        <section className="stack small-gap">
          <h2>Seller rating</h2>
          <RatingStars rating={profile.ratings.seller} />
          <h2>Buyer rating</h2>
          <RatingStars rating={profile.ratings.buyer} />
        </section>
        {own && (
          <section className="stack">
            <h2>Edit Profile</h2>
            <form
              className="stack"
              onSubmit={(event) => {
                event.preventDefault();
                const values = Object.fromEntries(
                  new FormData(event.currentTarget),
                );
                void action.run(async () => {
                  await send("/profile/me", values, "PUT");
                  await session.refresh();
                  result.reload();
                  setSaved(true);
                });
              }}
            >
              <Field label="Display name">
                <input
                  name="display_name"
                  defaultValue={profile.display_name}
                  required
                  maxLength={80}
                />
              </Field>
              <Field label="Contact method">
                <input
                  name="contact_method"
                  defaultValue={profile.contact_method}
                  required
                  maxLength={40}
                  placeholder="Phone, Instagram, or another method"
                />
              </Field>
              <Field label="Contact value">
                <input
                  name="contact_value"
                  defaultValue={profile.contact_value}
                  required
                  maxLength={254}
                />
              </Field>
              <p className="caption">
                Shared with transaction participants, and with auction sellers
                after bidding closes. Your login email is private unless you
                enter it here.
              </p>
              <button className="primary" disabled={action.busy}>
                Save Profile
              </button>
              {saved && <p role="status">Profile saved.</p>}
            </form>
            <button
              disabled={action.busy}
              onClick={() =>
                action.run(async () => {
                  await send("/auth/logout");
                  await session.refresh();
                  router.push("/login");
                })
              }
            >
              Log out
            </button>
          </section>
        )}
        <ErrorText>{action.error || result.error}</ErrorText>
      </aside>
    </div>
  );
}
