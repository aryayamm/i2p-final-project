"use client";
import { Suspense, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Filter } from "lucide-react";
import { useResource } from "@/lib/api";
import type { Config, Listing, PageResult } from "@/lib/types";
import { Field, ErrorText, ListingGrid, Pagination } from "@/components/ui";

function Marketplace() {
  const params = useSearchParams();
  const router = useRouter();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [allCategories, setAllCategories] = useState(false);
  const [priceError, setPriceError] = useState("");
  const priceForm = useRef<HTMLFormElement>(null);
  const result = useResource<PageResult<Listing>>(
    `/listings?${params.toString()}`,
  );
  const config = useResource<Config>("/config");
  function change(key: string, value: string) {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== "page") next.delete("page");
    router.push(`/marketplace?${next.toString()}`, { scroll: false });
  }
  function clearFilters() {
    priceForm.current?.reset();
    const next = new URLSearchParams(params.toString());
    ["category", "condition", "university", "minimum", "maximum", "page"].forEach(key => next.delete(key));
    setPriceError("");
    router.push(`/marketplace?${next.toString()}`, { scroll: false });
  }
  function choices(name: string, values: string[], allLabel: string) {
    return <div className="filter-options" role="radiogroup" aria-label={name}>
      {["", ...values].map(value => <label className="filter-choice" key={value}>
        <input type="radio" name={name} value={value} checked={(params.get(name) || "") === value} onChange={() => change(name, value)} />
        <span>{value || allLabel}</span>
      </label>)}
    </div>;
  }
  const categories = config.data?.categories || [];
  const visibleCategories = allCategories ? categories : categories.filter((value, index) => index < 6 || value === params.get("category"));
  return (
    <div className="market-layout">
      <div className="market-heading">
        <h1>Listings</h1>
        <p className="caption">NTHU and NYCU · Arrange payment and pickup externally</p>
      </div>
      <button className="mobile-filter-toggle" aria-expanded={filtersOpen} aria-controls="listing-filters" onClick={() => setFiltersOpen(!filtersOpen)}>
        <Filter size={16} /> {filtersOpen ? "Hide filters" : "Filters"}
      </button>
      <aside id="listing-filters" className={`market-filter-panel${filtersOpen ? " is-open" : ""}`} aria-label="Listing filters">
        <div className="filter-heading"><h2><Filter size={18} /> Filters</h2>
          <button type="button" className="text-button" onClick={clearFilters}>Clear all</button>
        </div>
        <details open className="filter-section">
          <summary>Category</summary>
          {config.loading && <p className="caption">Loading categories…</p>}
          {choices("category", visibleCategories, "All categories")}
          {categories.length > 6 && <button type="button" className="text-button filter-more" aria-expanded={allCategories} onClick={() => setAllCategories(!allCategories)}>
            {allCategories ? "Show fewer" : `Show all ${categories.length} categories`}
          </button>}
        </details>
        <details open className="filter-section"><summary>University</summary>
          {choices("university", ["NTHU", "NYCU"], "Both universities")}
        </details>
        <details open className="filter-section"><summary>Condition</summary>
          {choices("condition", config.data?.conditions || [], "All conditions")}
        </details>
        <details open className="filter-section"><summary>Price</summary>
          <form ref={priceForm} key={`${params.get("minimum")}-${params.get("maximum")}`} onSubmit={event => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const minimum = String(data.get("minimum") || "");
            const maximum = String(data.get("maximum") || "");
            if (minimum && maximum && Number(minimum) > Number(maximum)) {
              setPriceError("Minimum price must be less than or equal to maximum price.");
              return;
            }
            setPriceError("");
            const next = new URLSearchParams(params.toString());
            for (const [key, value] of [["minimum", minimum], ["maximum", maximum]]) {
              if (value) next.set(key, value); else next.delete(key);
            }
            next.delete("page");
            router.push(`/marketplace?${next.toString()}`, { scroll: false });
          }}>
            <Field label="Minimum price (NT$)"><input name="minimum" type="number" min="0" step="1" placeholder="No minimum" defaultValue={params.get("minimum") || ""} onChange={() => setPriceError("")} /></Field>
            <Field label="Maximum price (NT$)"><input name="maximum" type="number" min="0" step="1" placeholder="No maximum" defaultValue={params.get("maximum") || ""} onChange={() => setPriceError("")} /></Field>
            <ErrorText>{priceError}</ErrorText>
            <button className="primary">Apply price</button>
            <p className="caption">For auctions, uses the highest bid or starting price.</p>
          </form>
        </details>
        <button className="primary mobile-filter-toggle" onClick={() => setFiltersOpen(false)}>Show results</button>
      </aside>
      <div className="content">
        <div className="toolbar">
          <p className="caption" role="status">{result.loading ? "Loading listings…" : `${result.data?.total ?? 0} listings found`}</p>
          <select aria-label="Sort listings" value={params.get("sort") || "newest"} onChange={e => change("sort", e.target.value)}>
            <option value="newest">Newest first</option>
            <option value="price_low">Price: low to high</option>
            <option value="price_high">Price: high to low</option>
            <option value="ending">Ending soonest</option>
          </select>
        </div>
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
