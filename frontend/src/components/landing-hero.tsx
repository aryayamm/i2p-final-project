"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api, money } from "@/lib/api";
import type { Listing, PageResult } from "@/lib/types";
import { SellLink } from "./sell-link";
import { CampusIllustration } from "./campus-illustration";
import "./landing-hero.css";

const motion = {
  depths: [0.16, 0.36, 0.64, 1], pointerX: 15, pointerY: 6, scrollDrift: 0.09,
  easeMs: 150, swayPeriod: 6500, sway: 2.5, mobileSway: 7,
  wheelSpeed: 0.012, hoverWheelSpeed: 0.095, scrollRange: 0.7, settlePx: 0.15, parkedAt: 0.98,
  hoverSpinMultiplier: 1.6, wheelRadiusRatio: 62 / 385,
  bobPeriod: 900, bob: 1.4, hop: 9, cardMs: 4500, cardRise: 12, cardRiseMs: 320,
};

const ridges = [
  "M-60 345 65 293 132 315 262 230 329 258 466 177 521 219 667 112 718 157 805 97 857 145 951 67 1068 184 1144 125 1260 205V450H-60Z",
  "M-60 368 103 333 194 344 352 273 422 290 545 219 626 261 735 178 803 216 949 136 1050 210 1150 167 1260 231V450H-60Z",
  "M-60 383 126 358 240 370 395 325 499 341 647 282 726 305 846 245 939 279 1041 231 1138 254 1260 207V450H-60Z",
];

export function LandingHero() {
  const root = useRef<HTMLElement>(null);
  const ride = useRef<HTMLDivElement>(null);
  const request = useRef<Promise<PageResult<Listing>> | null>(null);
  const [items, setItems] = useState<Listing[]>([]);
  const itemCount = useRef(0);
  const [index, setIndex] = useState(0);
  useEffect(() => {
    let mounted = true;
    request.current ??= api<PageResult<Listing>>("/listings?sort=newest&page_size=3");
    request.current.then(page => { if (mounted) {
      const latest = page.items.slice(0, 3);
      itemCount.current = latest.length;
      setItems(latest);
    } }).catch(() => {});
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    const hero = root.current!;
    const bike = ride.current!;
    const layers = hero.querySelectorAll<HTMLElement | SVGElement>("[data-depth]");
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const mobile = matchMedia("(max-width: 800px), (pointer: coarse)");
    let visible = false, frame = 0, last = 0, time = 0, elapsed = 0;
    let px = 0, py = 0, x = 0, y = 0, angle = 0, lift = 0, position = 0;
    let scroll = window.scrollY, drift = 0;
    function pointer(event: PointerEvent) {
      if (mobile.matches) return;
      const rect = hero.getBoundingClientRect();
      px = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
      py = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
    }
    function leave() { px = py = 0; }
    function scrolled() { scroll = window.scrollY; }
    function tick(now: number) {
      const dt = last ? Math.min(64, now - last) : 0;
      last = now; time += dt;
      const ease = 1 - Math.exp(-dt / motion.easeMs);
      const sway = Math.sin(time / motion.swayPeriod);
      x += ((mobile.matches ? sway * motion.mobileSway : px * motion.pointerX + sway * motion.sway) - x) * ease;
      y += ((mobile.matches ? 0 : py * motion.pointerY) - y) * ease;
      drift += (Math.min(scroll, hero.clientHeight) * motion.scrollDrift - drift) * ease;
      layers.forEach((layer, i) => {
        const depth = motion.depths[i];
        layer.style.transform = `translate(${x * depth}px, ${(y + drift) * depth}px)`;
      });
      const progress = Math.max(0, Math.min(1, scroll / (hero.clientHeight * motion.scrollRange)));
      const distance = Math.max(0, hero.clientWidth - bike.offsetWidth - 2 * bike.offsetLeft);
      const target = progress * distance;
      const delta = Math.abs(target - position) <= motion.settlePx ? target - position : (target - position) * ease;
      position += delta;
      const moving = delta !== 0 || target !== position;
      const engaged = bike.matches(":hover, :focus-within");
      bike.toggleAttribute("data-moving", moving);
      bike.toggleAttribute("data-parked", !moving && progress >= motion.parkedAt);
      lift += ((engaged ? motion.hop : 0) - lift) * ease;
      const rotation = delta * 180 / (Math.PI * bike.offsetWidth * motion.wheelRadiusRatio);
      const spin = moving
        ? rotation * (engaged ? motion.hoverSpinMultiplier : 1)
        : dt * (engaged ? motion.hoverWheelSpeed : motion.wheelSpeed);
      angle = (angle + spin) % 360;
      const bob = moving ? 0 : Math.sin(time / motion.bobPeriod) * motion.bob;
      bike.style.transform = `translate(${position}px, ${bob - lift}px)`;
      bike.style.setProperty("--wheel-angle", angle + "deg");
      if (!moving && progress >= motion.parkedAt && !hero.matches(":hover, :focus-within") && itemCount.current > 1) {
        elapsed += dt;
        if (elapsed >= motion.cardMs) { elapsed = 0; setIndex(i => (i + 1) % itemCount.current); }
      }
      const rise = Math.max(0, 1 - elapsed / motion.cardRiseMs);
      bike.style.setProperty("--card-offset", (itemCount.current > 1 ? motion.cardRise * rise * rise : 0) + "px");
      frame = requestAnimationFrame(tick);
    }
    function sync() {
      cancelAnimationFrame(frame);
      last = 0;
      if (reduced.matches) {
        layers.forEach(layer => layer.style.removeProperty("transform"));
        bike.style.removeProperty("transform"); bike.style.removeProperty("--wheel-angle"); bike.style.removeProperty("--card-offset");
      } else if (visible && !document.hidden) frame = requestAnimationFrame(tick);
    }
    function measureViewport() {
      hero.style.setProperty("--hero-viewport", document.documentElement.clientWidth + "px");
    }
    measureViewport();
    const resize = new ResizeObserver(measureViewport);
    resize.observe(document.documentElement);
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); });
    observer.observe(hero);
    hero.addEventListener("pointermove", pointer, { passive: true });
    hero.addEventListener("pointerleave", leave, { passive: true });
    window.addEventListener("scroll", scrolled, { passive: true });
    reduced.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      resize.disconnect(); observer.disconnect(); cancelAnimationFrame(frame);
      hero.removeEventListener("pointermove", pointer); hero.removeEventListener("pointerleave", leave);
      window.removeEventListener("scroll", scrolled); reduced.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  const item = items[index];
  return <section ref={root} className="campus-hero" aria-labelledby="campus-headline">
    <div className="campus-scenery" aria-hidden="true">
      <div className="campus-sun" data-depth="" />
      <svg viewBox="0 0 1200 420" preserveAspectRatio="xMidYMax slice" focusable="false">
        {ridges.map((d, i) => <path data-depth="" key={d} className={`ridge ridge-${i}`} d={d} />)}
      </svg>
      <div className="campus-road" />
    </div>
    <div className="campus-copy">
      <h1 id="campus-headline">Your next find is <em>on campus.</em></h1>
      <p>Buy and sell secondhand with NTHU and NYCU students. Find a textbook, pass on a bike, or ask for the one thing your dorm is missing.</p>
      <div className="campus-actions">
        <Link className="button primary" href="/marketplace">Browse marketplace <ArrowRight aria-hidden="true" size={18} /></Link>
        <SellLink className="button secondary">Sell an item</SellLink>
      </div>
    </div>
    <div className="campus-ride" ref={ride}>
      <div className="campus-bike" tabIndex={0} role="img" aria-label="Orange bicycle with an Agora basket"><CampusIllustration /></div>
      {item && <Link className="basket-listing" href={`/listings/${item.id}`} aria-label={`${item.title}, ${money(item.current_price)}`}>
        <strong>{item.title}</strong><span>{money(item.current_price)} â†—</span>
      </Link>}
    </div>
  </section>;
}
