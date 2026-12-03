"use client";
import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useResource } from "@/lib/api";
import type { PageResult, Wanted } from "@/lib/types";
import { useSession } from "@/components/shell";
import { ErrorText, Pagination } from "@/components/ui";
import { WantedPost } from "@/components/wanted";

function Forum() {
  const params = useSearchParams();
  const published = params.get("post");
  const expanded = published || params.get("view");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const result = useResource<PageResult<Wanted>>(
    `/forum?q=${encodeURIComponent(query)}&page=${page}`,
  );
  const viewed = params.get("view");
  const detail = useResource<Wanted>(viewed ? "/forum/"+encodeURIComponent(viewed) : null);
  const { user } = useSession();
  if (viewed) return <div className="feed"><Link href="/forum">Back to wanted posts</Link>
    {detail.data ? <WantedPost post={detail.data} expanded reload={detail.reload}/> :
      <p role="status">{detail.error || "Loading post…"}</p>}
  </div>;
  return (
    <div className="feed">
      <div className="toolbar">
        <div>
          <h1>Wanted posts</h1>
          <p className="caption">
            Message a post author to discuss an item.
          </p>
        </div>
        {user?.verified ? (
          <Link className="button primary" href="/forum/new">Post wanted item</Link>
        ) : (
          <Link className="button" href={user ? "/verify-email" : "/login"}>
            Verify email to post
          </Link>
        )}
      </div>
      {result.data?.items.some((post) => post.id === published) && <p className="success" role="status">Wanted post published. Its details are expanded below.</p>}
      <form
        className="row"
        onSubmit={(event) => {
          event.preventDefault();
          setQuery(String(new FormData(event.currentTarget).get("q") || ""));
          setPage(1);
        }}
      >
        <input
          name="q"
          placeholder="Search wanted posts"
          aria-label="Search wanted posts"
          maxLength={120}
        />
        <button>Search</button>
      </form>
      <ErrorText>{result.error}</ErrorText>
      {result.loading ? (
        <p className="loading" role="status">Loading wanted posts…</p>
      ) : result.data?.items.length ? (
        result.data.items.map((post) => (
          <WantedPost key={post.id} post={post} expanded={post.id === expanded} reload={result.reload} />
        ))
      ) : !result.error && (
        <p className="empty">
          {query ? "No wanted posts match your search. Try another item name." : "No open wanted posts yet."}
          {!query && user?.verified && <> <Link href="/forum/new">Post the first request</Link>.</>}
        </p>
      )}
      {result.data && (
        <Pagination
          page={page}
          total={result.data.total}
          size={result.data.page_size}
          change={setPage}
        />
      )}
    </div>
  );
}

export default function Page() { return <Suspense fallback={<p className="loading" role="status">Loading wanted posts…</p>}><Forum /></Suspense>; }
