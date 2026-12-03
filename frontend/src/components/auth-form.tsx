"use client";
import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Eye, EyeOff } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { send, useAction, useResource } from "@/lib/api";
import type { Config } from "@/lib/types";
import { ErrorText, FieldErrors, Field } from "./ui";
import { useSession } from "./shell";
import { Modal } from "./modal";
type Mode = "login" | "register" | "verify-email" | "reset-password";
type Result = { message: string; dev_link?: string | null };
const loginEmailKey = "agora-registration-email";
type Registration =
  | { status: "verified" }
  | { status: "email"; email: string }
  | { status: "manual"; link: string };

function Form({ mode }: { mode: Mode }) {
  const params = useSearchParams();
  const token = params.get("token");
  const router = useRouter();
  const session = useSession();
  const action = useAction();
  const config = useResource<Config>("/config");
  const [result, setResult] = useState<Result | null>(null);
  const registering = useRef(false);
  const emailInput = useRef<HTMLInputElement>(null);
  const loginLink = useRef<HTMLAnchorElement>(null);
  const [registration, setRegistration] = useState<Registration | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  useEffect(() => {
    if ((mode !== "login" && (mode !== "verify-email" || token)) || !emailInput.current) return;
    try {
      const email = sessionStorage.getItem(loginEmailKey);
      if (email && !emailInput.current.value) emailInput.current.value = email;
      if (mode === "login") sessionStorage.removeItem(loginEmailKey);
    } catch { /* Login also works when browser storage is unavailable. */ }
  }, [mode, token]);
  useEffect(() => {
    if (registration?.status === "verified" && !dialogOpen) loginLink.current?.focus();
  }, [registration, dialogOpen]);
  if (mode === "verify-email" && token) {
    return <div className="auth-page stack">
      <h1>{result ? "Email verified" : "Verify your email"}</h1>
      {result ? <p role="status">{result.message}</p> : <>
        <p>Confirm your university email to finish verification.</p>
        <button className="primary" disabled={action.busy} onClick={() => void action.run(async () => {
          setResult(await send<Result>("/auth/verify", { token }));
          await session.refresh();
        })}>{action.busy ? "Verifying…" : "Verify my email"}</button>
        <ErrorText>{action.error}</ErrorText>
        {action.error && <Link href="/verify-email">Request a new link</Link>}
      </>}
      <Link href="/login">Log in</Link>
    </div>;
  }
  const title = {
    login: "Log in",
    register: "Create account",
    "verify-email": "Email verification",
    "reset-password": "Password recovery",
  }[mode];
  async function submit(form: HTMLFormElement) {
    const values = Object.fromEntries(new FormData(form));
    if (mode === "register") {
      if (registering.current || registration) return;
      registering.current = true;
      try {
        await action.run(async () => {
          const response = await send<Result>("/auth/register", values);
          const email = String(values.email).trim();
          try {
            sessionStorage.setItem(loginEmailKey, email);
          } catch { /* Email prefill is optional. */ }
          if (!response.dev_link || config.data?.dev_mode === false) {
            setRegistration({ status: "email", email });
            return;
          }
          try {
            const verificationToken = new URL(response.dev_link, window.location.origin).searchParams.get("token");
            if (!verificationToken) throw new Error("Missing verification token");
            await send("/auth/verify", { token: verificationToken });
            setRegistration({ status: "verified" });
            setDialogOpen(true);
          } catch {
            setRegistration({ status: "manual", link: response.dev_link });
          }
        });
      } finally {
        registering.current = false;
      }
      return;
    }
    await action.run(async () => {
      if (mode === "login") {
        await send("/auth/login", values);
        await session.refresh();
        const next = params.get("next");
        router.push(next === "/admin" || next === "/sell" || next === "/forum/new" || (next && /^\/(?:messages|forum|marketplace|profile\/[a-zA-Z0-9-]+|listings\/[a-zA-Z0-9-]+)(?:\?[^#\\]*)?(?:#[^\\]*)?$/.test(next)) ? next : "/marketplace");
      } else {
        const path =
          mode === "verify-email"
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
  if (registration) {
    const verified = registration.status === "verified";
    return <div className="auth-page stack">
      <h1>{verified ? "Account verified" : registration.status === "manual" ? "Verify your account" : "Check your email"}</h1>
      {registration.status === "email" && <p className="description" role="status">
        We sent a verification link to {registration.email}. Open it, then log in.
      </p>}
      {registration.status === "manual" && <div className="estimate stack">
        <ErrorText>Automatic verification failed. Open the verification link below or request a new one.</ErrorText>
        <p>Demo mode: this link stands in for an email and does not prove mailbox ownership.</p>
        <Link href={registration.link}>Open development verification link</Link>
      </div>}
      {verified && <p>Your account is ready. Log in to continue.</p>}
      <Link ref={loginLink} className="button primary" href="/login">Go to login</Link>
      {!verified && <Link href="/verify-email">Resend verification</Link>}
      {dialogOpen && <Modal aria-labelledby="registration-title" onCancel={() => setDialogOpen(false)}>
        <div className="stack">
          <h2 id="registration-title">Account verified</h2>
          <p>Your account is ready. Log in to continue.</p>
          <Link className="button primary" href="/login">Go to login</Link>
          <small className="caption">Demo mode: verification was completed automatically and does not prove mailbox ownership.</small>
        </div>
      </Modal>}
    </div>;
  }
  const fieldErrors = { ...action.fields };
  if (mode === "register" && action.error) {
    if (/email/i.test(action.error)) fieldErrors.email ??= action.error;
    if (/username/i.test(action.error)) fieldErrors.username ??= action.error;
  }
  return (
    <FieldErrors.Provider value={fieldErrors}>
    <div className="auth-page stack">
      {mode === "reset-password" && <Link className="recovery-back" href="/login">← Back to login</Link>}
      <h1>{mode === "login" ? "Welcome back" : mode === "register" ? "Create your account" : mode === "reset-password" ? result ? token ? "Password updated" : "Check your email" : token ? "Choose a new password" : "Forgot your password?" : title}</h1>
      {mode === "reset-password" && !result && <p className="caption">{token ? "Use at least 10 characters for your new password." : "Enter your university email and we’ll send a link to reset your password if an account exists."}</p>}
      {mode === "login" && <p className="caption">Log in to your campus marketplace.</p>}
      {mode === "register" && <p className="caption">Use your NTHU or NYCU email.</p>}
      {mode === "verify-email" && (
        <p>Enter the university email you registered with to request a new verification link.</p>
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
      {!(mode === "reset-password" && result) && <form
        className="stack"
        onSubmit={(event) => {
          event.preventDefault();
          void submit(event.currentTarget);
        }}
      >
        {!(mode === "reset-password" && token) && (
          <Field label="University email">
            <input
              ref={emailInput}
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
          <div className="login-password-field">
          <Field
            label={mode === "reset-password" ? "New password" : "Password"}
          >
            <input
              name="password"
              type={showPassword ? "text" : "password"}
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
          {<button className="password-eye" type="button" aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} onClick={() => setShowPassword(!showPassword)}>{showPassword ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}</button>}
          </div>
        )}
        {mode === "login" && <Link className="login-forgot" href="/reset-password">Forgot password?</Link>}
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
      </form>}
      <div className="auth-links">
        {mode === "register" && <span>Already have an account? <Link href="/login">Log in</Link></span>}
        {mode === "verify-email" && <Link href="/login">Log in</Link>}
        {mode === "reset-password" && result && <Link className={token ? "button primary" : undefined} href="/login">Back to login</Link>}
        {mode === "reset-password" && result && !token && <button className="text-button" type="button" onClick={() => { setResult(null); action.setError(""); }}>Try another email</button>}
        {mode === "login" && (
          <>
            <span>New to AgoraP2P? <Link href="/register">Create an account</Link></span>
            <details className="login-help"><summary>Need to verify your email?</summary><p>If you signed up but haven’t verified your email, <Link href="/verify-email">resend the verification link</Link>.</p></details>
          </>
        )}
        {mode === "reset-password" && token && !result && (
          <Link href="/reset-password">Request a new reset link</Link>
        )}
      </div>
    </div></FieldErrors.Provider>
  );
}
export function AuthForm({ mode }: { mode: Mode }) {
  return (
    <Suspense fallback={<p className="loading" role="status">Loading form…</p>}>
      <AuthFormForUrl mode={mode} />
    </Suspense>
  );
}

function AuthFormForUrl({ mode }: { mode: Mode }) {
  const params = useSearchParams();
  return <Form key={mode + ":" + (params.get("token") || "")} mode={mode} />;
}
