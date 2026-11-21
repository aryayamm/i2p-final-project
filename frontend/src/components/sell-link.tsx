"use client";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useSession } from "./shell";

export function SellLink({ current = false, className = "button primary sell-button", children }: {
  current?: boolean;
  className?: string;
  children?: React.ReactNode;
}) {
  const { user, loading } = useSession();
  return <Link className={className} href={user || loading ? "/sell" : "/login?next=/sell"}
    aria-current={current ? "page" : undefined}>{children ?? <><Plus size={16} aria-hidden="true" />Sell item</>}</Link>;
}
