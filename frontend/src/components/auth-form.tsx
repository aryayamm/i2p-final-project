"use client";
import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { send, useAction, useResource } from "@/lib/api";
import type { Config } from "@/lib/types";
import { ErrorText, FieldErrors, Field } from "./ui";
import { useSession } from "./shell";
type Mode = "login" | "register" | "verify-email" | "reset-password";
type Result = { message: string; dev_link?: string | null };

function Form({ mode }: { mode: Mode }) {
  const params = useSearchParams();
  const token = params.get("token");
  const router = useRouter();
  const session = useSession();
  const action = useAction();
  const config = useResource<Config>("/config");
  const [result, setResult] = useState<Result | null>(null);
  const started = useRef(false);
  useEffect(() => {
    if (mode === "verify-email" && token && !started.current) {
      started.current = true;
      void action.run(async () => {
        setResult(await send<Result>("/auth/verify", { token }));
        await session.refresh();
      });
    }
  }, [mode, token]); // A single-use verification token must not be submitted twice on rerender.
  const title = {
    login: "Log in",
    register: "Register",
    "verify-email": "Email verification",
    "reset-password": "Password recovery",
  }[mode];
  async function submit(form: HTMLFormElement) {
    const values = Object.fromEntries(new FormData(form));
    await action.run(async () => {
      if (mode === "login") {
        await send("/auth/login", values);
        await session.refresh();
        const next = params.get("next");
        router.push(next === "/sell" || next === "/forum/new" || (next && /^\/listings\/[a-zA-Z0-9-]+$/.test(next)) ? next : "/marketplace");
      } else {
        const path =
          mode === "register"
            ? "/auth/register"
            : mode === "verify-email"
              ? "/auth/resend"
              : token
                ? "/auth/reset"
                : "/auth/reset-request";
        setResult(
          await send<Result>(
            path,
            mode === "reset-password" && token ? { ...values, token } : values,
          ),
        );
      }
    });
  }
  return (
    <FieldErrors.Provider value={action.fields}>
    <div className="auth-page stack">
      <h1>{title}</h1>
      {mode === "register" && (
        <p className="caption">
          Use an email from{" "}
          {config.data?.domains.join(", ") ||
            "a configured NTHU or NYCU domain"}
          . Verification proves mailbox access, not enrollment or one account
          per person.
        </p>
      )}
      {mode === "verify-email" && (
        <p>Use your email link to verify, or request a new link below.</p>
      )}
      {result && (
        <div className="stack small-gap" role="status">
          <p>{result.message}</p>
          {config.data?.dev_mode && result.dev_link && (
            <div className="estimate">
              <p>Demo mode: this link stands in for an email and does not prove mailbox ownership.</p>
              <Link href={result.dev_link}>
                Open development{" "}
                {mode === "reset-password" ? "password-reset" : "verification"}{" "}
                link
              </Link>
            </div>
          )}
        </div>
      )}
      <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          void submit(event.currentTarget);
        }}
      >
        {!(mode === "reset-password" && token) && (
          <Field label="University email">
            <input
              type="email"
              name="email"
              autoComplete="email"
              required
              defaultValue={mode === "verify-email" ? session.user?.email : ""}
            />
          </Field>
        )}
        {mode === "register" && (
          <>
            <Field label="Public username">
              <input
                name="username"
                required
                minLength={3}
                maxLength={30}
                pattern="[a-z0-9_]+"
                autoComplete="username"
              />
              <span className="caption">
                3–30 lowercase letters, numbers, or underscores. Sellers see
                this public username on your purchase requests.
              </span>
            </Field>
            <Field label="Display name">
              <input
                name="display_name"
                required
                maxLength={80}
                autoComplete="name"
              />
            </Field>
          </>
        )}
        {(mode === "login" ||
          mode === "register" ||
          (mode === "reset-password" && token)) && (
          <Field
            label={mode === "reset-password" ? "New password" : "Password"}
          >
            <input
              name="password"
              type="password"
              required
              minLength={mode === "login" ? 1 : 10}
              maxLength={128}
              autoComplete={
                mode === "login" ? "current-password" : "new-password"
              }
            />
            {mode !== "login" && (
              <span className="caption">At least 10 characters.</span>
            )}
          </Field>
        )}
        <ErrorText>{action.error}</ErrorText>
        <button className="primary" disabled={action.busy}>
          {action.busy
            ? "Working…"
            : mode === "verify-email"
              ? "Resend verification"
              : mode === "reset-password"
                ? token
                  ? "Set new password"
                  : "Send reset link"
                : title}
        </button>
      </form>
      <div className="auth-links">
        {mode !== "login" && <Link href="/login">Log in</Link>}
        {mode === "login" && (
          <>
            <Link href="/register">Register</Link>
            <Link href="/reset-password">Password recovery</Link>
            <Link href="/verify-email">Resend verification</Link>
          </>
        )}
        {mode === "reset-password" && token && (
          <Link href="/reset-password">Request a new reset link</Link>
        )}
      </div>
    </div></FieldErrors.Provider>
  );
}
export function AuthForm({ mode }: { mode: Mode }) {
  return (
    <Suspense fallback={<p className="loading" role="status">Loading form…</p>}>
      <Form mode={mode} />
    </Suspense>
  );
}
