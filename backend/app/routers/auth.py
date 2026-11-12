from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import select, or_
from sqlalchemy.exc import IntegrityError
from app.core.config import settings
from app.core.db import get_db
from app.core.security import (hasher, DUMMY_HASH, check_password, login_cookie, COOKIE,
                               auth_limit, current_user, optional_user)
from app.models.entities import User
from app.schemas.inputs import Register, Login, EmailInput, TokenInput, Reset
from app.services.email import issue_link, consume_token
from app.services.market import user_public

router = APIRouter(prefix="/auth", tags=["Authentication"])


def session_user(db, user):
    if not user:
        return None
    return {"id": user.id, "username": user.username, "display_name": user.display_name,
            "verified": user.verified, "university": user.university,
            "email": user.email, "contact_method": user.contact_method,
            "contact_value": user.contact_value,
            "avatar_thumbnail_url": user_public(db, user)["avatar_thumbnail_url"]}


@router.get("/me")
def me(user=Depends(optional_user), db=Depends(get_db)):
    return {"user": session_user(db, user), "dev_mode": settings.dev_mode}


@router.post("/register", status_code=201)
def register(data: Register, request: Request, db=Depends(get_db)):
    auth_limit(db, request, "register", data.email, 5)
    domain = data.email.rsplit("@", 1)[1]
    if domain not in settings.allowed_domains:
        raise HTTPException(422, "Use a university email from: " + ", ".join(settings.allowed_domains))
    if db.scalar(select(User).where(User.email == data.email)):
        raise HTTPException(409, "An account already uses this email. Log in or recover your password.")
    if db.scalar(select(User).where(User.username == data.username)):
        raise HTTPException(409, "That public username is already taken.")
    user = User(email=data.email, username=data.username, display_name=data.display_name,
                university=settings.allowed_domains[domain], password_hash=hasher.hash(data.password))
    db.add(user)
    try:
        db.flush()
    except IntegrityError:
        raise HTTPException(409, "That email or public username is already taken.")
    link = issue_link(db, user, "verify")
    return {"message": "Check your email for a verification link.", "dev_link": link}


@router.post("/login")
def login(data: Login, request: Request, response: Response, db=Depends(get_db)):
    auth_limit(db, request, "login", data.email, 20)
    user = db.scalar(select(User).where(User.email == data.email))
    valid = check_password(user.password_hash if user else DUMMY_HASH, data.password)
    if not user or not valid:
        raise HTTPException(401, "Email or password is incorrect.")
    login_cookie(response, user)
    return {"user": session_user(db, user)}


@router.post("/logout")
def logout(response: Response, user=Depends(current_user), db=Depends(get_db)):
    locked = db.scalar(select(User).where(User.id == user.id).with_for_update())
    locked.session_version += 1
    response.delete_cookie(COOKIE, path="/")
    return {"message": "Logged out."}


@router.post("/verify")
def verify(data: TokenInput, db=Depends(get_db)):
    user_id = consume_token(db, data.token, "verify")
    user = db.scalar(select(User).where(User.id == user_id).with_for_update())
    user.verified = True
    return {"message": "University email verified."}


@router.post("/resend")
def resend(data: EmailInput, request: Request, db=Depends(get_db)):
    auth_limit(db, request, "resend", data.email, 3)
    user = db.scalar(select(User).where(User.email == data.email).with_for_update())
    link = issue_link(db, user, "verify") if user and not user.verified else None
    return {"message": "If verification is needed, a link has been sent.", "dev_link": link}


@router.post("/reset-request")
def reset_request(data: EmailInput, request: Request, db=Depends(get_db)):
    auth_limit(db, request, "reset", data.email, 3)
    user = db.scalar(select(User).where(User.email == data.email).with_for_update())
    link = None
    if user:
        try:
            link = issue_link(db, user, "reset")
        except HTTPException:
            # Even an email-provider failure must not reveal whether an account exists.
            db.rollback()
    return {"message": "If an account exists, a password-reset link has been sent.", "dev_link": link}


@router.post("/reset")
def reset(data: Reset, db=Depends(get_db)):
    user_id = consume_token(db, data.token, "reset")
    user = db.scalar(select(User).where(User.id == user_id).with_for_update())
    user.password_hash = hasher.hash(data.password)
    user.session_version += 1
    return {"message": "Password updated. Log in with your new password."}
