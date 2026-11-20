from conftest import login, publish


def test_deal_guidance_and_actions(client, users):
    assert client.get('/me/actions').status_code == 401
    login(client, 'unverified')
    assert client.get('/me/deals').status_code == 403
    login(client, 'seller')
    item = publish(client)
    tx = client.post(f'/listings/{item}/select-buyer', json={'username': 'buyer', 'price': 400}).json()['id']
    assert client.get(f'/transactions/{tx}').json()['waiting_on'] == 'buyer'
    assert len(client.get('/me/deals').json()['groups']['in_progress']) == 1
    login(client, 'other')
    assert client.get('/me/actions').json()['count'] == 0
    assert all(not rows for rows in client.get('/me/deals').json()['groups'].values())
    login(client, 'buyer')
    assert client.get('/me/actions').json()['items'][0]['type'] == 'accept'
    assert client.get(f'/transactions/{tx}').json()['next_action']['target'] == 'accept-deal'
    client.post(f'/transactions/{tx}/actions', json={'action': 'accept'})
    assert client.get('/me/actions').json()['items'][0]['type'] == 'complete'
    client.post(f'/transactions/{tx}/actions', json={'action': 'confirm'})
    assert client.get('/me/actions').json()['count'] == 0
    assert client.get(f'/transactions/{tx}').json()['waiting_on'] == 'seller'
    login(client, 'seller')
    client.post(f'/transactions/{tx}/actions', json={'action': 'confirm'})
    assert client.get('/me/actions').json()['items'][0]['type'] == 'review'
    client.post(f'/transactions/{tx}/reviews', json={'rating': 5})
    assert client.get('/me/actions').json()['count'] == 0
    assert len(client.get('/me/deals').json()['groups']['done']) == 1


def test_ended_auction_actions(client, users):
    from datetime import timedelta
    from app.core.db import SessionLocal, database_now
    from app.models.entities import Listing
    from test_market import auction, expire
    login(client, 'seller')
    item = auction(client)
    empty = auction(client)
    login(client, 'buyer')
    assert client.post(f'/listings/{item}/bids', json={'amount': 500}).status_code == 201
    expire(item)
    expire(empty)
    assert client.get('/me/actions').json()['count'] == 0
    login(client, 'seller')
    actions = client.get('/me/actions').json()
    assert actions['count'] == 1
    assert actions['items'][0]['link'] == f'/listings/{item}'
    assert actions['items'][0]['transaction_id'] is None
    assert len(client.get('/me/deals').json()['groups']['action_needed']) == 1
    tx = client.post(f'/listings/{item}/select-buyer', json={'username': 'buyer'}).json()['id']
    assert client.get('/me/actions').json()['count'] == 0
    login(client, 'buyer')
    client.post(f'/transactions/{tx}/actions', json={'action': 'decline'})
    detail = client.get(f'/transactions/{tx}').json()
    assert detail['waiting_on'] is None
    assert detail['next_action']['button'] is None
    assert not any(step['state'] == 'current' for step in detail['timeline'])


def test_cancelled_deal_guidance_for_both_parties(client, users):
    login(client, "seller")
    item = publish(client)
    tx = client.post(f"/listings/{item}/select-buyer", json={"username": "buyer", "price": 100}).json()["id"]
    login(client, "buyer")
    client.post(f"/transactions/{tx}/actions", json={"action": "accept"})
    login(client, "seller")
    client.post(f"/transactions/{tx}/actions", json={"action": "confirm"})
    detail = client.get(f"/transactions/{tx}").json()
    assert detail["waiting_on"] == "buyer" and detail["next_action"]["button"] is None
    login(client, "buyer")
    assert client.get(f"/transactions/{tx}").json()["next_action"]["button"] == "Mark as completed"
    client.post(f"/transactions/{tx}/actions", json={"action": "cancel"})
    for role in ("buyer", "seller"):
        login(client, role)
        detail = client.get(f"/transactions/{tx}").json()
        assert detail["waiting_on"] is None and detail["next_action"]["button"] is None
        assert detail["current_step"] == "Cancelled"
        assert client.get("/me/deals").json()["groups"]["done"][0]["id"] == tx
        assert client.get("/me/actions").json()["count"] == 0
