"use client";
import Link from "next/link";
import { Suspense, use, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { money, send, useAction, useResource } from "@/lib/api";
import type { Photo, Profile } from "@/lib/types";
import { useSession } from "@/components/shell";
import {
  Avatar,
  ContactCard,
  Identity,
  ErrorText,
  Field,
  FieldErrors,
  ListingGrid,
  RatingStars,
  StatusTag,
  Verification,
} from "@/components/ui";
import { WantedPost } from "@/components/wanted";
import { PhotoPicker } from "@/components/photo-picker";

function EditProfile({
  profile,
  done,
  close,
}: {
  profile: Profile;
  done: () => Promise<void>;
  close: () => void;
}) {
  const action = useAction();
  const [uploading, setUploading] = useState(false);
  const [photos, setPhotos] = useState<Pick<Photo, "id" | "thumbnail_url">[]>(
    profile.avatar_image_id && profile.avatar_thumbnail_url
      ? [
          {
            id: profile.avatar_image_id,
            thumbnail_url: profile.avatar_thumbnail_url,
          },
        ]
      : [],
  );
  return (
    <section className="profile-edit stack" aria-label="Edit profile">
      <FieldErrors.Provider value={action.fields}>
        <div className="toolbar">
          <h2>Edit profile</h2>
          <button onClick={close} disabled={action.busy || uploading}>
            Cancel
          </button>
        </div>
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            const values = Object.fromEntries(
              new FormData(event.currentTarget),
            );
            void action.run(async () => {
              await send(
                "/profile/me",
                { ...values, avatar_image_id: photos[0]?.id || null },
                "PUT",
              );
              await done();
              close();
            });
          }}
        >
          {profile.verified ? (
            <PhotoPicker
              avatar
              photos={photos}
              onChange={setPhotos}
              onBusy={setUploading}
            />
          ) : (
            <p className="caption">
              <Link href="/verify-email">Verify your university email</Link> to
              upload a photo.
            </p>
          )}
          <h3>Public profile</h3>
          <Field label="Display name">
            <input
              name="display_name"
              required
              maxLength={80}
              defaultValue={profile.display_name}
            />
          </Field>
          <Field label="Bio">
            <textarea
              name="bio"
              maxLength={500}
              defaultValue={profile.bio || ""}
            />
            <span className="caption">
              Up to 500 characters. Your bio is public.
            </span>
          </Field>
          <Field label="Campus">
            <input readOnly value={profile.university} />
            <span className="caption">
              Derived from your university email; cannot be edited.
            </span>
          </Field>
          <h3>Contact information</h3>
          <div className="form-grid">
            <Field label="Contact method">
              <input
                id="edit-contact"
                autoFocus={typeof window !== "undefined" && window.location.hash === "#edit-contact"}
                name="contact_method"
                required
                maxLength={40}
                defaultValue={profile.contact_method}
              />
            </Field>
            <Field label="Contact handle / value">
              <input
                name="contact_value"
                required
                maxLength={254}
                defaultValue={profile.contact_value}
              />
            </Field>
          </div>
          <p className="caption">
            Shared with transaction participants and auction sellers after
            bidding closes. Your login email stays private unless you enter it
            here.
          </p>
          <ErrorText>{action.error}</ErrorText>
          <button className="primary" disabled={action.busy || uploading}>
            {action.busy ? "Saving…" : "Save profile"}
          </button>
        </form>
      </FieldErrors.Provider>
    </section>
  );
}

function ProfileContent({ id }: { id: string }) {
  const result = useResource<Profile>(`/profile/${id}`);
  const session = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get("next");
  const [tab, setTab] = useState("Listings");
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    setTab("Listings");
    setEditing(window.location.hash === "#edit-contact");
    setSaved(false);
  }, [id]);
  const profile = result.data;
  if (!profile)
    return (
      <div className="content">
        <ErrorText>{result.error}</ErrorText>
        {result.loading && (
          <p className="loading" role="status">
            Loading profile…
          </p>
        )}
      </div>
    );
  const own = session.user?.id === id;
  const tabs = own
    ? ["Listings", "Wanted", "Transactions", "Reviews"]
    : ["Listings", "Wanted", "Reviews"];
  return (
    <div className="profile-page profile-v21 stack">
      <header className="profile-header">
        <Avatar person={profile} large />
        <div className="stack small-gap">
          <h1>{profile.display_name}</h1>
          <p>
            @{profile.username} ·{" "}
            <span className="caption">
              {profile.university}
              {profile.seed_data ? " · Seed data" : ""}
            </span>
          </p>
          <Verification verified={profile.verified} />
          {profile.bio && <p className="description">{profile.bio}</p>}
        </div>
        {own && (
          <button
            className="edit-profile-button"
            onClick={() => setEditing(!editing)}
            aria-expanded={editing}
          >
            Edit profile
          </button>
        )}
      </header>
      <div className="profile-reputation" aria-label="Trading reputation">
        <div><span className="caption">As a seller</span><RatingStars rating={profile.ratings.seller} /></div>
        <div><span className="caption">As a buyer</span><RatingStars rating={profile.ratings.buyer} /></div>
        <div><strong>{profile.completed_sold}</strong><span className="caption">Items sold</span></div>
        <div><strong>{profile.completed_bought}</strong><span className="caption">Items bought</span></div>
      </div>
      <p className="caption">Trade counts include exchanges confirmed by both people.</p>
      {profile.contact_method !== undefined && profile.contact_value !== undefined && (
        <details className="profile-contact-summary">
          <summary>{own ? "Your contact details" : "Contact details"}</summary>
          <ContactCard contact={{ method: profile.contact_method, value: profile.contact_value }} />
        </details>
      )}
      {saved && (
        <p className="success" role="status">
          Profile saved.
        </p>
      )}
      {own && editing && (
        <EditProfile
          profile={profile}
          close={() => setEditing(false)}
          done={async () => {
            await session.refresh();
            result.reload();
            setSaved(true);
            if (next && next.startsWith("/") && !next.startsWith("//")) {
              router.push(next);
            }
          }}
        />
      )}
      <div
        className="profile-tabs"
        role="tablist"
        aria-label="Profile sections"
      >
        {tabs.map((name, index) => (
          <button
            key={name}
            role="tab"
            id={`tab-${name}`}
            aria-selected={tab === name}
            aria-controls={`panel-${name}`}
            tabIndex={tab === name ? 0 : -1}
            onClick={() => setTab(name)}
            onKeyDown={(event) => {
              const next =
                event.key === "ArrowRight"
                  ? (index + 1) % tabs.length
                  : event.key === "ArrowLeft"
                    ? (index + tabs.length - 1) % tabs.length
                    : event.key === "Home"
                      ? 0
                      : event.key === "End"
                        ? tabs.length - 1
                        : -1;
              if (next >= 0) {
                event.preventDefault();
                setTab(tabs[next]);
                document.getElementById(`tab-${tabs[next]}`)?.focus();
              }
            }}
          >
            {name === "Transactions" ? <>
              <span className="transactions-label">Transactions</span>
              <span className="deals-label">Deals</span>
            </> : name}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`panel-${tab}`}
        aria-labelledby={`tab-${tab}`}
        tabIndex={0}
      >
        {tab === "Listings" && (
          <section>
            <div className="profile-listings-heading">
              <h2>{own ? "My listings" : "Active listings"}</h2>
              {own && <Link className="button primary phone-sell" href="/sell">+ Sell item</Link>}
            </div>
            {own || profile.listings.length ? <ListingGrid listings={profile.listings} hideSeller showSell={own} /> :
              <p className="empty">This student has no active listings. <Link href="/marketplace">Browse the marketplace</Link>.</p>}
            {own && (
              <p className="caption mt-4">
                {profile.listings.length
                  ? "Open a listing to edit, close, delete, or select a buyer. Historical listings are preserved."
                  : "You have no active listings."}
              </p>
            )}
          </section>
        )}
        {tab === "Wanted" && (
          <section>
            <h2>{own ? "My wanted posts" : "Open wanted posts"}</h2>
            {profile.wanted_posts.length ? (
              profile.wanted_posts.map((post) => (
                <WantedPost key={post.id} post={post} reload={result.reload} />
              ))
            ) : (
              <p className="empty">
                {own ? <>No wanted posts yet. <Link href="/forum/new">Post a wanted item</Link>.</> :
                  <>This student has no open requests. <Link href="/forum">Browse the Buyer forum</Link>.</>}
              </p>
            )}
          </section>
        )}
        {tab === "Transactions" && own && (
          <section>
            <h2>My transactions</h2>
            {profile.transactions.length ? (
              <div className="stack">
                {profile.transactions.map((tx) => (
                  <article
                    className="transaction-row stack small-gap"
                    key={tx.id}
                  >
                    <div className="row wrap">
                      <Link href={`/transactions/${tx.id}`}>{tx.title}</Link>
                      <StatusTag status={tx.status} />
                      <span>{money(tx.price)}</span>
                    </div>
                    <Identity person={tx.other_party} />
                  </article>
                ))}
              </div>
            ) : (
              <p className="empty">
                No transactions yet. <Link href="/marketplace">Find an item</Link> and
                arrange details with the seller externally.
              </p>
            )}
          </section>
        )}
        {tab === "Reviews" && (
          <section>
            <h2>Reviews</h2>
            {profile.reviews.length ? (
              profile.reviews.map((review) => (
                <article className="review" key={review.id}>
                  <Identity person={review.author} />
                  <div className="row wrap">
                    <RatingStars
                      rating={{ average: review.rating, count: 1 }}
                    />
                    <span className="caption">As {review.role}</span>
                  </div>
                  <p>{review.body || "No written review."}</p>
                  <Link href={`/listings/${review.listing_id}`}>
                    View completed item
                  </Link>
                </article>
              ))
            ) : (
              <p className="empty">
                No reviews yet. Reviews unlock after both participants confirm
                an exchange.
              </p>
            )}
          </section>
        )}
      </div>
      <ErrorText>{result.error}</ErrorText>
    </div>
  );
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <Suspense
      fallback={
        <div className="content">
          <p className="loading" role="status">
            Loading profile…
          </p>
        </div>
      }
    >
      <ProfileContent id={id} />
    </Suspense>
  );
}
