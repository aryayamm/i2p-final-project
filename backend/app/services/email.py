import hashlib
import logging
import secrets
from datetime import timedelta
from urllib.parse import urlencode
import httpx
from fastapi import HTTPException
from sqlalchemy import select, update
from app.core.config import settings
from app.core.db import database_now
from app.models.entities import EmailToken

logger = logging.getLogger("uvicorn.error")


def digest_token(token):
    return hashlib.sha256(token.encode()).hexdigest()


def issue_link(db, user, purpose):
    db.execute(update(EmailToken).where(EmailToken.user_id == user.id,
               EmailToken.purpose == purpose).values(used=True))
    token = secrets.token_urlsafe(32)
    db.add(EmailToken(digest=digest_token(token), user_id=user.id, purpose=purpose,
                     expires_at=database_now(db) + timedelta(minutes=60)))
    route = "verify-email" if purpose == "verify" else "reset-password"
    link = settings.frontend_url.rstrip("/") + "/" + route + "?" + urlencode({"token": token})
    if settings.dev_mode:
        logger.warning("DEV_MODE %s link (not mailbox verification): %s", purpose, link)
        return link
    if not settings.email_api_key or not settings.email_from:
        raise HTTPException(503, "Email is not configured. Configure Resend or enable local DEV_MODE.")
    try:
        response = httpx.post("https://api.resend.com/emails", timeout=15,
            headers={"Authorization": "Bearer " + settings.email_api_key},
            json={"from": settings.email_from, "to": [user.email],
                  "subject": "AgoraP2P: " + ("verify your email" if purpose == "verify" else "reset your password"),
                  "text": "Use this single-use link within 60 minutes:\n" + link})
        response.raise_for_status()
    except httpx.HTTPError:
        raise HTTPException(503, "Email could not be sent. Try again later.")
    return None


def consume_token(db, token, purpose):
    record = db.scalar(select(EmailToken).where(EmailToken.digest == digest_token(token))
                       .with_for_update())
    if not record or record.purpose != purpose or record.used:
        raise HTTPException(400, "This link is invalid or has already been used. Request a new link.")
    if record.expires_at <= database_now(db):
        raise HTTPException(400, "This link has expired. Request a new link.")
    record.used = True
    return record.user_id
