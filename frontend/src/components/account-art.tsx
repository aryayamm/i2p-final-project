import { BookOpen, Headphones, LampDesk } from "lucide-react";

export function AccountArt({ variant = "desk" }: { variant?: "desk" | "categories" }) {
  if (variant === "categories") return <aside className="account-art account-art-categories" aria-label="Campus essentials">
    <p className="account-eyebrow">NTHU × NYCU</p>
    <h2>Good things deserve<br />another semester.</h2>
    <p className="account-art-intro">Find your next essential. Pass on a favourite.</p>
    <div className="account-category-grid">
      <p className="account-category-kicker">EVERYDAY CAMPUS FINDS</p>
      <div className="account-category-feature">
        <BookOpen size={64} strokeWidth={1.3} aria-hidden="true" />
        <div><span className="account-category-label">BOOKS</span><p>For the next chapter.</p></div>
      </div>
      <div className="account-category-tile"><Headphones size={44} strokeWidth={1.3} aria-hidden="true" /><span className="account-category-label">ELECTRONICS</span></div>
      <div className="account-category-tile"><LampDesk size={44} strokeWidth={1.3} aria-hidden="true" /><span className="account-category-label">DORM ESSENTIALS</span></div>
    </div>
    <p>A little less waste. A little more campus life.</p>
  </aside>;
  return <aside className="account-art" aria-label="Campus marketplace">
    <p className="account-eyebrow">NTHU × NYCU</p>
    <h2>A new chapter<br />for everyday things.</h2>
    <img src="/campus-desk.svg" alt="A campus desk with a monitor, computer tower and a small stack of books" />
    <p>Find it. Use it. Pass it on.</p>
  </aside>;
}
