"use client";
import { Modal } from "./modal";
import { useEffect, useState } from "react";
import { Search, Phone, UserCheck, Check, Star } from "lucide-react";
import Link from "next/link";
export const slides = [
  { title: "Browse or search", text: "Find textbooks, electronics and dorm essentials from campus sellers.", icon: Search },
  { title: "Request to buy", text: "For a negotiable item, confirm your request to share your saved profile contact with the seller.", icon: Phone },
  { title: "Seller picks a buyer", text: "The seller chooses a request and enters the agreed price. If selected, you review the deal and press Accept.", icon: UserCheck },
  { title: "Both mark completed", text: "Meet and exchange the item. Each person then presses Mark as completed. AgoraP2P does not collect payments or provide chat.", icon: Check },
  { title: "Leave a review", text: "Once both people confirm completion, each can leave one review. Find your next step in My deals.", icon: Star },
];
export function GuideContent() {
  return <div className="guide-content stack"><section><h2>Buying</h2>
    <ol className="guide-steps">
      {slides.map(({title,text,icon: Icon}) => <li key={title}>
        <Icon size={20} aria-hidden="true" /><div><h3>{title}</h3><p>{text}</p></div>
      </li>)}
    </ol></section>
    <section><h2>Selling</h2><p>Publish with Sell item. Open Who wants this? on your listing, pick a buyer and enter the agreed price. For someone who hasn’t requested, use their exact public username. Wait for acceptance, arrange the exchange, then both mark completed and review.</p></section>
    <section><h2>Auctions</h2><p>Place a bid before the deadline. After bidding ends, the seller chooses a bidder at that bidder’s recorded highest price. The highest bid does not guarantee purchase. The selected buyer must accept.</p></section>
    <section><h2>Wanted</h2><p>Use Buyer forum to post what you need and a contact method. Others contact you externally. Edit or close the post when it is fulfilled. Wanted posts do not create transactions.</p><Link href="/forum/new">Post a wanted item</Link></section></div>;
}
export function Welcome({ userId }: { userId: string }) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  useEffect(() => { try { setOpen(localStorage.getItem(`agora-welcome:${userId}`) !== "seen"); } catch { setOpen(true); } }, [userId]);
  function close() { try { localStorage.setItem(`agora-welcome:${userId}`, "seen"); } catch {} setOpen(false); }
  if(!open) return null;
  const slide = slides[step]; const Icon = slide.icon;
  return <Modal id="agora-welcome" aria-labelledby="welcome-title" onCancel={close}><div className="stack">
    <p className="caption">Welcome to AgoraP2P · {step + 1} of 5</p><Icon size={36} aria-hidden="true"/><h2 id="welcome-title">{slide.title}</h2><p>{slide.text}</p>
    {step === 4 && <><p>Auctions: sellers select a bidder after expiry; winning is not automatic.</p><p>Wanted: post what you need in Buyer forum and arrange details externally.</p></>}
    <div className="row wrap"><button onClick={close}>Skip tour</button>{step > 0 && <button onClick={() => setStep(step-1)}>Back</button>}<button className="primary" onClick={() => step === 4 ? close() : setStep(step+1)}>{step === 4 ? "Get started" : "Next"}</button></div><Link href="/guide" onClick={close}>Read How it works</Link>
  </div></Modal>;
}
