import { GuideContent } from "@/components/getting-started";
import Link from "next/link";
import styles from "@/components/guide.module.css";

export default function Page() {
  return <div className={styles.page}>
    <header className={styles.hero}>
      <p className={styles.eyebrow}>A CAMPUS GUIDE</p>
      <h1>How it works</h1>
      <p>Find something useful, agree on a campus meetup, and finish the exchange together. Here’s what to expect at each step.</p>
      <div className={styles.heroLinks}>
        <Link className="button primary" href="/marketplace">Browse listings</Link>
        <Link href="/forum">Visit the buyer forum</Link>
      </div>
    </header>
    <GuideContent />
  </div>;
}
