"use client";
import { useEffect, useState } from "react";
import { api, useAction } from "@/lib/api";
import type { Photo } from "@/lib/types";
import { ErrorText } from "./ui";

export function PhotoPicker({
  photos,
  onChange,
  avatar = false,
  onBusy,
}: {
  photos: Pick<Photo, "id" | "thumbnail_url">[];
  onChange: (photos: Pick<Photo, "id" | "thumbnail_url">[]) => void;
  avatar?: boolean;
  onBusy: (busy: boolean) => void;
}) {
  const action = useAction();
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  return (
    <div className="stack small-gap">
      <label className="field">
        <span>
          {avatar ? "Upload or change avatar" : "Upload reference picture"}
        </span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={action.busy || (!avatar && photos.length >= 8)}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            setPreview(URL.createObjectURL(file));
            event.target.value = "";
            onBusy(true);
            void action
              .run(async () => {
                const body = new FormData();
                body.append("file", file);
                const uploaded = await api<Photo>("/images", {
                  method: "POST",
                  body,
                });
                onChange(avatar ? [uploaded] : [...photos, uploaded]);
                setPreview(null);
              })
              .finally(() => onBusy(false));
          }}
        />
      </label>
      <p className="caption">
        {avatar
          ? "This photo is public. Don't upload anything private."
          : "Up to eight public reference pictures."}{" "}
        JPEG, PNG or WebP, up to 8 MB each.
      </p>
      {preview && (
        <figure className="upload-preview">
          <img src={preview} alt="Selected file preview" />
          <figcaption className="caption">
            {action.busy
              ? "Uploading…"
              : "Local preview; upload was not saved."}
          </figcaption>
        </figure>
      )}
      <div className="photo-editor">
        {photos.map((photo) => (
          <figure key={photo.id}>
            <img
              src={photo.thumbnail_url}
              alt={avatar ? "Profile photo" : "Wanted item reference"}
            />
            <button
              type="button"
              disabled={action.busy}
              onClick={() =>
                onChange(photos.filter((item) => item.id !== photo.id))
              }
            >
              Remove {avatar ? "avatar" : "picture"}
            </button>
          </figure>
        ))}
      </div>
      <ErrorText>{action.error}</ErrorText>
    </div>
  );
}
