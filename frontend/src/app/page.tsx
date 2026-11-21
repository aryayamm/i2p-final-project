import { ArrowRight, BadgeCheck, ContactRound, Wallet } from "lucide-react";
import { SellLink } from "@/components/sell-link";
import { LandingHero } from "@/components/landing-hero";
import { CategoryTiles, FreshListings, WantedStrip } from "@/components/landing-feeds";
import "./landing.css";

export default function Home() {
  return (
    <>
      <LandingHero />
      <div className="landing">
      <section className="landing-steps">
        <h2>How it works</h2>
        <ol>
          <li><h3>Find or post</h3><p>Browse listings, sell an item, or post what you need in the Buyer forum.</p></li>
          <li><h3>Meet on campus</h3><p>Agree on the price and a pickup spot with the other student.</p></li>
          <li><h3>Confirm and review</h3><p>After the handoff, both people mark the deal complete and can leave a review.</p></li>
        </ol>
      </section>

      <CategoryTiles />
      <FreshListings />
      <WantedStrip />

      <section className="landing-trust">
        <h2>Trading on campus</h2>
        <div>
          <article><BadgeCheck aria-hidden="true" /><h3>University email verification</h3><p>Verify your NTHU or NYCU email before posting or bidding.</p></article>
          <article><ContactRound aria-hidden="true" /><h3>Contact details</h3><p>Verified members can request listing and wanted-post contacts. Only the buyer and seller can see their dealâ€™s contact card.</p></article>
          <article><Wallet aria-hidden="true" /><h3>Payment at handoff</h3><p>You arrange payment directly with the other student. AgoraP2P never collects it.</p></article>
        </div>
      </section>
      <section className="landing-final">
        <h2>Have something to pass on?</h2>
        <SellLink className="button secondary">Sell an item <ArrowRight size={18} aria-hidden="true" /></SellLink>
      </section>
      </div>
    </>
  );
}
