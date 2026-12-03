from typing import get_args
from app.schemas.inputs import Category
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from app.core.config import settings
from app.routers import auth, listings, transactions, community, media_ai, chat, admin

app = FastAPI(title="AgoraP2P API", version="1.0.0")


@app.middleware("http")
async def security_headers(request: Request, call_next):
    if request.method not in ("GET", "HEAD", "OPTIONS"):
        # Browser requests go through the same-origin Next.js proxy. Reject cross-site forms/fetches.
        if request.headers.get("origin") != settings.frontend_url.rstrip("/"):
            return JSONResponse(status_code=403, content={"detail": "Request origin is not allowed."})
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/config")
def config():
    return {"dev_mode": settings.dev_mode, "domains": list(settings.allowed_domains),
            "categories": list(get_args(Category)),
            "conditions": ["New", "Like new", "Good", "Fair"]}


for router in (auth.router, listings.router, transactions.router, community.router, media_ai.router, chat.router, admin.router):
    app.include_router(router)
