"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Filter } from "lucide-react";
import { useResource } from "@/lib/api";
import type { Config, Listing, PageResult } from "@/lib/types";
import { Field, ErrorText, ListingGrid, Pagination } from "@/components/ui";

function Marketplace() {
  const params = useSearchParams();
  const router = useRouter();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const result = useResource<PageResult<Listing>>(
    `/listings?${params.toString()}`,
  );
  const config = useResource<Config>("/config");
  function change(key: string, value: string) {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== "page") next.delete("page");
    router.push(`/marketplace?${next.toString()}`);
  }
  return (
    <div className="market-layout">
      <div className="content">
        <div className="toolbar">
          <div>
            <h1>Listings</h1>
            <p className="caption">
              NTHU and NYCU · Arrange payment and pickup externally
            </p>
          </div>
          <div className="row">
            <button
              aria-expanded={filtersOpen}
              aria-controls="listing-filters"
              onClick={() => setFiltersOpen(!filtersOpen)}
            >
              <Filter size={16} strokeWidth={1.5} />
              Filters
            </button>
            <select
              aria-label="Sort listings"
              value={params.get("sort") || "newest"}
              onChange={(e) => change("sort", e.target.value)}
            >
              <option value="newest">Newest first</option>
              <option value="price_low">Price: low to high</option>
              <option value="price_high">Price: high to low</option>
              <option value="ending">Ending soonest</option>
            </select>
          </div>
        </div>
      <aside
        id="listing-filters" className="market-filter-panel" hidden={!filtersOpen}
        aria-label="Listing filters"
      >
        <form
          key={params.toString()}
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const next = new URLSearchParams();
            data.forEach((value, key) => {
              if (value) next.set(key, String(value));
            });
            if (params.get("q")) next.set("q", params.get("q")!);
            if (params.get("sort")) next.set("sort", params.get("sort")!);
            router.push(`/marketplace?${next.toString()}`);
            setFiltersOpen(false);
          }}
        >
          {result.data && <p className="caption">{result.data.total} listings found</p>}
          <Field label="Category">
            <select key={config.data ? "ready" : "loading"} name="category" defaultValue={params.get("category") || ""}>
              <option value="">All categories</option>
              {config.data?.categories.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </Field>
          <Field label="Condition">
            <select
              key={config.data ? "ready" : "loading"}
              name="condition"
              defaultValue={params.get("condition") || ""}
            >
              <option value="">All conditions</option>
              {config.data?.conditions.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </Field>
          <Field label="University">
            <select
              name="university"
              defaultValue={params.get("university") || ""}
            >
              <option value="">Both universities</option>
              <option>NTHU</option>
              <option>NYCU</option>
            </select>
          </Field>
          <Field label="Minimum price (NT$)">
            <input
              name="minimum"
              type="number"
              min="0"
              step="1"
              defaultValue={params.get("minimum") || ""}
            />
          </Field>
          <Field label="Maximum price (NT$)">
            <input
              name="maximum"
              type="number"
              min="0"
              step="1"
              defaultValue={params.get("maximum") || ""}
            />
          </Field>
          <p className="caption">
            Auction filters use the highest bid, or the starting price when
            there are no bids.
          </p>
          <button className="primary">Apply filters</button>
          <button
            type="button"
            onClick={() => {
              router.push("/marketplace");
              setFiltersOpen(false);
            }}
          >
            Clear filters
          </button>
        </form>
      </aside>
        <div className="active-filters">
          {(["category", "condition", "university", "minimum", "maximum"] as const).map(key => {
            const value = params.get(key);
            if (!value) return null;
            const label = key === "minimum" ? "Min NT$" : key === "maximum" ? "Max NT$" : "";
            return <button key={key} aria-label={`Remove ${key} filter: ${value}`} onClick={() => change(key, "")}>{label}{value} ×</button>;
          })}
        </div>
        {params.get("q") && (
          <p className="caption">Search: {params.get("q")}</p>
        )}
        <ErrorText>{result.error || config.error}</ErrorText>
        {result.loading ? (
          <div className="listing-grid listing-placeholders" role="status">
            <span className="sr-only">Loading listings…</span>
            {[0, 1, 2].map((slot) => <div key={slot} aria-hidden="true" className="listing-card"><div className="skeleton" /></div>)}
          </div>
        ) : (
          result.data && (
            <>
              <ListingGrid listings={result.data.items} />
              <Pagination
                page={result.data.page}
                total={result.data.total}
                size={result.data.page_size}
                change={(page) => change("page", String(page))}
              />
            </>
          )
        )}
      </div>
    </div>
  );
}
export default function Page() {
  return (
    <Suspense fallback={<p className="loading" role="status">Loading listings…</p>}>
      <Marketplace />
    </Suspense>
  );
}
