"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight, Backpack, Bike, BookOpen, Boxes, CookingPot, Footprints, Gamepad2,
  Guitar, House, Lamp, Laptop, Package, Pencil, Shirt, Sofa, Sparkles, Trophy,
  type LucideIcon,
} from "lucide-react";
import { useResource, money } from "@/lib/api";
import type { Config, Listing, PageResult, Wanted } from "@/lib/types";
import { ListingCard } from "./ui";
import { SellLink } from "./sell-link";
import { useSession } from "./shell";

const categoryIcons: Record<string, LucideIcon> = {
  Books: BookOpen, Electronics: Laptop, Furniture: Sofa, Clothing: Shirt, Sports: Trophy,
  Appliances: Lamp, "Kitchen & Dining": CookingPot, "Home & Dorm": House,
  "Bags & Accessories": Backpack, Shoes: Footprints, "Bikes & Scooters": Bike,
  "Stationery & Supplies": Pencil, "Musical Instruments": Guitar, "Games & Hobbies": Gamepad2,
  "Beauty & Personal Care": Sparkles, Other: Boxes,
};

function FeedState({ label, loading, error, reload }: {
  label: string; loading: boolean; error: string; reload: () => void;
}) {
  if (loading) return (
    <div className="landing-skeletons" role="status">
      <span className="sr-only">Loading {label}…</span>
      <span className="skeleton" aria-hidden="true" /><span className="skeleton" aria-hidden="true" /><span className="skeleton" aria-hidden="true" />
    </div>
  );
  return <div className="landing-empty"><p role="alert">{error}</p><button onClick={reload}>Retry loading {label}</button></div>;
}

export function CategoryTiles() {
  const [expanded, setExpanded] = useState(false);
  const config = useResource<Config>("/config");
  return (
    <section className="landing-section">
      <div className="landing-section-head">
        <h2>Browse by category</h2>
        {(config.data?.categories.length ?? 0) > 4 && <button aria-controls="category-links" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? "Show fewer" : "Show all categories"}
        </button>}
      </div>
      {config.loading || config.error ? <FeedState label="categories" {...config} /> :
        config.data?.categories.length ? (
          <div id="category-links" className="category-tiles">
            {config.data.categories.slice(0, expanded ? undefined : 4).map((category) => {
              const Icon = categoryIcons[category] ?? Package;
              return <Link key={category} href={{ pathname: "/marketplace", query: { category } }}>
                <Icon size={20} aria-hidden="true" /><span>{category}</span>
              </Link>;
            })}
          </div>
        ) : <p className="empty">Categories haven’t been added yet. <Link href="/marketplace">Browse all listings</Link></p>}
    </section>
  );
}

export function FreshListings() {
  const listings = useResource<PageResult<Listing>>("/listings?sort=newest&page_size=3");
  return (
    <section className="landing-section">
      <div className="landing-section-head">
        <h2>Fresh listings</h2>
        <Link href="/marketplace">All listings <ArrowRight size={16} aria-hidden="true" /></Link>
      </div>
      {listings.loading || listings.error ? <FeedState label="listings" {...listings} /> :
        listings.data?.items.length ? (
          <div className="landing-strip">
            {listings.data.items.map((listing) => <ListingCard key={listing.id} listing={listing} hideSeller />)}
          </div>
        ) : <div className="landing-empty"><p>No listings yet. Give something you’ve finished using a new home.</p>
          <SellLink className="button secondary">Post the first one</SellLink></div>}
    </section>
  );
}

export function WantedStrip() {
  const wanted = useResource<PageResult<Wanted>>("/forum?page=1");
  const { user, loading } = useSession();
  return (
    <section className="landing-section">
      <div className="landing-section-head">
        <h2>Wanted by students</h2>
        <Link href="/forum">Buyer forum <ArrowRight size={16} aria-hidden="true" /></Link>
      </div>
      {wanted.loading || wanted.error ? <FeedState label="wanted posts" {...wanted} /> :
        wanted.data?.items.length ? (
          <div className="landing-strip">
            {wanted.data.items.slice(0, 3).map((post) => (
              <Link key={post.id} href={{ pathname: "/forum", query: { view: post.id } }} className="wanted-preview">
                <span className="caption">{post.category} · {post.owner.university}</span>
                <h3>{post.title}</h3>
                <span>{post.budget === null ? "Budget open" : `Budget: ${money(post.budget)}`}</span>
                {post.seed_data && <small>Seed data</small>}
                <ArrowRight size={18} aria-hidden="true" />
              </Link>
            ))}
          </div>
        ) : <div className="landing-empty"><p>No open requests yet. Tell other students what you’re looking for.</p>
          <Link className="button secondary" href={loading || user?.verified ? "/forum/new" : user ? "/verify-email" : "/login?next=/forum/new"}>Post the first one</Link></div>}
    </section>
  );
}
