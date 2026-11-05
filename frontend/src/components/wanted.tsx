"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { money, send, useAction, useResource } from "@/lib/api";
import type { Config, Wanted } from "@/lib/types";
import { useSession } from "./shell";
import { ContactButton, ErrorText, Field, StatusTag } from "./ui";

export function WantedEditor({
  post,
  done,
  close,
}: {
  post?: Wanted;
  done: () => void;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const config = useResource<Config>("/config");
  const action = useAction();
  const { user } = useSession();
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog ref={dialog} className="dialog" onCancel={close}>
      <div className="toolbar">
        <h2>{post ? "Edit wanted post" : "Post wanted item"}</h2>
        <button onClick={close}>Close</button>
      </div>
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          const values = Object.fromEntries(new FormData(event.currentTarget));
          void action.run(async () => {
            await send(
              post ? `/forum/${post.id}` : "/forum",
              {
                ...values,
                budget: values.budget === "" ? null : Number(values.budget),
              },
              post ? "PUT" : "POST",
            );
            done();
            close();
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
        <Field label="Contact method">
          <input
            name="contact_method"
            required
            maxLength={40}
            defaultValue={post?.contact_method || user?.contact_method}
          />
        </Field>
        <Field label="Contact value">
          <input
            name="contact_value"
            required
            maxLength={254}
            defaultValue={post?.contact_value || user?.contact_value}
          />
        </Field>
        <Field label="Status">
          <select name="status" defaultValue={post?.status || "open"}>
            <option value="open">Open</option>
            <option value="closed">Closed</option>
          </select>
        </Field>
        <ErrorText>{action.error || config.error}</ErrorText>
        <button className="primary" disabled={action.busy || !config.data}>
          {post ? "Save wanted post" : "Post wanted item"}
        </button>
      </form>
    </dialog>
  );
}
export function WantedPost({
  post,
  reload,
}: {
  post: Wanted;
  reload?: () => void;
}) {
  const { user } = useSession();
  const [edit, setEdit] = useState(false);
  return (
    <article className="wanted-post">
      <div className="row wrap">
        <StatusTag status={post.status} />
        <span className="caption">
          {post.category} · {post.owner.university}
          {post.seed_data ? " · Seed data" : ""}
        </span>
      </div>
      <h2>{post.title}</h2>
      <p>
        {post.budget !== null
          ? `Budget: ${money(post.budget)}`
          : "No budget specified"}
      </p>
      <Link href={`/profile/${post.owner.id}`}>
        {post.owner.display_name} · @{post.owner.username}
      </Link>
      <details>
        <summary>View post details</summary>
        <div className="stack">
          <p className="description">{post.description}</p>
          <ContactButton endpoint={`/forum/${post.id}/contact`} />
        </div>
      </details>
      {user?.id === post.owner.id && (
        <button onClick={() => setEdit(true)}>Edit wanted post</button>
      )}
      {edit && (
        <WantedEditor
          post={post}
          close={() => setEdit(false)}
          done={() => reload?.()}
        />
      )}
    </article>
  );
}
