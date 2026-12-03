"""Activity reports use local calendar days and export aggregate numbers only."""
import csv
from datetime import datetime, timedelta, timezone
from io import StringIO

from app.core.config import settings
from app.core.db import SessionLocal
from app.models.entities import User
from app.services.activity import daily_activity
from conftest import login


def test_local_midnight_and_window_edges(users, monkeypatch):
    # Dec 3, 00:15 in Taipei. The 7-day window starts Nov 27, 00:00 Taipei.
    now = datetime(2026, 12, 2, 16, 15, tzinfo=timezone.utc)
    monkeypatch.setattr("app.services.activity.database_now", lambda db: now)
    first = now.replace(minute=0) - timedelta(days=6)
    with SessionLocal.begin() as db:
        moments = (first - timedelta(seconds=1), first, now - timedelta(minutes=16), now)
        for fixture, moment in zip(users, moments):
            db.get(User, fixture["id"]).created_at = moment
        rows = daily_activity(db, 7)
    assert len(rows) == 7
    assert [counts["Signups"] for counts in rows.values()] == [1, 0, 0, 0, 0, 1, 1]


def test_activity_page_and_csv(client, users, monkeypatch):
    monkeypatch.setattr(settings, "admin_user_id", users[2]["id"])
    for url in ("/admin/activity", "/admin/activity.csv"):
        assert client.get(url, follow_redirects=False).status_code == 303
    login(client, "buyer")
    for url in ("/admin/activity", "/admin/activity.csv"):
        assert client.get(url).status_code == 403
    login(client, "other")
    for days in (7, 30):
        page = client.get(f"/admin/activity?period={days}")
        assert page.status_code == 200 and "<dt>Signups</dt><dd>4</dd>" in page.text
        response = client.get(f"/admin/activity.csv?period={days}")
        assert response.headers["content-disposition"].startswith("attachment;")
        rows = list(csv.DictReader(StringIO(response.text)))
        assert len(rows) == days and sum(int(row["Signups"]) for row in rows) == 4
        assert list(rows[0]) == ["Date (Taipei)", "Signups", "Listings posted", "Deals started",
                                 "Messages sent", "Reports reviewed"]
        assert all(int(row["Deals started"]) == 0 for row in rows)
    assert client.get("/admin/activity.csv?period=36500").status_code == 422
