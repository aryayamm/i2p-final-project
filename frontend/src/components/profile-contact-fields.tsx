"use client";
import { useId, useState } from "react";
import { useSession } from "./shell";
import { Field } from "./ui";

export function ProfileContactFields({ post }: { post?: { contact_method?: string; contact_value?: string } }) {
  const { user } = useSession();
  const hintId = useId();
  const available = !!(user?.contact_method && user.contact_value);
  const [useProfile, setUseProfile] = useState(available && (!post ||
    (post.contact_method === user?.contact_method && post.contact_value === user?.contact_value)));
  const [method, setMethod] = useState(post?.contact_method ?? user?.contact_method ?? "");
  const [value, setValue] = useState(post?.contact_value ?? user?.contact_value ?? "");
  return (
    <fieldset className="profile-contact" aria-label="Post contact" aria-describedby={useProfile ? hintId : undefined}>
      <label className="profile-contact-toggle">
        <input type="checkbox" checked={useProfile} disabled={!available}
          onChange={event => setUseProfile(event.target.checked)} />
        Use my profile contact
      </label>
      <div className="profile-contact-grid">
        <Field label="Contact method">
          <input required maxLength={40} name="contact_method" readOnly={useProfile}
            value={useProfile ? user?.contact_method : method}
            onChange={event => setMethod(event.target.value)} />
        </Field>
        <Field label="Contact value">
          <input required maxLength={254} name="contact_value" readOnly={useProfile}
            value={useProfile ? user?.contact_value : value}
            onChange={event => setValue(event.target.value)} />
        </Field>
      </div>
      {useProfile && <p id={hintId} className="caption">From your profile</p>}
    </fieldset>
  );
}
