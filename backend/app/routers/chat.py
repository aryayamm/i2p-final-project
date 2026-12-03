"""Private conversations scoped to a listing or wanted post."""
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import and_, func, or_, select, update
from sqlalchemy.dialects.postgresql import insert
from app.core.db import get_db
from app.core.security import verified_user, limit
from app.models.entities import (ChatBlock, ChatMessage, ChatReport, ChatThread,
                                 Listing, Transaction, User, Wanted)

router = APIRouter(prefix="/chat", tags=["Messages"])
Kind = Literal["listing", "forum", "deal", "thread"]


class MessageInput(BaseModel):
    body: str = Field(min_length=1, max_length=2000)


def missing():
    raise HTTPException(404, "Conversation unavailable.")


def resolve(db, kind, source_id, me):
    """Resolve participants from the source itself, never from a client-supplied user ID."""
    if kind == "thread":
        t = db.get(ChatThread, source_id)
        if not t or me not in (t.owner, t.guest):
            missing()
        return t, t.kind, t.source_id, t.title, t.owner, t.guest
    guest = me
    deal = kind == "deal"
    if deal:
        tx = db.get(Transaction, source_id)
        if not tx or me not in (tx.buyer_id, tx.seller_id):
            missing()
        guest, kind, source_id = tx.buyer_id, "listing", tx.listing_id
    source = db.get(Listing if kind == "listing" else Wanted, source_id)
    if not source:
        missing()
    owner = source.seller_id if kind == "listing" else source.owner_id
    if owner == guest:
        raise HTTPException(400, "You own this post.")
    t = db.scalar(select(ChatThread).filter_by(kind=kind, source_id=source_id, guest=guest))
    if not t and not deal and source.status not in ("available", "open"):
        raise HTTPException(409, "This post is closed.")
    return t, kind, source_id, source.title, owner, guest


def blocked(db, me, other):
    return db.scalar(select(ChatBlock.owner).where(or_(
        and_(ChatBlock.owner == me, ChatBlock.other == other),
        and_(ChatBlock.owner == other, ChatBlock.other == me))).limit(1)) is not None


@router.get("")
def inbox(user=Depends(verified_user), db=Depends(get_db)):
    t, m = ChatThread, ChatMessage
    summary = select(m.thread, func.max(m.id).label("latest"),
                     func.count().filter(m.sender != user.id, m.seen.is_(False)).label("unread")
                     ).join(t, t.id == m.thread).where(or_(t.owner == user.id, t.guest == user.id)
                     ).group_by(m.thread).subquery()
    rows = db.execute(select(t, m, summary.c.unread).join(summary, summary.c.thread == t.id)
                      .join(m, m.id == summary.c.latest).order_by(m.id.desc()))
    return [dict(id=t.id, title=t.title, latest=m.body, created=m.created, unread=count,
                 person=db.get(User, t.guest if t.owner == user.id else t.owner).display_name)
            for t, m, count in rows]


@router.get("/{kind}/{source_id}")
def conversation(kind: Kind, source_id: str, before: int | None = Query(None, gt=0),
                 user=Depends(verified_user), db=Depends(get_db)):
    t, kind, source_id, title, owner, guest = resolve(db, kind, source_id, user.id)
    other = guest if user.id == owner else owner
    messages = []
    if t:
        query = select(ChatMessage).filter_by(thread=t.id)
        if before:
            query = query.where(ChatMessage.id < before)
        messages = list(reversed(db.scalars(query.order_by(ChatMessage.id.desc()).limit(50)).all()))
    source = db.get(Listing if kind == "listing" else Wanted, source_id)
    return dict(id=t.id if t else None, kind=kind, source=source_id, title=source.title if source else title,
                status=source.status if source else "removed", person=db.get(User, other).display_name,
                blocked=blocked(db, user.id, other), messages=[
                    dict(id=m.id, mine=m.sender == user.id, body=m.body, created=m.created,
                         unread=not m.seen and m.sender != user.id) for m in messages])


@router.post("/{kind}/{source_id}")
def send_message(kind: Kind, source_id: str, data: MessageInput, user=Depends(verified_user), db=Depends(get_db)):
    body = data.body.strip()
    if not body:
        raise HTTPException(422, "Enter a message.")
    limit(db, "chat-send", user.id, 120, seconds=600)
    t, kind, source_id, title, owner, guest = resolve(db, kind, source_id, user.id)
    other = guest if user.id == owner else owner
    # Serialize concurrent sends and block actions between the same participants.
    db.execute(select(User.id).where(User.id.in_([owner, guest])).order_by(User.id).with_for_update()).all()
    if blocked(db, user.id, other):
        raise HTTPException(403, "Messaging is blocked.")
    if not t:
        db.execute(insert(ChatThread).values(kind=kind, source_id=source_id, title=title,
                   owner=owner, guest=guest).on_conflict_do_nothing())
        t = db.scalar(select(ChatThread).filter_by(kind=kind, source_id=source_id, guest=guest))
    db.add(ChatMessage(thread=t.id, sender=user.id, body=body))
    return {"id": t.id}


@router.post("/thread/{thread_id}/read/{through}")
def mark_read(thread_id: str, through: int, user=Depends(verified_user), db=Depends(get_db)):
    resolve(db, "thread", thread_id, user.id)
    db.execute(update(ChatMessage).where(ChatMessage.thread == thread_id, ChatMessage.sender != user.id,
               ChatMessage.id <= through, ChatMessage.seen.is_(False)).values(seen=True))
    return {"ok": True}


@router.post("/thread/{thread_id}/{action}")
def moderate(thread_id: str, action: Literal["block", "report"], user=Depends(verified_user), db=Depends(get_db)):
    t, *_ = resolve(db, "thread", thread_id, user.id)
    other = t.guest if user.id == t.owner else t.owner
    if action == "block":
        db.execute(select(User.id).where(User.id.in_([user.id, other])).order_by(User.id).with_for_update()).all()
        db.execute(insert(ChatBlock).values(owner=user.id, other=other).on_conflict_do_nothing())
    else:
        db.execute(insert(ChatReport).values(thread=t.id, reporter=user.id).on_conflict_do_nothing())
    return {"ok": True}
