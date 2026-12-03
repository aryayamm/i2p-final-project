"""Report visibility, limited evidence and atomic staff decisions."""
import pytest
from app.core.config import settings
from app.core.db import SessionLocal
from app.models.entities import ChatMessage, ChatReport, ChatThread, ModerationAction
from conftest import login


@pytest.fixture
def report(users, monkeypatch):
    seller, buyer, staff, _ = users
    monkeypatch.setattr(settings, "admin_user_id", staff["id"])
    with SessionLocal.begin() as db:
        thread = ChatThread(kind="listing", source_id="listing-one", title="Books <sale>",
                            owner=seller["id"], guest=buyer["id"])
        db.add(thread)
        db.flush()
        for i in range(23):
            db.add(ChatMessage(thread=thread.id, sender=seller["id"], body=f"<msg-{i}>"))
        row = ChatReport(thread=thread.id, reporter=buyer["id"])
        db.add(row)
        db.flush()
        return f"/admin/reports/{thread.id}/{buyer['id']}", row.created.isoformat()


def test_queue_and_excerpt(client, report):
    path, _ = report
    login(client, "other")
    queue = client.get("/admin").text
    assert path in queue and "Books &lt;sale&gt;" in queue
    assert "@buyer reported @seller" in queue and "@nthu.edu.tw" not in queue
    body = client.get(path).text
    assert "@nthu.edu.tw" not in body and "&lt;msg-2&gt;" not in body
    assert body.index("&lt;msg-3&gt;") < body.index("&lt;msg-22&gt;")
    assert "<msg-22>" not in body and body.count("<li>") == 20
    assert client.get(path.replace("/reports/", "/reports/missing/")).status_code == 404


@pytest.mark.parametrize("role", ["guest", "buyer", "unverified", "unconfigured"])
def test_access_checked_on_every_route(client, report, role, users, monkeypatch):
    path, created = report
    if role == "unconfigured":
        monkeypatch.setattr(settings, "admin_user_id", "")
        login(client, "other")
    elif role != "guest":
        if role == "unverified":
            monkeypatch.setattr(settings, "admin_user_id", users[-1]["id"])
        login(client, role)
    responses = [client.get(url, follow_redirects=False) for url in ("/admin", "/admin/reviewed", "/admin/stats", path)]
    responses.append(client.post(path, data={"decision":"resolve", "note":"Reviewed",
                                             "reported_at":created}, follow_redirects=False))
    for response in responses:
        assert response.status_code == (303 if role == "guest" else 403)
        assert "msg-" not in response.text
    with SessionLocal() as db:
        assert db.query(ChatReport).count() == 1 and db.query(ModerationAction).count() == 0


@pytest.mark.parametrize("decision", ["resolve", "dismiss"])
def test_decision_preserves_audit_and_messages(client, report, users, decision):
    path, created = report
    login(client, "other")
    data = dict(reported_at=created, decision=decision, note="  Context reviewed.  ")
    assert client.post(path, data={**data, "note":" "}).status_code == 422
    assert client.post(path, data=data, headers={"origin":"https://other.example"}).status_code == 403
    assert client.post(path, data=data, follow_redirects=False).status_code == 303
    assert "No open reports" in client.get("/admin").text
    assert client.post(path, data=data).status_code == 409
    with SessionLocal() as db:
        action = db.query(ModerationAction).one()
        assert (action.actor, action.decision, action.note) == (users[2]["id"], decision, "Context reviewed.")
        assert action.reporter == users[1]["id"] and action.created_at
        assert db.query(ChatMessage).count() == 23


def test_staff_stats_and_review_history(client, report):
    from conftest import publish
    from app.models.entities import Transaction, User

    path, created = report
    login(client, "seller")
    listing = publish(client)
    with SessionLocal.begin() as db:
        seller = db.query(User).filter_by(username="seller").one()
        buyer = db.query(User).filter_by(username="buyer").one()
        for state in ("completed", "declined"):
            db.add(Transaction(listing_id=listing, buyer_id=buyer.id, seller_id=seller.id,
                               price=100, status=state))
    login(client, "other")
    before = client.get("/admin/stats").text
    for label, value in [("Registered users", 4), ("Verified users", 3), ("Open reports", 1),
                         ("Listings marked available", 1), ("Messages sent", 23),
                         ("Completed / all started", "50.0%")]:
        assert f"<dt>{label}</dt><dd>{value}</dd>" in before
    assert client.post(path, data=dict(reported_at=created, decision="dismiss", note="Reviewed <context>"),
                       follow_redirects=False).status_code == 303
    history = client.get("/admin/reviewed?decision=dismiss").text
    assert "Reviewed &lt;context&gt;" in history and "Reviewed by @other" in history
    assert "msg-22" not in history and "Reviewed &lt;context&gt;" not in client.get("/admin/reviewed?decision=resolve").text
    after = client.get("/admin/stats").text
    assert "<dt>Open reports</dt><dd>0</dd>" in after and "<dt>Reviewed reports</dt><dd>1</dd>" in after


def test_empty_stats(client, users, monkeypatch):
    monkeypatch.setattr(settings, "admin_user_id", users[2]["id"])
    login(client, "other")
    assert "<dt>Completed / all started</dt><dd>—</dd>" in client.get("/admin/stats").text
    assert "No reviewed reports" in client.get("/admin/reviewed").text
