"use client";
import Link from "next/link";
import { useState } from "react";
import { useResource } from "@/lib/api";
import type { PageResult, Wanted } from "@/lib/types";
import { useSession } from "@/components/shell";
import { ErrorText, Pagination } from "@/components/ui";
import { WantedEditor, WantedPost } from "@/components/wanted";

export default function Page() {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [create, setCreate] = useState(false);
  const result = useResource<PageResult<Wanted>>(
    `/forum?q=${encodeURIComponent(query)}&page=${page}`,
  );
  const { user } = useSession();
  return (
    <div className="feed">
      <div className="toolbar">
        <div>
          <h1>Wanted posts</h1>
          <p className="caption">
            Contact post owners externally to discuss an item.
          </p>
        </div>
        {user?.verified ? (
          <button className="primary" onClick={() => setCreate(true)}>
            Post wanted item
          </button>
        ) : (
          <Link className="button" href={user ? "/verify-email" : "/login"}>
            Verify email to post
          </Link>
        )}
      </div>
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
        <p className="empty">Loading wanted posts…</p>
      ) : result.data?.items.length ? (
        result.data.items.map((post) => (
          <WantedPost key={post.id} post={post} reload={result.reload} />
        ))
      ) : (
        <p className="empty">
          No open wanted posts match. Change your search or post the item you
          need.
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
      {create && (
        <WantedEditor close={() => setCreate(false)} done={result.reload} />
      )}
    </div>
  );
}
