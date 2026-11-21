"use client";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useSession } from "./shell";

export function SellLink({ plus = false, current = false }: { plus?: boolean; current?: boolean }) {
  const { user, loading } = useSession();
  return <Link className="button primary sell-button" href={user || loading ? "/sell" : "/login?next=/sell"}
    aria-current={current ? "page" : undefined}>{plus ? "+ " : <Plus size={16} aria-hidden="true" />}Sell item</Link>;
}
