"use client";
import { useCallback, useEffect, useState } from "react";

export class ApiError extends Error {
  constructor(message: string, public fields: Record<string, string> = {}, public requiresProfileContact = false, public status?: number) { super(message); }
}
export async function api<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      ...options,
      credentials: "same-origin",
      cache: "no-store",
      headers:
        options.body instanceof FormData
          ? options.headers
          : { "Content-Type": "application/json", ...options.headers },
    });
  } catch {
    throw new Error(
      "The API could not be reached. Check that the backend is running and try again.",
    );
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = data?.detail;
    const fields: Record<string, string> = {};
    if (Array.isArray(detail)) {
      for (const item of detail) {
        if (item.loc?.[1]) fields[String(item.loc[1])] = item.msg;
      }
    }
    throw new ApiError(
      Array.isArray(detail) ? "Check the highlighted fields."
        : typeof detail?.message === "string" ? detail.message
        : typeof detail === "string" ? detail
        : "The API is unavailable. It may be waking from a cold start; try again shortly.", fields, detail?.requires_profile_contact === true, response.status);

  }
  if (options.method && options.method !== "GET") window.dispatchEvent(new Event("agora-actions-changed"));
  return data as T;
}
export function send<T>(path: string, data?: unknown, method = "POST") {
  return api<T>(path, {
    method,
    body: data === undefined ? undefined : JSON.stringify(data),
  });
}
export function useResource<T>(path: string | null) {
  const [result, setResult] = useState<{ path: string; data: T | null; error: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const reload = useCallback(() => setRevision((value) => value + 1), []);
  useEffect(() => {
    let alive = true;
    if (!path) {
      setResult(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    api<T>(path)
      .then((value) => {
        if (alive) {
          setResult({ path, data: value, error: "" });
        }
      })
      .catch((error) => {
        if (alive) setResult((previous) => ({
          path,
          data: previous?.path === path ? previous.data : null,
          error: error.message,
        }));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [path, revision]);
  const current = result?.path === path ? result : null;
  return {
    data: current?.data ?? null,
    error: current?.error ?? "",
    loading: path !== null && (loading || !current),
    reload,
  };
}
export function useAction() {
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function run(action: () => Promise<void>) {
    setError("");
    setFields({});
    setBusy(true);
    try {
      await action();
    } catch (error) {
      if (error instanceof ApiError) setFields(error.fields);
      setError(
        error instanceof Error
          ? error.message
          : "This action failed. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return { error, fields, busy, run, setError };
}
export const money = (value: number) => `NT$${value.toLocaleString("en-US")}`;
export const taipei = (value: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Taipei",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
