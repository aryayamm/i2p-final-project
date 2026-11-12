"use client";
import { useRouter } from "next/navigation";
import { Gate } from "@/components/ui";
import { WantedEditor } from "@/components/wanted";
export default function Page() {
  const router = useRouter();
  return <div className="form-page stack"><Gate><h1>Post wanted item</h1><p className="caption">Describe the item you need. Arrange details externally with other members.</p><WantedEditor inline done={(post) => router.push(`/forum?post=${post.id}`)} /></Gate></div>;
}
