"""Purchase request permissions, lifecycle and concurrency on disposable PostgreSQL."""
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from fastapi.testclient import TestClient

from app.core.db import SessionLocal
from app.main import app
from app.models.entities import PurchaseRequest, User
from conftest import login, publish
from test_market import auction


def create_listing(client):
    login(client, "seller")
    return "/listings/" + publish(client)


def test_request_privacy_and_search(client, users):
    item = create_listing(client)
    queue = item + "/requests"
    assert client.post(queue).status_code == 403
    auction_queue = "/listings/" + auction(client) + "/requests"
    login(client, "unverified")
    assert client.post(queue).status_code == 403
    login(client, "buyer")
    assert client.post(auction_queue).status_code == 409
    assert client.get(item).json()["deal_guidance"]["message"] == "Press Request to buy."
    request = client.post(queue).json()
    assert client.post(queue).status_code == 409
    assert client.get(queue).status_code == 403
    assert client.get(queue + "/me").json()["id"] == request["id"]
    assert client.delete(queue + "/me").json()["status"] == "withdrawn"
    login(client, "seller")
    assert client.get(queue).json() == []
    assert client.post(item + "/select-buyer", json={"request_id": request["id"], "price": 1}).status_code == 404
    login(client, "buyer")
    assert client.post(queue).json()["id"] == request["id"]
    assert client.get("/me/deals").json()["groups"]["in_progress"][0]["waiting_on"] == "seller"
    login(client, "other")
    assert client.get(queue).status_code == 403
    assert client.get(queue + "/me").status_code == 404
    assert client.delete(queue + "/me").status_code == 404
    with SessionLocal.begin() as db:
        db.get(User, users[2]["id"]).contact_value = ""
        db.get(User, users[1]["id"]).display_name = "Campus Reader"
    blocked = client.post(queue)
    assert blocked.status_code == 400 and blocked.json()["detail"]["requires_profile_contact"]
    login(client, "seller")
    assert client.get("/me/actions").json()["items"][0]["type"] == "select_buyer"
    for q in ("BUY", "rEaDeR"):
        response = client.get(queue, params={"q": q})
        row, = response.json()
        assert row["buyer"]["username"] == "buyer" and row["contact_value"] == "demo_buyer"
        assert "email" not in row["buyer"] and "@nthu.edu.tw" not in response.text
    assert client.get(queue, params={"q": "missing"}).json() == []


@pytest.mark.parametrize("ending", ["decline", "cancel", "complete"])
def test_request_transaction_lifecycle(client, users, ending):
    item = create_listing(client)
    queue = item + "/requests"
    login(client, "other")
    assert client.post(queue).status_code == 201
    login(client, "buyer")
    request = client.post(queue).json()
    login(client, "seller")
    selector = {"request_id": request["id"]} if ending != "cancel" else {"username": "buyer"}
    tx = "/transactions/" + client.post(item + "/select-buyer", json={**selector, "price": 287}).json()["id"]
    assert client.get(tx).json()["price"] == 287
    assert [r["buyer"]["username"] for r in client.get(queue).json()] == ["other"]
    login(client, "buyer")
    assert client.get(queue + "/me").json()["status"] == "selected"
    assert client.post(queue).status_code == 409
    if ending == "complete":
        for action in ("accept", "confirm"):
            assert client.post(tx + "/actions", json={"action": action}).status_code == 200
        login(client, "seller")
        assert client.post(tx + "/actions", json={"action": "confirm"}).status_code == 200
    else:
        assert client.post(tx + "/actions", json={"action": ending}).status_code == 200
        assert client.get(queue + "/me").json()["status"] == "withdrawn"
    login(client, "other")
    assert client.get(queue + "/me").json()["status"] == ("closed" if ending == "complete" else "pending")
    if ending != "complete":
        login(client, "seller")
        assert client.post(item + "/close").status_code == 200
        login(client, "other")
        assert client.get(queue + "/me").json()["status"] == "closed"


def test_cap_and_rate(client, users):
    item = create_listing(client)
    with SessionLocal.begin() as db:
        for i in range(50):
            user = User(username=f"member{i}", email=f"{i}@nthu.edu.tw", university="NTHU",
                        display_name="Member", password_hash="unused", verified=True)
            db.add(user)
            db.flush()
            db.add(PurchaseRequest(listing_id=item.split("/")[-1], buyer_id=user.id))
    login(client, "buyer")
    for _ in range(20):
        response = client.post(item + "/requests")
        assert response.status_code == 409 and "50" in response.text
    assert client.post(item + "/requests").status_code == 429


def race(client, path, payloads):
    barrier = Barrier(2)
    cookie = client.cookies.get("agora_session")
    def post(payload):
        with TestClient(app, headers={"origin": "http://localhost:3000"}) as session:
            session.cookies.set("agora_session", cookie)
            barrier.wait(timeout=10)
            return session.post(path, json=payload).status_code
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(post, payloads)) == [201, 409]


def test_concurrent_requests_and_selection(client, users):
    item = create_listing(client)
    login(client, "buyer")
    race(client, item + "/requests", [None, None])
    login(client, "other")
    assert client.post(item + "/requests").status_code == 201
    login(client, "seller")
    records = client.get(item + "/requests").json()
    race(client, item + "/select-buyer", [{"request_id": r["id"], "price": 300} for r in records])
    assert len(client.get(item + "/requests").json()) == 1
