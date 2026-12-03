import { Suspense } from "react";
import { MessagesPage } from "@/components/chat";
export default function Page() {
  return (
    <Suspense fallback={<p>Loading messages…</p>}>
      <MessagesPage />
    </Suspense>
  );
}
