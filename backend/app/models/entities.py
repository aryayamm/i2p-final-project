from datetime import datetime, timezone
from uuid import uuid4
from sqlalchemy import (JSON, Column, String, Integer, Boolean, DateTime, ForeignKey,
                        Text, Index, CheckConstraint, UniqueConstraint, text)
from app.core.db import Base


def uid():
    return str(uuid4())


def now():
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"
    id = Column(String(36), primary_key=True, default=uid)
    email = Column(String(254), unique=True, nullable=False)
    username = Column(String(30), unique=True, nullable=False)
    display_name = Column(String(80), nullable=False)
    university = Column(String(4), nullable=False)
    bio = Column(String(500), nullable=False, default="", server_default="")
    password_hash = Column(Text, nullable=False)
    verified = Column(Boolean, nullable=False, default=False)
    session_version = Column(Integer, nullable=False, default=0)
    contact_method = Column(String(40), nullable=False, default="")
    contact_value = Column(String(254), nullable=False, default="")
    seed_data = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=now)


class EmailToken(Base):
    __tablename__ = "email_tokens"
    digest = Column(String(64), primary_key=True)
    user_id = Column(ForeignKey("users.id"), nullable=False, index=True)
    purpose = Column(String(12), nullable=False)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    used = Column(Boolean, nullable=False, default=False)


class RateLimit(Base):
    __tablename__ = "rate_limits"
    key = Column(String(80), primary_key=True)
    window = Column(Integer, nullable=False)
    count = Column(Integer, nullable=False)


class Estimate(Base):
    __tablename__ = "estimates"
    id = Column(String(36), primary_key=True, default=uid)
    owner_id = Column(ForeignKey("users.id"), nullable=False)
    item_fingerprint = Column(String(64))
    confidence = Column(String(6))
    factors = Column(JSON)
    volatile = Column(Boolean)
    fingerprint = Column(String(64), nullable=False)
    low = Column(Integer, nullable=False)
    high = Column(Integer, nullable=False)
    explanation = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=now)
    __table_args__ = (UniqueConstraint("owner_id", "fingerprint"),)


class Listing(Base):
    __tablename__ = "listings"
    id = Column(String(36), primary_key=True, default=uid)
    seller_id = Column(ForeignKey("users.id"), nullable=False, index=True)
    title = Column(String(120), nullable=False)
    description = Column(Text, nullable=False)
    category = Column(String(40), nullable=False, index=True)
    condition = Column(String(40), nullable=False)
    pickup_note = Column(String(500), nullable=False)
    contact_method = Column(String(40), nullable=False)
    contact_value = Column(String(254), nullable=False)
    kind = Column(String(12), nullable=False)
    price = Column(Integer, nullable=False)
    minimum_increment = Column(Integer, nullable=True)
    ends_at = Column(DateTime(timezone=True), nullable=True)
    status = Column(String(24), nullable=False, default="available", index=True)
    show_estimate = Column(Boolean, nullable=False, server_default=text("false"))
    estimate_id = Column(ForeignKey("estimates.id"), nullable=True)
    seed_data = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=now, index=True)
    __table_args__ = (
        CheckConstraint("price >= 0"),
        CheckConstraint("kind IN ('negotiable','auction')"),
        CheckConstraint("kind != 'auction' OR (minimum_increment > 0 AND ends_at IS NOT NULL)"),
        CheckConstraint("status IN ('available','reserved','in_progress','sold','closed')"),
    )


class PurchaseRequest(Base):
    __tablename__ = "purchase_requests"
    id = Column(String(36), primary_key=True, default=uid)
    listing_id = Column(ForeignKey("listings.id", ondelete="CASCADE"), nullable=False)
    buyer_id = Column(ForeignKey("users.id"), nullable=False, index=True)
    status = Column(String(12), nullable=False, default="pending")
    created_at = Column(DateTime(timezone=True), nullable=False, default=now)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=now, onupdate=now)
    __table_args__ = (
        UniqueConstraint("listing_id", "buyer_id", name="uq_purchase_request_buyer"),
        Index("ix_purchase_requests_queue", "listing_id", "status", "created_at"),
        CheckConstraint("status IN ('pending','withdrawn','selected','closed')"),
    )


class Image(Base):
    __tablename__ = "images"
    id = Column(String(36), primary_key=True, default=uid)
    owner_id = Column(ForeignKey("users.id"), nullable=False, index=True)
    listing_id = Column(ForeignKey("listings.id"), nullable=True, index=True)
    avatar_user_id = Column(ForeignKey("users.id"), nullable=True, unique=True)
    wanted_id = Column(ForeignKey("wanted_posts.id"), nullable=True, index=True)
    url = Column(Text, nullable=False)
    thumbnail_url = Column(Text, nullable=False)
    public_id = Column(String(255), nullable=False, unique=True)
    asset_id = Column(String(255), nullable=False, unique=True)
    width = Column(Integer, nullable=False)
    height = Column(Integer, nullable=False)
    bytes = Column(Integer, nullable=False)
    position = Column(Integer, nullable=False, default=0)
    created_at = Column(DateTime(timezone=True), nullable=False, default=now)

    __table_args__ = (CheckConstraint("num_nonnulls(listing_id, avatar_user_id, wanted_id) <= 1", name="image_one_purpose"),)


class Bid(Base):
    __tablename__ = "bids"
    id = Column(String(36), primary_key=True, default=uid)
    listing_id = Column(ForeignKey("listings.id"), nullable=False, index=True)
    bidder_id = Column(ForeignKey("users.id"), nullable=False)
    amount = Column(Integer, nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=now)
    __table_args__ = (CheckConstraint("amount >= 0"),)


class Transaction(Base):
    __tablename__ = "transactions"
    id = Column(String(36), primary_key=True, default=uid)
    listing_id = Column(ForeignKey("listings.id"), nullable=False, index=True)
    seller_id = Column(ForeignKey("users.id"), nullable=False, index=True)
    buyer_id = Column(ForeignKey("users.id"), nullable=False, index=True)
    price = Column(Integer, nullable=False)
    status = Column(String(24), nullable=False, default="pending")
    seller_confirmed = Column(Boolean, nullable=False, default=False)
    buyer_confirmed = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=now)
    __table_args__ = (
        CheckConstraint("seller_id != buyer_id"), CheckConstraint("price >= 0"),
        CheckConstraint("status IN ('pending','in_progress','completed','declined','cancelled')"),
        Index("one_active_transaction", "listing_id", unique=True,
              postgresql_where=text("status IN ('pending','in_progress')")),
    )


class Review(Base):
    __tablename__ = "reviews"
    id = Column(String(36), primary_key=True, default=uid)
    transaction_id = Column(ForeignKey("transactions.id"), nullable=False)
    author_id = Column(ForeignKey("users.id"), nullable=False)
    recipient_id = Column(ForeignKey("users.id"), nullable=False, index=True)
    recipient_role = Column(String(6), nullable=False)
    rating = Column(Integer, nullable=False)
    body = Column(String(2000), nullable=False, default="")
    created_at = Column(DateTime(timezone=True), nullable=False, default=now)
    __table_args__ = (UniqueConstraint("transaction_id", "author_id"),
                      CheckConstraint("rating BETWEEN 1 AND 5"))


class Wanted(Base):
    __tablename__ = "wanted_posts"
    id = Column(String(36), primary_key=True, default=uid)
    owner_id = Column(ForeignKey("users.id"), nullable=False, index=True)
    title = Column(String(120), nullable=False)
    description = Column(Text, nullable=False)
    category = Column(String(40), nullable=False)
    budget = Column(Integer, nullable=True)
    contact_method = Column(String(40), nullable=False)
    contact_value = Column(String(254), nullable=False)
    status = Column(String(6), nullable=False, default="open")
    seed_data = Column(Boolean, nullable=False, default=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=now)
    __table_args__ = (CheckConstraint("status IN ('open','closed')"),
                     CheckConstraint("budget IS NULL OR budget >= 0"))

class ChatThread(Base):
    __tablename__ = "chat_threads"
    id = Column(String(36), primary_key=True, default=uid)
    kind = Column(String(8), nullable=False)
    source_id = Column(String(36), nullable=False)
    title = Column(String(120), nullable=False)
    owner = Column(ForeignKey("users.id"), nullable=False, index=True)
    guest = Column(ForeignKey("users.id"), nullable=False, index=True)
    __table_args__ = (UniqueConstraint("kind", "source_id", "guest"),)


class ChatMessage(Base):
    __tablename__ = "chat_messages"
    id = Column(Integer, primary_key=True)
    thread = Column(ForeignKey("chat_threads.id"), nullable=False, index=True)
    sender = Column(ForeignKey("users.id"), nullable=False)
    body = Column(String(2000), nullable=False)
    created = Column(DateTime(timezone=True), nullable=False, default=now)
    seen = Column(Boolean, nullable=False, default=False)


class ChatBlock(Base):
    __tablename__ = "chat_blocks"
    owner = Column(ForeignKey("users.id"), primary_key=True)
    other = Column(ForeignKey("users.id"), primary_key=True)


class ChatReport(Base):
    __tablename__ = "chat_reports"
    thread = Column(ForeignKey("chat_threads.id"), primary_key=True)
    reporter = Column(ForeignKey("users.id"), primary_key=True)
    created = Column(DateTime(timezone=True), nullable=False, default=now)


class ModerationAction(Base):
    __tablename__ = "moderation_actions"
    id = Column(String(36), primary_key=True, default=uid)
    thread = Column(ForeignKey("chat_threads.id"), nullable=False)
    reporter = Column(ForeignKey("users.id"), nullable=False)
    reported_at = Column(DateTime(timezone=True), nullable=False)
    actor = Column(ForeignKey("users.id"), nullable=False)
    decision = Column(String(8), nullable=False)
    note = Column(String(500), nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=now)
    __table_args__ = (UniqueConstraint("thread", "reporter", "reported_at"),
                      CheckConstraint("decision IN ('resolve','dismiss')"))
