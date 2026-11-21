from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import update, select, func
from app.core.db import get_db, database_now
from app.core.security import verified_user
from app.models.entities import PurchaseRequest, User, Listing, Bid, Transaction, Review
from app.schemas.inputs import Selection, TransactionAction, ReviewInput
from app.services.market import require_record, require_owner, user_public, listing_public
from app.services.deals import transaction_guidance, deal_summary

router = APIRouter(tags=["Transactions"])


@router.get("/me/actions")
def my_actions(user=Depends(verified_user), db=Depends(get_db)):
    _, actions = deal_summary(db, user)
    return {"items": actions, "count": len(actions)}


@router.get("/me/deals")
def my_deals(user=Depends(verified_user), db=Depends(get_db)):
    groups, actions = deal_summary(db, user)
    return {"groups": groups, "count": len(actions)}


@router.get("/buyers/{username}")
def buyer_lookup(username: str, user=Depends(verified_user), db=Depends(get_db)):
    buyer = db.scalar(select(User).where(User.username == username, User.verified.is_(True)))
    if not buyer:
        raise HTTPException(404, "No verified buyer has that exact public username.")
    return user_public(db, buyer)


@router.post("/listings/{listing_id}/select-buyer", status_code=201)
def select_buyer(listing_id: str, data: Selection, user=Depends(verified_user), db=Depends(get_db)):
    listing = require_record(db, Listing, listing_id, lock=True)
    require_owner(listing, user)
    if listing.status != "available":
        raise HTTPException(409, "This listing is already reserved, in progress, sold, or closed.")
    if bool(data.username) == bool(data.request_id):
        raise HTTPException(422, "Select by either request ID or exact username.")
    pending = select(PurchaseRequest).filter_by(listing_id=listing.id, status="pending")
    request = None
    if data.request_id:
        request = db.scalar(pending.where(PurchaseRequest.id == data.request_id))
        if not request or listing.kind != "negotiable":
            raise HTTPException(404, "Pending request not found.")
        buyer = db.scalar(select(User).where(User.id == request.buyer_id, User.verified.is_(True)))
    else:
        buyer = db.scalar(select(User).where(User.username == data.username, User.verified.is_(True)))
        if buyer and listing.kind == "negotiable":
            request = db.scalar(pending.where(PurchaseRequest.buyer_id == buyer.id))
    if not buyer:
        raise HTTPException(404, "No verified buyer has that exact public username.")
    if buyer.id == user.id:
        raise HTTPException(422, "Select a buyer other than yourself.")
    if listing.kind == "auction":
        if listing.ends_at > database_now(db):
            raise HTTPException(409, "Wait until bidding closes before selecting a buyer.")
        price = db.scalar(select(func.max(Bid.amount)).where(Bid.listing_id == listing.id, Bid.bidder_id == buyer.id))
        if price is None:
            raise HTTPException(422, "Select someone who placed a bid on this auction.")
    else:
        if data.price is None:
            raise HTTPException(422, "Enter the agreed price in whole NT$.")
        price = data.price
    transaction = Transaction(listing_id=listing.id, seller_id=user.id, buyer_id=buyer.id, price=price)
    if request:
        request.status = "selected"
    listing.status = "reserved"
    db.add(transaction)
    db.flush()
    return {"id": transaction.id}


def participant(transaction, user):
    if user.id not in (transaction.seller_id, transaction.buyer_id):
        raise HTTPException(403, "Only this transaction's buyer and seller can access it.")


def locked_transaction(db, transaction_id, user):
    initial = require_record(db, Transaction, transaction_id)
    participant(initial, user)
    # All state changes lock listing then transaction, preventing lock-order deadlocks.
    listing = require_record(db, Listing, initial.listing_id, lock=True)
    transaction = require_record(db, Transaction, transaction_id, lock=True)
    return transaction, listing


@router.get("/transactions/{transaction_id}")
def detail(transaction_id: str, user=Depends(verified_user), db=Depends(get_db)):
    transaction = require_record(db, Transaction, transaction_id)
    participant(transaction, user)
    seller = db.get(User, transaction.seller_id)
    buyer = db.get(User, transaction.buyer_id)
    listing = db.get(Listing, transaction.listing_id)
    reviews = db.scalars(select(Review).where(Review.transaction_id == transaction.id)).all()
    other = buyer if user.id == seller.id else seller
    guidance = transaction_guidance(transaction, user.id, other.username,
                                   any(review.author_id == user.id for review in reviews), listing.kind)
    return {"id": transaction.id, "status": transaction.status, "price": transaction.price,
            **{key: value for key, value in guidance.items() if key != "action_type"},
            "seller_confirmed": transaction.seller_confirmed, "buyer_confirmed": transaction.buyer_confirmed,
            "listing": listing_public(db, listing, user), "seller": user_public(db, seller),
            "buyer": user_public(db, buyer), "seller_contact": {"method": listing.contact_method, "value": listing.contact_value},
            "buyer_contact": {"method": buyer.contact_method, "value": buyer.contact_value},
            "reviews": [{"author_id": r.author_id, "rating": r.rating, "body": r.body} for r in reviews]}


@router.post("/transactions/{transaction_id}/actions")
def action(transaction_id: str, data: TransactionAction, user=Depends(verified_user), db=Depends(get_db)):
    transaction, listing = locked_transaction(db, transaction_id, user)
    if transaction.status in ("completed", "declined", "cancelled"):
        raise HTTPException(409, "This transaction has ended and cannot be changed.")
    if data.action in ("accept", "decline"):
        if user.id != transaction.buyer_id:
            raise HTTPException(403, "Only the selected buyer can accept or decline.")
        if transaction.status != "pending":
            raise HTTPException(409, "This transaction is no longer awaiting acceptance.")
        if data.action == "accept":
            if not user.contact_method or not user.contact_value:
                raise HTTPException(422, "Add contact information to your Profile before accepting.")
            transaction.status, listing.status = "in_progress", "in_progress"
        else:
            transaction.status, listing.status = "declined", "available"
    elif data.action == "cancel":
        transaction.status, listing.status = "cancelled", "available"
    else:
        if transaction.status != "in_progress":
            raise HTTPException(409, "The buyer must accept before either participant confirms completion.")
        field = "buyer_confirmed" if user.id == transaction.buyer_id else "seller_confirmed"
        if getattr(transaction, field):
            raise HTTPException(409, "You have already confirmed completion.")
        setattr(transaction, field, True)
        if transaction.buyer_confirmed and transaction.seller_confirmed:
            transaction.status, listing.status = "completed", "sold"
    if listing.kind == "negotiable":
        requests = update(PurchaseRequest).where(PurchaseRequest.listing_id == listing.id)
        if listing.status == "available":
            db.execute(requests.where(PurchaseRequest.buyer_id == transaction.buyer_id,
                                      PurchaseRequest.status == "selected").values(status="withdrawn"))
        elif listing.status == "sold":
            db.execute(requests.where(PurchaseRequest.status == "pending").values(status="closed"))
    return {"message": "Transaction updated.", "status": transaction.status}


@router.post("/transactions/{transaction_id}/reviews", status_code=201)
def review(transaction_id: str, data: ReviewInput, user=Depends(verified_user), db=Depends(get_db)):
    transaction, listing = locked_transaction(db, transaction_id, user)
    if transaction.status != "completed":
        raise HTTPException(409, "Reviews unlock only after both participants confirm completion.")
    if db.scalar(select(Review.id).where(Review.transaction_id == transaction.id, Review.author_id == user.id)):
        raise HTTPException(409, "You have already reviewed this transaction.")
    is_buyer = user.id == transaction.buyer_id
    record = Review(transaction_id=transaction.id, author_id=user.id,
                    recipient_id=transaction.seller_id if is_buyer else transaction.buyer_id,
                    recipient_role="seller" if is_buyer else "buyer", **data.model_dump())
    db.add(record)
    return {"message": "Review submitted."}
