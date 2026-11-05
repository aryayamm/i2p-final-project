"""Insert clearly labeled classroom data. Never run against real-user production data."""
from datetime import timedelta
from sqlalchemy import select
from app.core.config import settings
from app.core.db import SessionLocal, database_now
from app.core.security import hasher
from app.models.entities import User, Listing, Wanted


def seed():
    if not settings.dev_mode or settings.environment == "production":
        raise SystemExit("Seed data requires local/isolated DEV_MODE. Production seeding is forbidden.")
    with SessionLocal.begin() as db:
        if db.scalar(select(User).where(User.username == "demo_seller")):
            print("Seed users already exist; nothing changed.")
            return
        seller = User(email="demo_seller@nthu.edu.tw", username="demo_seller", display_name="Demo seller (seed data)",
            university="NTHU", verified=True, password_hash=hasher.hash("Classroom-demo-123"),
            contact_method="Demo contact", contact_value="Seed data: arrange with your classroom partner", seed_data=True)
        buyer = User(email="demo_buyer@nycu.edu.tw", username="demo_buyer", display_name="Demo buyer (seed data)",
            university="NYCU", verified=True, password_hash=hasher.hash("Classroom-demo-123"),
            contact_method="Demo contact", contact_value="Seed data: arrange with your classroom partner", seed_data=True)
        db.add_all([seller, buyer])
        db.flush()
        for title, category, price, kind in [
            ("Calculus textbook", "Books", 350, "negotiable"),
            ("Adjustable desk lamp", "Electronics", 200, "auction"),
            ("Study chair", "Furniture", 600, "negotiable"),
            ("Badminton racket", "Sports", 450, "negotiable"),
        ]:
            db.add(Listing(seller_id=seller.id, title=title + " (seed data)",
                description="Seed data for classroom testing. This item is not offered for a real sale.",
                category=category, condition="Good", pickup_note="Seed data: campus library entrance",
                contact_method=seller.contact_method, contact_value=seller.contact_value,
                kind=kind, price=price, minimum_increment=50 if kind == "auction" else None,
                ends_at=database_now(db) + timedelta(days=1) if kind == "auction" else None, seed_data=True))
        db.add(Wanted(owner_id=buyer.id, title="Python textbook (seed data)",
            description="Seed data: looking for a beginner Python textbook for classroom practice.", category="Books", budget=300,
            contact_method=buyer.contact_method, contact_value=buyer.contact_value, seed_data=True))
    print("Created labeled seed data. Accounts: demo_seller@nthu.edu.tw / demo_buyer@nycu.edu.tw")
    print("Local demo password for both: Classroom-demo-123")


if __name__ == "__main__":
    seed()
