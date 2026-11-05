import hashlib
import secrets
from datetime import datetime, timedelta, timezone
import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerificationError, InvalidHashError
from fastapi import Depends, HTTPException, Request
from sqlalchemy import case
from sqlalchemy.dialects.postgresql import insert
from app.core.config import settings
from app.core.db import get_db, database_now
from app.models.entities import User, RateLimit

hasher = PasswordHasher()
DUMMY_HASH = hasher.hash(secrets.token_urlsafe(32))
COOKIE = "agora_session"


def check_password(stored, password):
    try:
        return hasher.verify(stored, password)
    except (VerificationError, InvalidHashError):
        return False


def optional_user(request: Request, db=Depends(get_db)):
    token = request.cookies.get(COOKIE)
    if not token:
        return None
    try:
        data = jwt.decode(token, settings.jwt_secret, algorithms=["HS256"],
                          issuer="agorap2p", audience="agorap2p-web",
                          options={"require": ["exp", "sub", "ver", "iat"]})
        user = db.get(User, data["sub"])
        return user if user and user.session_version == data["ver"] else None
    except jwt.InvalidTokenError:
        return None


def current_user(user=Depends(optional_user)):
    if not user:
        raise HTTPException(401, "Log in to continue.")
    return user


def verified_user(user=Depends(current_user)):
    if not user.verified:
        raise HTTPException(403, "Verify your university email before taking this action.")
    return user


def login_cookie(response, user):
    now = datetime.now(timezone.utc)
    token = jwt.encode({"sub": user.id, "ver": user.session_version,
                        "iat": now, "exp": now + timedelta(days=7),
                        "iss": "agorap2p", "aud": "agorap2p-web"},
                       settings.jwt_secret, algorithm="HS256")
    response.set_cookie(COOKIE, token, httponly=True, secure=settings.environment != "local",
                        samesite="lax", max_age=604800, path="/")


def limit(db, scope, identity, maximum, seconds=3600):
    # Call only before domain writes. Commit the limit so failed actions still count,
    # without holding one pool connection while waiting for a second connection.
    digest = hashlib.sha256(str(identity).encode()).hexdigest()
    key = scope + ":" + digest
    window = int(database_now(db).timestamp()) // seconds
    statement = insert(RateLimit).values(key=key, window=window, count=1)
    statement = statement.on_conflict_do_update(
        index_elements=[RateLimit.key],
        set_={"window": window, "count": case(
            (RateLimit.window == window, RateLimit.count + 1), else_=1)},
    ).returning(RateLimit.count)
    count = db.scalar(statement)
    db.commit()
    if count > maximum:
        raise HTTPException(429, "Too many requests. Try again after the rate-limit window resets.",
                            headers={"Retry-After": str(seconds)})


def auth_limit(db, request, scope, email, maximum):
    # Ignore untrusted forwarded headers; IP limits are shared behind the deployment proxy.
    identity = request.client.host if request.client else "unknown"
    limit(db, scope + "-ip", identity, maximum * 10)
    limit(db, scope, email, maximum)
