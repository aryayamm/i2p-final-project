from app.services.estimates import item_fingerprint
from fastapi import HTTPException
from sqlalchemy import select, func
from app.core.db import database_now
from app.models.entities import User, Listing, Bid, Image, Review, Transaction, Estimate, PurchaseRequest


def require_record(db, model, identifier, lock=False):
    statement = select(model).where(model.id == identifier)
    if lock:
        statement = statement.with_for_update().execution_options(populate_existing=True)
    record = db.scalar(statement)
    if not record:
        raise HTTPException(404, "This " + model.__name__.lower() + " was not found.")
    return record


def require_owner(record, user, field="seller_id"):
    if getattr(record, field) != user.id:
        raise HTTPException(403, "Only the owner can change this item.")


def bid_max(db, listing_id):
    return db.scalar(select(func.max(Bid.amount)).where(Bid.listing_id == listing_id))


def listing_status(db, listing, at=None):
    if listing.status != "available":
        return listing.status
    if listing.kind == "auction" and listing.ends_at <= (at or database_now(db)):
        return "awaiting_selection" if bid_max(db, listing.id) is not None else "ended_without_bids"
    return "available"


def prime_public_users(db, identifiers):
    cache = db.info.setdefault("public_users", {})
    missing = set(identifiers) - cache.keys()
    if not missing:
        return
    people = db.scalars(select(User).where(User.id.in_(missing))).all()
    avatars = {row.avatar_user_id: row for row in db.scalars(select(Image).where(Image.avatar_user_id.in_(missing)))}
    ratings = {identifier: {role: {"average": None, "count": 0} for role in ("buyer", "seller")} for identifier in missing}
    for identifier, role, average, count in db.execute(select(Review.recipient_id, Review.recipient_role,
            func.avg(Review.rating), func.count(Review.id)).where(Review.recipient_id.in_(missing))
            .group_by(Review.recipient_id, Review.recipient_role)):
        ratings[identifier][role] = {"average": round(float(average), 1), "count": count}
    for person in people:
        avatar = avatars.get(person.id)
        cache[person.id] = {"id": person.id, "username": person.username, "display_name": person.display_name,
            "university": person.university, "verified": person.verified, "bio": person.bio,
            "seed_data": person.seed_data, "ratings": ratings[person.id],
            "avatar_thumbnail_url": avatar.thumbnail_url if avatar else None,
            "avatar_image_id": avatar.id if avatar else None}


def user_public(db, user):
    identifier = user if isinstance(user, str) else user.id
    prime_public_users(db, [identifier])
    return dict(db.info["public_users"][identifier])


def image_public(image):
    return {"id": image.id, "url": image.url, "thumbnail_url": image.thumbnail_url,
            "width": image.width, "height": image.height}


def estimate_public(estimate):
    return {"id": estimate.id, "low": estimate.low, "high": estimate.high,
            "confidence": estimate.confidence, "factors": estimate.factors, "volatile": estimate.volatile,
            "created_at": estimate.created_at, "explanation": estimate.explanation,
            "label": "AI-generated estimate. Actual resale prices may differ."}


def listing_public(db, listing, user=None):
    highest = bid_max(db, listing.id)
    photos = db.scalars(select(Image).where(Image.listing_id == listing.id).order_by(Image.position)).all()
    output = {name: getattr(listing, name) for name in (
        "id", "title", "description", "category", "condition", "pickup_note", "kind", "price",
        "minimum_increment", "ends_at", "created_at", "seed_data")}
    output.update(status=listing_status(db, listing), highest_bid=highest,
                  current_price=highest if highest is not None else listing.price,
                  seller=user_public(db, listing.seller_id),
                  images=[image_public(image) for image in photos], estimate=None,
                  has_bids=highest is not None, transaction_ids=[])
    if listing.show_estimate and listing.estimate_id:
        snapshot = db.get(Estimate, listing.estimate_id)
        if snapshot and snapshot.item_fingerprint == item_fingerprint(listing):
            output["estimate"] = estimate_public(snapshot)
    if user:
        own = user.id == listing.seller_id
        output["deal_guidance"] = {
            "title": "How to sell" if own else "How to buy",
            "message": "When a buyer contacts you, ask for their username, then Select buyer."
                if own else f"Contact the seller and give them your username @{user.username}."
                + (" For auctions, place a bid; the seller selects a bidder after bidding ends."
                   if listing.kind == "auction" else " Agree on the price and pickup together."),
            "copy_value": None if own else user.username,
        }
        if listing.kind == "negotiable":
            message = "Review the requests and pick a buyer." if own else "Press Request to buy."
            waiting_on = None
            request_status = None
            if not own:
                request_status = db.scalar(select(PurchaseRequest.status).filter_by(
                    listing_id=listing.id, buyer_id=user.id))
                if request_status == "pending":
                    message = "Request sent. Waiting for the seller to pick a buyer."
                    waiting_on = output["seller"]["username"]
                elif listing.status != "available":
                    message = "This listing is no longer available for new requests."
                elif not user.verified:
                    message = "Verify your university email to request this item."
            elif listing.status != "available":
                message = "This listing is no longer available for new requests."
            output["deal_guidance"].update(message=message, copy_value=None, waiting_on=waiting_on)
            output["requires_profile_contact"] = not own and not (user.contact_method and user.contact_value)
            eligible = user.verified and not own and listing.status == "available"
            output["can_request"] = eligible and request_status != "pending" and not output["requires_profile_contact"]
            output["can_withdraw"] = eligible and request_status == "pending"
            output["request_status"] = request_status
        output["transaction_ids"] = list(db.scalars(select(Transaction.id).where(
            Transaction.listing_id == listing.id,
            (Transaction.buyer_id == user.id) | (Transaction.seller_id == user.id))
            .order_by(Transaction.created_at.desc())))
        if user.id == listing.seller_id:
            output.update(contact_method=listing.contact_method, contact_value=listing.contact_value)
    return output


def assert_editable(db, listing):
    if listing.status != "available":
        raise HTTPException(409, "Only available listings can be edited or deleted.")
    if bid_max(db, listing.id) is not None:
        raise HTTPException(409, "Auction content and terms are locked after the first bid.")
    if listing.kind == "auction" and listing.ends_at <= database_now(db):
        raise HTTPException(409, "This auction has ended. Close it or publish a new listing.")


def validate_images(db, image_ids, owner_id, listing_id):
    images = []
    for identifier in sorted(image_ids):
        image = require_record(db, Image, identifier, lock=True)
        if image.owner_id != owner_id or image.listing_id not in (None, listing_id) or image.wanted_id or image.avatar_user_id:
            raise HTTPException(403, "A photo does not belong to you or is already used by another listing.")
        images.append(image)
    return images


def attach_wanted_images(db, post, image_ids, owner_id):
    photos = []
    for identifier in sorted(image_ids):
        photo = require_record(db, Image, identifier, lock=True)
        if photo.owner_id != owner_id or photo.listing_id or photo.avatar_user_id or photo.wanted_id not in (None, post.id):
            raise HTTPException(403, "A photo does not belong to you or is already attached elsewhere.")
        photos.append(photo)
    for photo in db.scalars(select(Image).where(Image.wanted_id == post.id)):
        photo.wanted_id = None
    for photo in photos:
        photo.wanted_id = post.id
        photo.position = image_ids.index(photo.id)
    db.flush()


def attach_avatar(db, user, image_id):
    photo = require_record(db, Image, image_id, lock=True) if image_id else None
    if photo and (not user.verified or photo.owner_id != user.id or photo.listing_id or photo.wanted_id or photo.avatar_user_id not in (None, user.id)):
        raise HTTPException(403, "Choose an unused photo you uploaded with a verified account.")
    old = db.scalar(select(Image).where(Image.avatar_user_id == user.id).with_for_update())
    if old and old != photo:
        old.avatar_user_id = None
        db.flush()  # Release the unique avatar slot before assigning the replacement.
    if photo:
        photo.avatar_user_id = user.id
    db.flush()
    db.info.pop("public_users", None)
