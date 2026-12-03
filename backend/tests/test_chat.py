from conftest import login, publish
from app.core.db import SessionLocal
from app.models.entities import ChatReport, Transaction, Wanted


def test_listing_chat_privacy_read_state_and_block(client, users):
    login(client, "seller")
    listing = publish(client)
    source = "/chat/listing/" + listing
    login(client, "buyer")
    assert client.get(source).json()["id"] is None
    assert client.get("/chat").json() == []
    thread = client.post(source, json={"body": "  Still available?  "}).json()["id"]
    path = "/chat/thread/" + thread
    assert client.get(source).json()["messages"][0]["body"] == "Still available?"
    login(client, "other")
    assert client.get(path).status_code == 404
    assert client.post(path, json={"body": "private?"}).status_code == 404
    assert client.post(path + "/read/999").status_code == 404
    assert client.post(path + "/report").status_code == 404
    assert client.post(source, json={"body": "Second buyer"}).json()["id"] != thread
    login(client, "seller")
    inbox = client.get("/chat").json()
    assert len(inbox) == 2 and all(row["unread"] == 1 for row in inbox)
    message = client.get(path).json()["messages"][0]
    assert client.post(path + "/read/" + str(message["id"])).is_success
    assert sum(row["unread"] for row in client.get("/chat").json()) == 1
    assert client.post(path, json={"body": "Yes"}).is_success
    assert client.post(path + "/report").is_success
    assert client.post(path + "/block").is_success
    login(client, "buyer")
    assert client.get(source).json()["blocked"]
    assert client.post(source, json={"body": "Again"}).status_code == 403
    with SessionLocal() as db:
        assert db.query(ChatReport).count() == 1
        assert db.query(Transaction).count() == 0


def test_forum_and_deal_context(client, users):
    seller, buyer = users[:2]
    with SessionLocal.begin() as db:
        post = Wanted(owner_id=seller["id"], title="Wanted book", description="A textbook", category="Books",
                      contact_method="Email", contact_value="test")
        db.add(post)
        db.flush()
        source = "/chat/forum/" + post.id
    login(client, "seller")
    listing = publish(client)
    assert client.get(source).status_code == 400
    login(client, "unverified")
    assert client.get(source).status_code == 403
    login(client, "buyer")
    assert client.post(source, json={"body":"   "}).status_code == 422
    forum = client.post(source, json={"body":"I have one"}).json()["id"]
    thread = client.post("/chat/listing/" + listing, json={"body":"Interested"}).json()["id"]
    assert forum != thread
    with SessionLocal.begin() as db:
        tx = Transaction(listing_id=listing, buyer_id=buyer["id"], seller_id=seller["id"], price=500)
        db.add(tx)
        db.flush()
        deal = "/chat/deal/" + tx.id
    login(client, "seller")
    assert client.get(deal).json()["id"] == thread
    login(client, "other")
    assert client.get(deal).status_code == 404
