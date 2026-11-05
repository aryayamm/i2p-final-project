from fastapi import HTTPException
from sqlalchemy import select, func
from app.core.db import database_now
from app.models.entities import User, Listing, Bid, Image, Review, Transaction, Estimate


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


def user_public(db, user):
    ratings = {}
    for role in ("buyer", "seller"):
        average, count = db.execute(select(func.avg(Review.rating), func.count(Review.id))
            .where(Review.recipient_id == user.id, Review.recipient_role == role)).one()
        ratings[role] = {"average": round(float(average), 1) if average is not None else None, "count": count}
    return {"id": user.id, "username": user.username, "display_name": user.display_name,
            "university": user.university, "verified": user.verified,
            "seed_data": user.seed_data, "ratings": ratings}


def image_public(image):
    return {"id": image.id, "url": image.url, "thumbnail_url": image.thumbnail_url,
            "width": image.width, "height": image.height}


def estimate_public(estimate):
    return {"id": estimate.id, "low": estimate.low, "high": estimate.high,
            "explanation": estimate.explanation,
            "label": "AI-generated estimate. Actual resale prices may differ."}


def listing_public(db, listing, user=None):
    highest = bid_max(db, listing.id)
    photos = db.scalars(select(Image).where(Image.listing_id == listing.id).order_by(Image.position)).all()
    output = {name: getattr(listing, name) for name in (
        "id", "title", "description", "category", "condition", "pickup_note", "kind", "price",
        "minimum_increment", "ends_at", "created_at", "seed_data")}
    output.update(status=listing_status(db, listing), highest_bid=highest,
                  current_price=highest if highest is not None else listing.price,
                  seller=user_public(db, db.get(User, listing.seller_id)),
                  images=[image_public(image) for image in photos], estimate=None,
                  has_bids=highest is not None, transaction_ids=[])
    if listing.estimate_id:
        output["estimate"] = estimate_public(db.get(Estimate, listing.estimate_id))
    if user:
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
        if image.owner_id != owner_id or image.listing_id not in (None, listing_id):
            raise HTTPException(403, "A photo does not belong to you or is already used by another listing.")
        images.append(image)
    return images
