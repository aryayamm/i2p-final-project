import { NextResponse, type NextRequest } from "next/server";

const listingParams = ["q", "category", "condition", "university", "minimum", "maximum", "sort", "page", "page_size"];

export function proxy(request: NextRequest) {
  const url = request.nextUrl.clone();
  if (listingParams.some((key) => url.searchParams.has(key))) {
    url.pathname = "/marketplace";
    return NextResponse.redirect(url, 308);
  }
  return NextResponse.next();
}

export const config = { matcher: "/" };
