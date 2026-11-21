"use client";
import { ProfileContactFields } from "@/components/profile-contact-fields";
import { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Upload } from "lucide-react";
import { api, send, useAction, useResource } from "@/lib/api";
import type { Config, Estimate, Listing, Photo } from "@/lib/types";
import { ErrorText, EstimateView, FieldErrors, Field, Gate } from "@/components/ui";
import { useSession } from "@/components/shell";

function Editor({ listing }: { listing?: Listing }) {
  const { user } = useSession();
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const action = useAction();
  const [actionName, setActionName] = useState("");
  const runAction = (name: string, task: () => Promise<void>) => {
    setActionName(name);
    return action.run(task);
  };
  const ai = useAction();
  const config = useResource<Config>("/config");
  const library = useResource<Photo[]>("/images");
  const [photos, setPhotos] = useState<Photo[]>(listing?.images || []);
  const [estimate, setEstimate] = useState<Estimate | null>(
    listing?.estimate || null,
  );
  const [published, setPublished] = useState(!!listing?.estimate);
  const [showEstimate, setShowEstimate] = useState(!!listing?.estimate);
  const [referencePrice, setReferencePrice] = useState("");
  const [referenceNote, setReferenceNote] = useState("");
  const revision = useRef(0);
  const [kind, setKind] = useState(listing?.kind || "negotiable");
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  if (listing && listing.seller.id !== user?.id)
    return <p className="empty">Only the seller can edit this listing.</p>;
  if (!config.data)
    return (
      <div className="content">
        <ErrorText>{config.error}</ErrorText>
        <p className="loading" role="status">Loading listing form…</p>
      </div>
    );
  const deadline = listing?.ends_at
    ? new Date(new Date(listing.ends_at).getTime() + 8 * 3600000)
        .toISOString()
        .slice(0, 16)
    : "";
  return (
    <FieldErrors.Provider value={action.fields}>
    <div className="form-page stack">
      <header className="stack small-gap">
        <h1>{listing ? "Edit listing" : "Sell item"}</h1>
        <p className="caption">
          Use item details only in the title and description. Contact information
          and pickup notes have separate fields.
        </p>
      </header>
      <ErrorText>{config.error}</ErrorText>
      <form
        ref={form}
        className="editor-panel stack"
        onSubmit={(event) => {
          event.preventDefault();
          const values = Object.fromEntries(new FormData(event.currentTarget));
          void runAction("save", async () => {
            const payload = {
              ...values,
              kind,
              price: Number(values.price),
              minimum_increment:
                kind === "auction" ? Number(values.minimum_increment) : null,
              ends_at:
                kind === "auction"
                  ? new Date(`${values.ends_at}:00+08:00`).toISOString()
                  : null,
              image_ids: photos.map((p) => p.id),
              estimate_id: showEstimate ? estimate?.id : null,
              show_estimate: showEstimate && !!estimate,
            };
            const saved = await send<Listing>(
              listing ? `/listings/${listing.id}` : "/listings",
              payload,
              listing ? "PUT" : "POST",
            );
            router.push(`/listings/${saved.id}`);
          });
        }}
        onChange={(event) => {
          if (
            ["title", "description", "category", "condition"].includes(
              (event.target as unknown as { name: string }).name,
            )
          ) {
            revision.current++;
            setEstimate(null);
            setShowEstimate(false);
          }
        }}
      >
        <Field label="Title">
          <input
            name="title"
            defaultValue={listing?.title}
            required
            minLength={3}
            maxLength={120}
          />
        </Field>
        <Field label="Description">
          <textarea
            name="description"
            defaultValue={listing?.description}
            required
            minLength={10}
            maxLength={5000}
          />
        </Field>
        <div className="form-grid">
          <Field label="Category">
            <select name="category" defaultValue={listing?.category || "Books"}>
              {config.data?.categories.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </Field>
          <Field label="Condition">
            <select
              name="condition"
              defaultValue={listing?.condition || "Good"}
            >
              {config.data?.conditions.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          </Field>
        </div>
        <ProfileContactFields post={listing} />
        <Field label="Pickup note">
          <input
            name="pickup_note"
            required
            maxLength={500}
            defaultValue={listing?.pickup_note}
          />
        </Field>
        <section className="stack">
          <h2>Photos</h2>
          <p className="caption">
            Up to eight JPEG, PNG, or WebP photos, 8 MB each. Photos are resized
            and stored in Cloudinary. A photo is optional for local demos.
          </p>
          <label className="field">
            <span className="inline">
              <Upload size={16} strokeWidth={1.5} />
              Upload photo
            </span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={action.busy || photos.length >= 8}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                setPreview(URL.createObjectURL(file));
                event.target.value = "";
                void runAction("upload", async () => {
                  const body = new FormData();
                  body.append("file", file);
                  const uploaded = await api<Photo>("/images", {
                    method: "POST",
                    body,
                  });
                  setPhotos((old) => [...old, uploaded]);
                  setPreview(null);
                  library.reload();
                });
              }}
            />
          </label>
          <ErrorText>{actionName === "upload" && action.error}</ErrorText>
          {preview && (
            <div className="photo-editor">
              <figure>
                <img src={preview} alt="Selected upload preview" />
                <figcaption className="caption">
                  Local preview; not yet attached.
                </figcaption>
              </figure>
            </div>
          )}
          <div className="photo-editor">
            {photos.map((photo) => (
              <figure key={photo.id}>
                <img src={photo.thumbnail_url} alt="Listing photo" />
                <button
                  type="button"
                  onClick={() =>
                    setPhotos((items) =>
                      items.filter((item) => item.id !== photo.id),
                    )
                  }
                >
                  Remove from listing
                </button>
              </figure>
            ))}
          </div>
          {library.data?.filter(
            (p) => !photos.some((selected) => selected.id === p.id),
          ).length ? (
            <details>
              <summary>Unused uploaded photos</summary>
              <div className="photo-editor">
                {library.data
                  .filter(
                    (p) => !photos.some((selected) => selected.id === p.id),
                  )
                  .map((photo) => (
                    <figure key={photo.id}>
                      <img src={photo.thumbnail_url} alt="Unused photo" />
                      <button
                        type="button"
                        disabled={photos.length >= 8}
                        onClick={() => setPhotos((items) => [...items, photo])}
                      >
                        Attach photo
                      </button>
                      <button
                        type="button"
                        disabled={action.busy}
                        onClick={() =>
                          runAction(`delete-${photo.id}`, async () => {
                            await send(
                              `/images/${photo.id}`,
                              undefined,
                              "DELETE",
                            );
                            library.reload();
                          })
                        }
                      >
                        Delete stored photo
                      </button>
                      <ErrorText>{actionName === `delete-${photo.id}` && action.error}</ErrorText>
                    </figure>
                  ))}
              </div>
            </details>
          ) : null}
          <ErrorText>{library.error}</ErrorText>
        </section>
        <section className="stack">
          <h2>Listing type</h2>
          <Field label="Type">
            <select
              value={kind}
              onChange={(event) =>
                setKind(event.target.value as "negotiable" | "auction")
              }
            >
              <option value="negotiable">Negotiable</option>
              <option value="auction">Auction</option>
            </select>
          </Field>
          <Field
            label={
              kind === "auction" ? "Starting price (NT$)" : "Asking price (NT$)"
            }
          >
            <input
              type="number"
              name="price"
              min="0"
              step="1"
              required
              defaultValue={listing?.price}
            />
          </Field>
          {kind === "auction" && (
            <>
              <Field label="Minimum increment (NT$)">
                <input
                  type="number"
                  name="minimum_increment"
                  min="1"
                  step="1"
                  required
                  defaultValue={listing?.minimum_increment || ""}
                />
              </Field>
              <Field label="Bidding deadline (Asia/Taipei)">
                <input
                  type="datetime-local"
                  name="ends_at"
                  required
                  defaultValue={deadline}
                />
              </Field>
              <p className="caption">
                The seller selects a buyer after bidding closes. Content and
                terms are locked after the first bid.
              </p>
            </>
          )}
        </section>
        <section className="stack">
          <h2>AI price estimate</h2>
          <p className="caption">
            Optional. Gemini receives only the title, description, category, and
            condition, plus your optional reference price and note. Keep personal details out of these fields.
          </p>
          <Field label="Current price of a similar item (optional)">
            <input type="number" min="0" max="100000000" step="1" value={referencePrice}
              onChange={e => { setReferencePrice(e.target.value); revision.current++; setEstimate(null); setShowEstimate(false); }} />
          </Field>
          <Field label="Reference note (optional)">
            <input maxLength={100} placeholder="Ruten, used, same model" value={referenceNote}
              onChange={e => { setReferenceNote(e.target.value); revision.current++; setEstimate(null); setShowEstimate(false); }} />
          </Field>
          <button
            type="button"
            disabled={ai.busy}
            onClick={() =>
              ai.run(async () => {
                const values = Object.fromEntries(new FormData(form.current!));
                const requestedRevision = revision.current;
                const suggestion = await send<Estimate>("/estimates", {
                    title: values.title,
                    description: values.description,
                    category: values.category,
                    condition: values.condition,
                    listing_id: listing?.id,
                    reference_price: referencePrice === "" ? null : Number(referencePrice),
                    reference_note: referenceNote || null,
                  });
                if (requestedRevision === revision.current) {
                  setEstimate(suggestion);
                  setShowEstimate(false);
                }
              })
            }
          >
            {ai.busy ? "Requesting estimate…" : "Suggest a price"}
          </button>
          <ErrorText>{ai.error}</ErrorText>
          {listing && published && <button type="button" disabled={ai.busy} onClick={() => ai.run(async () => {
            await send("/listings/" + listing.id + "/estimate", undefined, "DELETE");
            setPublished(false);
            setEstimate(null);
            setShowEstimate(false);
          })}>Remove published estimate</button>}
          {estimate && <>
            <EstimateView estimate={estimate} seller />
            <label><input type="checkbox" checked={showEstimate} onChange={e => setShowEstimate(e.target.checked)} />
              Show this AI estimate on my listing</label>
          </>}
        </section>
        <ErrorText>{actionName === "save" && action.error}</ErrorText>
        <button className="primary" disabled={action.busy || !config.data}>
          {action.busy
            ? "Saving…"
            : listing
              ? "Save listing"
              : "Post"}
        </button>
      </form>
    </div></FieldErrors.Provider>
  );
}
function Sell() {
  const id = useSearchParams().get("listing");
  const listing = useResource<Listing>(id ? `/listings/${id}` : null);
  if (id && !listing.data)
    return (
      <div className="content">
        <ErrorText>{listing.error}</ErrorText>
        {listing.loading && <p className="loading" role="status">Loading listing…</p>}
      </div>
    );
  return (
    <Gate>
      <Editor key={id || "new"} listing={listing.data || undefined} />
    </Gate>
  );
}
export default function Page() {
  return (
    <Suspense fallback={<p className="loading" role="status">Loading form…</p>}>
      <Sell />
    </Suspense>
  );
}
