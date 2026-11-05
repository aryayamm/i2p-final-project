from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from threading import Barrier
from fastapi.testclient import TestClient
import pytest
from app.main import app
from app.core.db import SessionLocal, database_now
from app.models.entities import Listing, Image
from conftest import login, publish, listing_payload

def auction(client):
    return publish(client, kind='auction', minimum_increment=50,
                   ends_at=(datetime.now(timezone.utc) + timedelta(hours=1)).isoformat())

def expire(identifier):
    with SessionLocal.begin() as db:
        db.get(Listing, identifier).ends_at = database_now(db) - timedelta(seconds=1)

def test_bids_permissions_terms_history_and_expiry(client, users):
    login(client, 'seller')
    item = auction(client)
    assert client.post(f'/listings/{item}/bids', json={'amount': 500}).status_code == 403
    login(client, 'buyer')
    for amount in (499, 500.5):
        assert client.post(f'/listings/{item}/bids', json={'amount': amount}).status_code == 422
    assert client.post(f'/listings/{item}/bids', json={'amount': 500}).status_code == 201
    assert client.post(f'/listings/{item}/bids', json={'amount': 549}).status_code == 422
    assert client.post(f'/listings/{item}/bids', json={'amount': 550}).status_code == 201
    ranking = client.get(f'/listings/{item}/bids').json()
    assert len(ranking['history']) == 2 and len(ranking['ranking']) == 1
    assert ranking['ranking'][0]['amount'] == 550
    assert 'email' not in ranking['ranking'][0]['bidder'] and 'contact_value' not in ranking['ranking'][0]['bidder']
    login(client, 'seller')
    assert client.put('/listings/' + item, json=listing_payload()).status_code == 409
    assert client.delete('/listings/' + item).status_code == 409
    assert client.post(f'/listings/{item}/close').status_code == 409
    assert client.post(f'/listings/{item}/select-buyer', json={'username': 'buyer'}).status_code == 409
    expire(item)
    assert client.get('/listings/' + item).json()['status'] == 'awaiting_selection'
    assert client.post(f'/listings/{item}/select-buyer', json={'username': 'other'}).status_code == 422
    response = client.post(f'/listings/{item}/select-buyer', json={'username': 'buyer', 'price': 1})
    assert response.status_code == 201
    transaction = client.get('/transactions/' + response.json()['id']).json()
    assert transaction['price'] == 550
    login(client, 'buyer')
    assert client.post(f'/listings/{item}/bids', json={'amount': 1000}).status_code == 409
    tx = transaction['id']
    assert client.post(f'/transactions/{tx}/actions', json={'action': 'decline'}).status_code == 200
    assert client.get('/listings/' + item).json()['status'] == 'awaiting_selection'
    login(client, 'seller')
    assert client.post(f'/listings/{item}/close').status_code == 200

def test_concurrent_bids_use_postgres_row_lock(client, users):
    login(client, 'seller')
    item = auction(client)
    barrier = Barrier(2)
    def bid_as(name):
        with TestClient(app, headers={'origin': 'http://localhost:3000'}) as other:
            login(other, name)
            barrier.wait(timeout=10)
            return other.post(f'/listings/{item}/bids', json={'amount': 500}).status_code
    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(bid_as, name) for name in ('buyer', 'other')]
        assert sorted(f.result(timeout=20) for f in futures) == [201, 422]
    assert len(client.get(f'/listings/{item}/bids').json()['history']) == 1

def test_no_bid_auction_and_price_search(client, users):
    login(client, 'seller')
    item = auction(client)
    login(client, 'buyer')
    client.post(f'/listings/{item}/bids', json={'amount': 900})
    assert client.get('/listings?minimum=850&maximum=950').json()['total'] == 1
    assert client.get('/listings?maximum=500').json()['total'] == 0
    login(client, 'seller')
    empty = auction(client)
    expire(empty)
    assert client.get('/listings/' + empty).json()['status'] == 'ended_without_bids'
    assert client.get('/listings?q=nonexistent').json()['total'] == 0

def test_listing_ownership_and_image_ownership(client, users):
    login(client, 'seller')
    item = publish(client)
    with SessionLocal.begin() as db:
        image = Image(owner_id=users[1]['id'], url='https://example.com/a.webp', thumbnail_url='https://example.com/a.webp',
                      public_id='test', asset_id='test', width=10, height=10, bytes=100)
        db.add(image)
        db.flush()
        image_id = image.id
    assert client.put('/listings/' + item, json=listing_payload(image_ids=[image_id])).status_code == 403
    login(client, 'other')
    assert client.put('/listings/' + item, json=listing_payload()).status_code == 403
    assert client.post(f'/listings/{item}/close').status_code == 403
    assert client.delete('/listings/' + item).status_code == 403
    public = client.get('/listings/' + item).json()
    assert 'contact_value' not in public and 'email' not in public['seller']

@pytest.mark.parametrize('ending', ['decline', 'cancel'])
def test_transaction_reservation_release_and_history(client, users, ending):
    login(client, 'seller')
    item = publish(client)
    tx = client.post(f'/listings/{item}/select-buyer', json={'username': 'buyer', 'price': 400}).json()['id']
    assert client.post(f'/listings/{item}/select-buyer', json={'username': 'other', 'price': 300}).status_code == 409
    assert client.put('/listings/' + item, json=listing_payload()).status_code == 409
    assert client.post(f'/transactions/{tx}/actions', json={'action': 'accept'}).status_code == 403
    login(client, 'buyer')
    assert client.post(f'/transactions/{tx}/actions', json={'action': ending}).status_code == 200
    assert client.post(f'/transactions/{tx}/reviews', json={'rating': 5}).status_code == 409
    assert client.get('/listings/' + item).json()['status'] == 'available'
    login(client, 'seller')
    assert client.delete('/listings/' + item).status_code == 409
    assert client.post(f'/listings/{item}/select-buyer', json={'username': 'other', 'price': 300}).status_code == 201

def test_completion_reviews_and_private_access(client, users):
    login(client, 'seller')
    item = publish(client)
    tx = client.post(f'/listings/{item}/select-buyer', json={'username': 'buyer', 'price': 400}).json()['id']
    login(client, 'other')
    assert client.get('/transactions/' + tx).status_code == 403
    assert client.post(f'/transactions/{tx}/actions', json={'action': 'cancel'}).status_code == 403
    login(client, 'buyer')
    assert client.post(f'/transactions/{tx}/actions', json={'action': 'confirm'}).status_code == 409
    assert client.post(f'/transactions/{tx}/actions', json={'action': 'accept'}).status_code == 200
    assert client.post(f'/transactions/{tx}/actions', json={'action': 'confirm'}).status_code == 200
    assert client.post(f'/transactions/{tx}/actions', json={'action': 'confirm'}).status_code == 409
    assert client.post(f'/transactions/{tx}/reviews', json={'rating': 5}).status_code == 409
    login(client, 'seller')
    assert client.post(f'/transactions/{tx}/actions', json={'action': 'confirm'}).status_code == 200
    assert client.get('/listings/' + item).json()['status'] == 'sold'
    assert client.post(f'/transactions/{tx}/reviews', json={'rating': 5, 'body': 'On time.'}).status_code == 201
    assert client.post(f'/transactions/{tx}/reviews', json={'rating': 5}).status_code == 409
    assert client.post(f'/transactions/{tx}/actions', json={'action': 'cancel'}).status_code == 409
    login(client, 'buyer')
    assert client.post(f'/transactions/{tx}/reviews', json={'rating': 4}).status_code == 201
    seller = client.get('/profile/' + users[0]['id']).json()
    assert seller['completed_sold'] == 1 and seller['ratings']['seller'] == {'average': 4.0, 'count': 1}

def test_wanted_lifecycle(client, users):
    data = dict(title='Wanted desk lamp', description='Looking for a working reading lamp.', category='Other', budget=200,
                contact_method='Instagram', contact_value='demo_buyer')
    login(client, 'unverified')
    assert client.post('/forum', json=data).status_code == 403
    login(client, 'buyer')
    post = client.post('/forum', json=data).json()['id']
    assert client.get('/forum?q=lamp').json()['total'] == 1
    login(client, 'other')
    assert client.put('/forum/' + post, json=data).status_code == 403
    login(client, 'buyer')
    assert client.put('/forum/' + post, json={**data, 'status': 'closed'}).status_code == 200
    assert client.get('/forum').json()['total'] == 0
    assert len(client.get('/profile/' + users[1]['id']).json()['wanted_posts']) == 1
    client.post('/auth/logout')
    assert client.get('/forum/' + post + '/contact').status_code == 401

def test_concurrent_selection_reserves_once(client, users):
    login(client, 'seller')
    item = publish(client)
    barrier = Barrier(2)
    cookie = client.cookies.get('agora_session')
    def select_as(username):
        with TestClient(app, headers={'origin': 'http://localhost:3000'}) as other:
            other.cookies.set('agora_session', cookie)
            barrier.wait(timeout=10)
            return other.post(f'/listings/{item}/select-buyer', json={'username': username, 'price': 300}).status_code
    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(select_as, username) for username in ('buyer', 'other')]
        assert sorted(f.result(timeout=20) for f in futures) == [201, 409]


def test_deadline_checked_after_lock_wait(client, users):
    import time
    from sqlalchemy import select
    login(client, 'seller')
    item = auction(client)
    login(client, 'buyer')
    cookie = client.cookies.get('agora_session')
    with SessionLocal.begin() as db:
        db.get(Listing, item).ends_at = database_now(db) + timedelta(seconds=1)
    lock = SessionLocal()
    lock.scalar(select(Listing).where(Listing.id == item).with_for_update())
    def bid_waiting():
        with TestClient(app, headers={'origin': 'http://localhost:3000'}) as other:
            other.cookies.set('agora_session', cookie)
            return other.post(f'/listings/{item}/bids', json={'amount': 500}).status_code
    with ThreadPoolExecutor(max_workers=1) as pool:
        future = pool.submit(bid_waiting)
        time.sleep(1.2)
        lock.commit()
        lock.close()
        assert future.result(timeout=10) == 409
