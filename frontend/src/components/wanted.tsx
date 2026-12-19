"use client";
import "./wanted.css";
import { ChatLink } from "./chat";
import { ProfileContactFields } from "@/components/profile-contact-fields";
import { Modal } from "./modal";
import { useState } from "react";
import { money, send, useAction, useResource } from "@/lib/api";
import type { Config, Wanted, Photo } from "@/lib/types";
import { useSession } from "./shell";
import { PhotoPicker } from "./photo-picker";
import {
  Identity,
  ContactDetails,
  ErrorText,
  FieldErrors,
  Field,
  StatusTag,
} from "./ui";

export function WantedEditor({
  post,
  done,
  close,
  inline = false,
}: {
  post?: Wanted;
  done: (post: Wanted) => void;
  inline?: boolean;
  close?: () => void;
}) {
  const [photos, setPhotos] = useState<Pick<Photo, "id" | "thumbnail_url">[]>(
    post?.images || [],
  );
  const [uploading, setUploading] = useState(false);
  const config = useResource<Config>("/config");
  const action = useAction();
  const { user } = useSession();
  const content = (
    <FieldErrors.Provider value={action.fields}>
      {!inline && (
        <div className="toolbar">
          <h2>{post ? "Edit wanted post" : "Post wanted item"}</h2>
          {!inline && <button onClick={close}>Close</button>}
        </div>
      )}
      <form
        className={inline ? "editor-panel stack" : "stack"}
        onSubmit={(event) => {
          event.preventDefault();
          const values = Object.fromEntries(new FormData(event.currentTarget));
          void action.run(async () => {
            const saved = await send<Wanted>(
              post ? `/forum/${post.id}` : "/forum",
              {
                ...values,
                image_ids: photos.map((photo) => photo.id),
                budget: values.budget === "" ? null : Number(values.budget),
              },
              post ? "PUT" : "POST",
            );
            done(saved);
            close?.();
          });
        }}
      >
        <Field label="Item name">
          <input
            name="title"
            minLength={3}
            maxLength={120}
            required
            defaultValue={post?.title}
          />
        </Field>
        <Field label="Description">
          <textarea
            name="description"
            minLength={10}
            maxLength={5000}
            required
            defaultValue={post?.description}
          />
        </Field>
        <Field label="Category">
          <select
            key={config.data ? "loaded" : "loading"}
            name="category"
            defaultValue={post?.category || "Books"}
          >
            {config.data?.categories.map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </Field>
        <Field label="Budget (NT$, optional)">
          <input
            name="budget"
            type="number"
            min="0"
            step="1"
            defaultValue={post?.budget ?? ""}
          />
        </Field>
        <ProfileContactFields post={post} />
        <PhotoPicker
          photos={photos}
          onChange={setPhotos}
          onBusy={setUploading}
        />
        {post && (
          <Field label="Status">
            <select name="status" defaultValue={post?.status || "open"}>
              <option value="open">Open</option>
              <option value="closed">Closed</option>
            </select>
          </Field>
        )}
        <ErrorText>{action.error || config.error}</ErrorText>
        <button
          className="primary"
          disabled={action.busy || uploading || !config.data}
        >
          {action.busy ? "Saving…" : post ? "Save wanted post" : "Post"}
        </button>
      </form>
    </FieldErrors.Provider>
  );
  return inline ? (
    content
  ) : (
    <Modal aria-label="Edit wanted post" onCancel={close}>
      {content}
    </Modal>
  );
}
export function WantedPost({
  post,
  reload,
  expanded = false,
}: {
  post: Wanted;
  reload?: () => void;
  expanded?: boolean;
}) {
  const { user } = useSession();
  const [saved, setSaved] = useState(false);
  const [edit, setEdit] = useState(false);
  return (
    <article className="wanted-post" id={`post-${post.id}`}>
      <div className="row wrap">
        <StatusTag status={post.status} />
        <span className="caption">
          {post.category} · {post.owner.university}
          {post.seed_data ? " · Seed data" : ""}
        </span>
      </div>
      <h2>{post.title}</h2>
      <p className="wanted-budget">
        {post.budget !== null
          ? `Budget: ${money(post.budget)}`
          : "No budget specified"}
      </p>
      <p className="wanted-excerpt">{post.description}</p>
      {post.images.length > 0 && (
        <div className="wanted-images">
          {post.images.map((photo) => (
            <a key={photo.id} href={photo.url} target="_blank" rel="noreferrer">
              <img
                src={photo.thumbnail_url}
                alt={`Reference for ${post.title}`}
                loading="lazy"
              />
            </a>
          ))}
        </div>
      )}
      <details open={expanded || undefined}>
        <summary>View post details</summary>
        <div className="stack">
          <p className="description">{post.description}</p>
          <ContactDetails endpoint={`/forum/${post.id}/contact`} />
        </div>
      </details>
      <div className="wanted-author-row">
        <Identity person={post.owner} />
        {(!user || user.verified) && user?.id !== post.owner.id && post.status === "open" && (
          <ChatLink outlined target={`forum/${post.id}`}>Message author</ChatLink>
        )}
        {user?.id === post.owner.id && (
          <button onClick={() => setEdit(true)}>Edit wanted post</button>
        )}
      </div>
      {saved && (
        <p className="success" role="status">
          Wanted post saved.
        </p>
      )}
      {edit && (
        <WantedEditor
          post={post}
          close={() => setEdit(false)}
          done={() => {
            setSaved(true);
            reload?.();
          }}
        />
      )}
    </article>
  );
}
