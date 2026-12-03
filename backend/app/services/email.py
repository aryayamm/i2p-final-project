import hashlib
import logging
import secrets
from datetime import timedelta
from html import escape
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


def verification_email(link):
    intro = "Welcome to AgoraP2P, your campus marketplace. Confirm your university email to finish setting up your account."
    instructions = "Open the link, then select “Verify my email”. This link expires in 60 minutes and can be used once."
    footer = "If you didn’t sign up for AgoraP2P, you can ignore this email."
    text = f"Hello from AgoraP2P!\n\n{intro}\n\n{instructions}\n\n{link}\n\n{footer}\n\nThe AgoraP2P team"
    safe_link = escape(link, quote=True)
    html = f"""<div style="max-width:520px;margin:auto;padding:24px;font:16px/1.6 Arial,sans-serif;color:#202624">
<h1 style="font-size:24px">Hello from AgoraP2P!</h1>
<p>{intro}</p><p>{instructions}</p>
<p><a href="{safe_link}" style="display:inline-block;padding:10px 18px;background:#185841;color:white;border-radius:6px;text-decoration:none">Verify my university email</a></p>
<p>If the button doesn’t open, copy this link into your browser:<br>
<a href="{safe_link}" style="overflow-wrap:anywhere">{safe_link}</a></p>
<p>{footer}</p><p>The AgoraP2P team</p></div>"""
    return text, html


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
        raise HTTPException(503, "Email is not configured.")
    subject = "AgoraP2P: " + ("verify your email" if purpose == "verify" else "reset your password")
    if purpose == "verify":
        message, html = verification_email(link)
    else:
        message = "Use this single-use link within 60 minutes:\n" + link
        html = None
    if settings.email_provider == "brevo":
        url = "https://api.brevo.com/v3/smtp/email"
        headers = {"api-key": settings.email_api_key}
        payload = {"sender": {"name": "AgoraP2P", "email": settings.email_from},
                   "to": [{"email": user.email}], "subject": subject, "textContent": message}
        if html:
            payload["htmlContent"] = html
    else:
        url = "https://api.resend.com/emails"
        headers = {"Authorization": "Bearer " + settings.email_api_key}
        payload = {"from": settings.email_from, "to": [user.email], "subject": subject, "text": message}
        if html:
            payload["html"] = html
    try:
        response = httpx.post(url, timeout=15, headers=headers, json=payload)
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
