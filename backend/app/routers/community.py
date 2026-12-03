from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select, func, or_
from app.core.db import get_db
from app.core.security import optional_user, current_user, verified_user
from app.models.entities import User, Listing, Wanted, Transaction, Review, Image
from app.schemas.inputs import WantedInput, ProfileEdit
from app.services.market import (require_record, require_owner, user_public, listing_public, image_public,
                                 prime_public_users, attach_avatar, attach_wanted_images)

router = APIRouter(tags=["Profiles and wanted posts"])


def prime_wanted_images(db, posts):
    cache = db.info.setdefault("wanted_images", {})
    missing = {post.id for post in posts} - cache.keys()
    if missing:
        cache.update({identifier: [] for identifier in missing})
        for image in db.scalars(select(Image).where(Image.wanted_id.in_(missing)).order_by(Image.position)):
            cache[image.wanted_id].append(image_public(image))


def wanted_public(db, post, user=None):
    result = {field: getattr(post, field) for field in (
        "id", "title", "description", "category", "budget", "status", "created_at", "seed_data")}
    result["owner"] = user_public(db, post.owner_id)
    prime_wanted_images(db, [post])
    result["images"] = db.info["wanted_images"][post.id]
    if user and user.id == post.owner_id:
        result.update(contact_method=post.contact_method, contact_value=post.contact_value)
    return result


@router.get("/forum")
def forum(q: str = Query("", max_length=120), page: int = Query(1, ge=1), user=Depends(optional_user), db=Depends(get_db)):
    statement = select(Wanted).where(Wanted.status == "open")
    if q:
        statement = statement.where(or_(Wanted.title.ilike("%" + q + "%"), Wanted.description.ilike("%" + q + "%")))
    total = db.scalar(select(func.count()).select_from(statement.subquery()))
    records = db.scalars(statement.order_by(Wanted.created_at.desc(), Wanted.id).offset((page - 1) * 12).limit(12)).all()
    prime_public_users(db, [row.owner_id for row in records])
    prime_wanted_images(db, records)
    return {"items": [wanted_public(db, record, user) for record in records], "total": total, "page": page, "page_size": 12}


@router.post("/forum", status_code=201)
def create_wanted(data: WantedInput, user=Depends(verified_user), db=Depends(get_db)):
    post = Wanted(owner_id=user.id, **data.model_dump(exclude={"image_ids"}))
    db.add(post)
    db.flush()
    attach_wanted_images(db, post, data.image_ids, user.id)
    return wanted_public(db, post, user)


@router.get("/forum/{post_id}")
def get_wanted(post_id: str, user=Depends(optional_user), db=Depends(get_db)):
    return wanted_public(db, require_record(db, Wanted, post_id), user)


@router.put("/forum/{post_id}")
def edit_wanted(post_id: str, data: WantedInput, user=Depends(verified_user), db=Depends(get_db)):
    post = require_record(db, Wanted, post_id, lock=True)
    require_owner(post, user, "owner_id")
    for key, value in data.model_dump(exclude={"image_ids"}).items():
        setattr(post, key, value)
    attach_wanted_images(db, post, data.image_ids, user.id)
    return wanted_public(db, post, user)


@router.get("/forum/{post_id}/contact")
def wanted_contact(post_id: str, user=Depends(verified_user), db=Depends(get_db)):
    post = require_record(db, Wanted, post_id)
    return {"method": post.contact_method, "value": post.contact_value}


@router.put("/profile/me")
def edit_profile(data: ProfileEdit, user=Depends(current_user), db=Depends(get_db)):
    user = require_record(db, User, user.id, lock=True)
    for key, value in data.model_dump(exclude={"avatar_image_id"}, exclude_unset=True).items():
        setattr(user, key, value)
    if "avatar_image_id" in data.model_fields_set:
        attach_avatar(db, user, data.avatar_image_id)
    db.flush()
    return user_public(db, user)


@router.get("/profile/{user_id}")
def profile(user_id: str, viewer=Depends(optional_user), db=Depends(get_db)):
    user = require_record(db, User, user_id)
    own = viewer is not None and viewer.id == user.id
    listings = select(Listing).where(Listing.seller_id == user.id)
    wanted = select(Wanted).where(Wanted.owner_id == user.id)
    if not own:
        listings = listings.where(Listing.status.in_(["available", "reserved", "in_progress"]))
        wanted = wanted.where(Wanted.status == "open")
    posts = db.scalars(wanted.order_by(Wanted.created_at.desc())).all()
    reviews = db.scalars(select(Review).where(Review.recipient_id == user.id).order_by(Review.created_at.desc())).all()
    prime_public_users(db, [user.id] + [review.author_id for review in reviews])
    prime_wanted_images(db, posts)
    result = user_public(db, user)
    result.update(
        listings=[listing_public(db, row, viewer) for row in db.scalars(listings.order_by(Listing.created_at.desc()))],
        wanted_posts=[wanted_public(db, row, viewer) for row in posts],
        completed_sold=db.scalar(select(func.count()).select_from(Transaction).where(Transaction.seller_id == user.id, Transaction.status == "completed")),
        completed_bought=db.scalar(select(func.count()).select_from(Transaction).where(Transaction.buyer_id == user.id, Transaction.status == "completed")),
        reviews=[], transactions=[])
    for review in reviews:
        transaction = db.get(Transaction, review.transaction_id)
        result["reviews"].append({"id": review.id, "rating": review.rating, "body": review.body,
            "role": review.recipient_role, "author": user_public(db, review.author_id),
            "listing_id": transaction.listing_id, "created_at": review.created_at})
    if own:
        result.update(contact_method=user.contact_method, contact_value=user.contact_value)
        records = db.scalars(select(Transaction).where(or_(Transaction.buyer_id == user.id, Transaction.seller_id == user.id))
                             .order_by(Transaction.created_at.desc())).all()
        prime_public_users(db, [row.buyer_id if row.seller_id == user.id else row.seller_id for row in records])
        result["transactions"] = [{"id": row.id, "status": row.status, "price": row.price,
                                    "title": db.get(Listing, row.listing_id).title,
                                    "other_party": user_public(db, row.buyer_id if row.seller_id == user.id else row.seller_id)} for row in records]
    return result
