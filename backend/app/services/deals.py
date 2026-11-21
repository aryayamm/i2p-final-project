"""Deal guidance and inboxes derived from existing transaction/listing state."""
from sqlalchemy import select, or_, func
from app.core.db import database_now
from app.models.entities import Transaction, Listing, Bid, Review, PurchaseRequest
from app.services.market import user_public, prime_public_users


def transaction_guidance(transaction, viewer_id, other_username, reviewed, kind):
    buyer = transaction.buyer_id == viewer_id
    confirmed = transaction.buyer_confirmed if buyer else transaction.seller_confirmed
    waiting_on = None
    button = target = action_type = None
    if transaction.status == "pending":
        step = 2
        if buyer:
            message = "Review the price and press Accept."
            button, target, action_type = "Accept", "accept-deal", "accept"
        else:
            message = f"Waiting for @{other_username} to accept."
            waiting_on = other_username
    elif transaction.status == "in_progress":
        step = 3
        if confirmed:
            message = f"Waiting for @{other_username} to confirm completion."
            waiting_on = other_username
        else:
            message = "After you exchange the item, press Mark as completed."
            button, target, action_type = "Mark as completed", "complete-deal", "complete"
    elif transaction.status == "completed":
        step = 5 if reviewed else 4
        message = "Your review is saved. This deal is done." if reviewed else "Leave a review."
        if not reviewed:
            button, target, action_type = "Leave a review", "review-deal", "review"
    else:
        step = None
        message = f"This deal was {transaction.status}. No further action is needed."
    labels = ["Contact seller", "Seller selects buyer", "Buyer accepts", "Both mark completed", "Review"]
    if kind == "negotiable":
        labels[:3] = ["Request to buy", "Seller picks a buyer", "You accept" if buyer else "Buyer accepts"]
    timeline = []
    for index, label in enumerate(labels):
        # A transaction is only created when a seller selects a buyer. Contact
        # and acceptance/completion timestamps are not recorded in this schema.
        state = ("completed" if index < (step if step is not None else 2)
                 else "current" if index == step else "upcoming")
        timeline.append({"label": label, "state": state,
                         "timestamp": transaction.created_at if index == 1 else None})
    return {"next_action": {"message": message, "button": button, "target": target},
            "waiting_on": waiting_on, "timeline": timeline,
            "current_step": labels[step] if step is not None and step < 5 else
                            "Done" if step == 5 else transaction.status.capitalize(),
            "action_type": action_type}


def deal_summary(db, user):
    """Batch related data once; neither endpoint writes state or stores notifications."""
    records = db.scalars(select(Transaction).where(or_(Transaction.buyer_id == user.id,
        Transaction.seller_id == user.id)).order_by(Transaction.created_at.desc(), Transaction.id)).all()
    owned_auctions = db.scalars(select(Listing).where(Listing.seller_id == user.id,
        Listing.kind == "auction", Listing.status == "available", Listing.ends_at <= database_now(db),
        select(Bid.id).where(Bid.listing_id == Listing.id).exists())
        .order_by(Listing.ends_at, Listing.id)).all()
    listings = {row.id: row for row in db.scalars(select(Listing).where(
        Listing.id.in_({tx.listing_id for tx in records}))).all()}
    reviewed = set(db.scalars(select(Review.transaction_id).where(Review.author_id == user.id,
        Review.transaction_id.in_([tx.id for tx in records]))))
    prime_public_users(db, [tx.buyer_id if tx.seller_id == user.id else tx.seller_id for tx in records])
    groups = {"action_needed": [], "in_progress": [], "done": []}
    actions = []
    for tx in records:
        other = user_public(db, tx.buyer_id if tx.seller_id == user.id else tx.seller_id)
        listing = listings[tx.listing_id]
        guidance = transaction_guidance(tx, user.id, other["username"], tx.id in reviewed, listing.kind)
        row = {"id": tx.id, "transaction_id": tx.id, "title": listing.title,
               "link": f"/transactions/{tx.id}", "price": tx.price, "status": tx.status,
               "other_party": other, "current_step": guidance["current_step"],
               "next_action": guidance["next_action"], "waiting_on": guidance["waiting_on"]}
        if guidance["action_type"]:
            groups["action_needed"].append(row)
            actions.append({"type": guidance["action_type"],
                "title": f'{guidance["next_action"]["button"]}: {listing.title}',
                "link": row["link"], "transaction_id": tx.id})
        elif tx.status in ("completed", "cancelled", "declined"):
            groups["done"].append(row)
        else:
            groups["in_progress"].append(row)
    for listing in owned_auctions:
        link = f"/listings/{listing.id}"
        actions.append({"type": "select_bidder", "title": f"Select a bidder: {listing.title}",
                        "link": link, "transaction_id": None})
        groups["action_needed"].append({"id": listing.id, "transaction_id": None,
            "title": listing.title, "link": link, "price": None, "status": "awaiting_selection",
            "other_party": None, "current_step": "Seller selects buyer",
            "next_action": {"message": "Bidding ended. Select a bidder at their recorded bid price.",
                            "button": "Select buyer", "target": None}, "waiting_on": None})
    queues = db.execute(select(Listing, func.count(PurchaseRequest.id)).join(PurchaseRequest)
        .where(Listing.seller_id == user.id, Listing.status == "available", Listing.kind == "negotiable",
               PurchaseRequest.status == "pending").group_by(Listing.id).order_by(Listing.id))
    for listing, count in queues:
        message = f"{count} {'person wants' if count == 1 else 'people want'} to buy {listing.title}: pick a buyer"
        link = f"/listings/{listing.id}"
        actions.append({"type": "select_buyer", "title": message, "link": link, "transaction_id": None})
        groups["action_needed"].append({"id": listing.id, "transaction_id": None, "title": listing.title,
            "link": link, "price": listing.price, "status": "available", "other_party": None,
            "current_step": "Seller picks a buyer", "waiting_on": None,
            "next_action": {"message": message, "button": "Pick a buyer", "target": None}})
    pending = db.execute(select(PurchaseRequest, Listing).join(Listing).where(
        PurchaseRequest.buyer_id == user.id, PurchaseRequest.status == "pending")
        .order_by(PurchaseRequest.updated_at.desc())).all()
    prime_public_users(db, [listing.seller_id for _, listing in pending])
    for request, listing in pending:
        seller = user_public(db, listing.seller_id)
        groups["in_progress"].append({"id": request.id, "transaction_id": None, "title": listing.title,
            "link": f"/listings/{listing.id}", "price": listing.price, "status": "pending",
            "other_party": seller, "current_step": "Request sent", "waiting_on": seller["username"],
            "next_action": {"message": "Request sent. Waiting for the seller to pick a buyer.",
                            "button": None, "target": None}})
    return groups, actions
