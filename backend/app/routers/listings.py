from typing import Optional, Literal
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import update, select, func, or_
from app.core.db import get_db, database_now
from app.core.security import limit, optional_user, verified_user
from app.models.entities import PurchaseRequest, Listing, User, Bid, Image, Transaction, Estimate
from app.schemas.inputs import ListingInput, BidInput, Category
from app.services.market import (require_record, require_owner, listing_public, bid_max,
                                 listing_status, assert_editable, validate_images, user_public, prime_public_users)
from app.services.estimates import item_fingerprint

router = APIRouter(prefix="/listings", tags=["Listings"])


@router.get("")
def search(q: str = Query("", max_length=120), category: Optional[Category] = None,
           condition: Optional[str] = None, university: Optional[str] = None,
           minimum: Optional[int] = Query(None, ge=0), maximum: Optional[int] = Query(None, ge=0),
           sort: Literal["newest", "price_low", "price_high", "ending"] = "newest",
           page: int = Query(1, ge=1), page_size: int = Query(12, ge=1, le=48), db=Depends(get_db)):
    highest = select(func.max(Bid.amount)).where(Bid.listing_id == Listing.id).scalar_subquery()
    price = func.coalesce(highest, Listing.price)
    statement = select(Listing).join(User, User.id == Listing.seller_id)
    # Historical items remain reachable by URL/profile, but discovery shows available/reserved items.
    statement = statement.where(Listing.status.in_(["available", "reserved", "in_progress"]))
    if q:
        statement = statement.where(or_(Listing.title.ilike("%" + q + "%"),
                                       Listing.description.ilike("%" + q + "%")))
    for value, column in ((category, Listing.category), (condition, Listing.condition),
                          (university, User.university)):
        if value:
            statement = statement.where(column == value)
    if minimum is not None:
        statement = statement.where(price >= minimum)
    if maximum is not None:
        statement = statement.where(price <= maximum)
    total = db.scalar(select(func.count()).select_from(statement.subquery()))
    ordering = {"newest": Listing.created_at.desc(), "price_low": price.asc(),
                "price_high": price.desc(), "ending": Listing.ends_at.asc().nullslast()}
    items = db.scalars(statement.order_by(ordering[sort], Listing.id)
                       .offset((page - 1) * page_size).limit(page_size)).all()
    prime_public_users(db, [item.seller_id for item in items])
    return {"items": [listing_public(db, item) for item in items], "total": total,
            "page": page, "page_size": page_size}


def apply_listing(db, listing, data, user):
    if data.kind == "auction" and data.ends_at <= database_now(db):
        raise HTTPException(422, "The auction deadline must be in the future.")
    photos = validate_images(db, data.image_ids, user.id, listing.id)
    estimate_id = None
    if data.show_estimate:
        if not data.estimate_id:
            raise HTTPException(422, "Generate an estimate before showing it.")
        estimate = require_record(db, Estimate, data.estimate_id)
        if estimate.owner_id != user.id or estimate.item_fingerprint != item_fingerprint(data):
            raise HTTPException(422, "The price estimate does not match these item details.")
        estimate_id = estimate.id
    for field, value in data.model_dump(exclude={"image_ids", "estimate_id"}).items():
        setattr(listing, field, value)
    listing.estimate_id = estimate_id
    db.add(listing)
    db.flush()
    old = db.scalars(select(Image).where(Image.listing_id == listing.id)).all()
    for image in old:
        image.listing_id = None
    for image in photos:
        image.listing_id = listing.id
        image.position = data.image_ids.index(image.id)
    db.flush()


@router.post("", status_code=201)
def create(data: ListingInput, user=Depends(verified_user), db=Depends(get_db)):
    from app.models.entities import uid
    listing = Listing(id=uid(), seller_id=user.id, status="available")
    # Validate before adding the incomplete row; otherwise queries would autoflush it.
    with db.no_autoflush:
        db.add(listing)
        apply_listing(db, listing, data, user)
    return listing_public(db, listing, user)


@router.get("/{listing_id}")
def detail(listing_id: str, user=Depends(optional_user), db=Depends(get_db)):
    return listing_public(db, require_record(db, Listing, listing_id), user)


@router.put("/{listing_id}")
def edit(listing_id: str, data: ListingInput, user=Depends(verified_user), db=Depends(get_db)):
    listing = require_record(db, Listing, listing_id, lock=True)
    require_owner(listing, user)
    assert_editable(db, listing)
    if listing.kind == "negotiable" and data.kind == "auction":
        db.execute(update(PurchaseRequest).where(PurchaseRequest.listing_id == listing.id,
                   PurchaseRequest.status == "pending").values(status="closed"))
    apply_listing(db, listing, data, user)
    return listing_public(db, listing, user)


@router.delete("/{listing_id}/estimate")
def remove_estimate(listing_id: str, user=Depends(verified_user), db=Depends(get_db)):
    listing = require_record(db, Listing, listing_id, lock=True)
    require_owner(listing, user)
    listing.show_estimate = False
    listing.estimate_id = None
    return {"message": "Estimate removed."}


@router.post("/{listing_id}/close")
def close(listing_id: str, user=Depends(verified_user), db=Depends(get_db)):
    listing = require_record(db, Listing, listing_id, lock=True)
    require_owner(listing, user)
    if listing.status != "available":
        raise HTTPException(409, "Only available listings can be closed.")
    if listing.kind == "auction" and bid_max(db, listing.id) is not None and listing.ends_at > database_now(db):
        raise HTTPException(409, "An auction with bids cannot close before its deadline.")
    db.execute(update(PurchaseRequest).where(PurchaseRequest.listing_id == listing.id, PurchaseRequest.status == "pending").values(status="closed"))
    listing.status = "closed"
    return {"message": "Listing closed."}


@router.delete("/{listing_id}")
def delete(listing_id: str, user=Depends(verified_user), db=Depends(get_db)):
    listing = require_record(db, Listing, listing_id, lock=True)
    require_owner(listing, user)
    if bid_max(db, listing.id) is not None or db.scalar(select(Transaction.id).where(Transaction.listing_id == listing.id).limit(1)):
        raise HTTPException(409, "Listings with bid or transaction history must be preserved. Close the listing instead.")
    if listing.status not in ("available", "closed"):
        raise HTTPException(409, "This listing cannot be deleted in its current state.")
    for image in db.scalars(select(Image).where(Image.listing_id == listing.id)):
        image.listing_id = None
    db.flush()
    db.delete(listing)
    return {"message": "Listing deleted. Detached photos can be deleted from the sell form."}


@router.get("/{listing_id}/contact")
def contact(listing_id: str, user=Depends(verified_user), db=Depends(get_db)):
    listing = require_record(db, Listing, listing_id)
    return {"method": listing.contact_method, "value": listing.contact_value}


@router.get("/{listing_id}/bids")
def bids(listing_id: str, db=Depends(get_db)):
    require_record(db, Listing, listing_id)
    records = db.scalars(select(Bid).where(Bid.listing_id == listing_id)
                         .order_by(Bid.created_at, Bid.id)).all()
    prime_public_users(db, [bid.bidder_id for bid in records])
    history = [{"id": bid.id, "amount": bid.amount, "created_at": bid.created_at,
                "bidder": user_public(db, bid.bidder_id)} for bid in records]
    ranking = {}
    for bid in history:
        ranking[bid["bidder"]["id"]] = bid
    return {"history": history, "ranking": sorted(ranking.values(), key=lambda b: b["amount"], reverse=True)}


@router.get("/{listing_id}/bidders/{bidder_id}/contact")
def bidder_contact(listing_id: str, bidder_id: str, user=Depends(verified_user), db=Depends(get_db)):
    listing = require_record(db, Listing, listing_id)
    require_owner(listing, user)
    if listing.kind != "auction" or listing.ends_at > database_now(db):
        raise HTTPException(409, "Bidder contact is available to the seller after bidding closes.")
    if not db.scalar(select(Bid.id).where(Bid.listing_id == listing.id, Bid.bidder_id == bidder_id).limit(1)):
        raise HTTPException(404, "This user has not bid on the auction.")
    bidder = require_record(db, User, bidder_id)
    return {"method": bidder.contact_method, "value": bidder.contact_value}


@router.post("/{listing_id}/bids", status_code=201)
def place_bid(listing_id: str, data: BidInput, user=Depends(verified_user), db=Depends(get_db)):
    listing = require_record(db, Listing, listing_id, lock=True)
    if listing.kind != "auction":
        raise HTTPException(409, "Bids are only accepted on auctions.")
    if listing.seller_id == user.id:
        raise HTTPException(403, "You cannot bid on your own listing.")
    if listing_status(db, listing) != "available":
        raise HTTPException(409, "Bidding has closed for this auction.")
    if not user.contact_method or not user.contact_value:
        raise HTTPException(422, "Add contact information to your Profile before bidding so the seller can contact you.")
    highest = bid_max(db, listing.id)
    minimum = listing.price if highest is None else highest + listing.minimum_increment
    if data.amount < minimum:
        raise HTTPException(422, f"Your bid must be at least NT${minimum:,}.")
    bid = Bid(listing_id=listing.id, bidder_id=user.id, amount=data.amount, created_at=database_now(db))
    db.add(bid)
    db.flush()
    return {"id": bid.id, "amount": bid.amount}


def request_state(record):
    return {"id": record.id, "status": record.status, "created_at": record.created_at,
            "updated_at": record.updated_at}


def available_request_listing(db, listing_id, user):
    listing = require_record(db, Listing, listing_id, lock=True)
    if listing.seller_id == user.id:
        raise HTTPException(403, "You cannot request your own listing.")
    if listing.kind != "negotiable" or listing.status != "available":
        raise HTTPException(409, "Only available negotiable listings accept requests.")
    return listing


@router.post("/{listing_id}/requests", status_code=201)
def request_to_buy(listing_id: str, user=Depends(verified_user), db=Depends(get_db)):
    limit(db, "buy_request", user.id, 20)
    available_request_listing(db, listing_id, user)
    if not user.contact_method or not user.contact_value:
        raise HTTPException(400, {"message": "Add a contact method and value to your profile.",
                                  "requires_profile_contact": True})
    queue = select(PurchaseRequest).where(PurchaseRequest.listing_id == listing_id)
    record = db.scalar(queue.where(PurchaseRequest.buyer_id == user.id))
    if record and record.status in ("selected", "pending"):
        raise HTTPException(409, "You already requested this listing.")
    if db.scalar(select(func.count()).select_from(queue.where(PurchaseRequest.status == "pending").subquery())) >= 50:
        raise HTTPException(409, "This listing already has 50 pending requests.")
    if record is None:
        record = PurchaseRequest(listing_id=listing_id, buyer_id=user.id)
        db.add(record)
    record.status = "pending"
    db.flush()
    return request_state(record)


@router.delete("/{listing_id}/requests/me")
def withdraw_request(listing_id: str, user=Depends(verified_user), db=Depends(get_db)):
    available_request_listing(db, listing_id, user)
    record = db.scalar(select(PurchaseRequest).filter_by(listing_id=listing_id, buyer_id=user.id, status="pending"))
    if not record:
        raise HTTPException(404, "No pending request to withdraw.")
    record.status = "withdrawn"
    db.flush()
    return request_state(record)


@router.get("/{listing_id}/requests/me")
def my_request(listing_id: str, user=Depends(verified_user), db=Depends(get_db)):
    require_record(db, Listing, listing_id)
    record = db.scalar(select(PurchaseRequest).filter_by(listing_id=listing_id, buyer_id=user.id))
    if not record:
        raise HTTPException(404, "You have no request for this listing.")
    return request_state(record)


@router.get("/{listing_id}/requests")
def purchase_queue(listing_id: str, q: str = Query("", max_length=120), user=Depends(verified_user), db=Depends(get_db)):
    require_owner(require_record(db, Listing, listing_id), user)
    query = select(PurchaseRequest, User).join(User, User.id == PurchaseRequest.buyer_id).where(
        PurchaseRequest.listing_id == listing_id, PurchaseRequest.status == "pending")
    if q:
        query = query.where(or_(User.username.icontains(q, autoescape=True), User.display_name.icontains(q, autoescape=True)))
    rows = db.execute(query.order_by(PurchaseRequest.updated_at, PurchaseRequest.id)).all()
    prime_public_users(db, [buyer.id for _, buyer in rows])
    return [{"buyer": user_public(db, buyer), **request_state(record),
             "contact_method": buyer.contact_method, "contact_value": buyer.contact_value} for record, buyer in rows]
