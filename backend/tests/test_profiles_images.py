import io
from uuid import uuid4
from datetime import datetime, timedelta, timezone
from PIL import Image as PILImage
import pytest
from app.core.db import SessionLocal
from app.models.entities import Image
from app.core.config import settings
from conftest import login, publish, listing_payload


def photo(owner):
    identifier = str(uuid4())
    with SessionLocal.begin() as db:
        db.add(Image(id=identifier, owner_id=owner, url='https://example.com/seed.webp',
            thumbnail_url='https://example.com/seed-thumb.webp', public_id=identifier,
            asset_id=identifier, width=100, height=100, bytes=100))
    return identifier


def profile_payload(**changes):
    data = dict(display_name='Demo seller', bio='Books and campus exchanges.',
                contact_method='Instagram', contact_value='private_handle')
    return {**data, **changes}


def wanted_payload(**changes):
    data = dict(title='Wanted textbook', description='A reference copy for class.',
                category='Books', contact_method='Instagram', contact_value='private_handle')
    return {**data, **changes}


def test_profile_fields_avatar_and_privacy(client, users):
    login(client, 'seller')
    image = photo(users[0]['id'])
    response = client.put('/profile/me', json=profile_payload(avatar_image_id=image))
    assert response.status_code == 200, response.text
    public = response.json()
    assert public['bio'] == 'Books and campus exchanges.'
    assert public['avatar_thumbnail_url'].endswith('seed-thumb.webp')
    assert public['university'] == 'NTHU'
    assert 'email' not in public and 'contact_value' not in public
    assert client.get('/auth/me').json()['user']['avatar_thumbnail_url'] == public['avatar_thumbnail_url']
    assert image not in [row['id'] for row in client.get('/images').json()]
    assert client.delete('/images/' + image).status_code == 409
    listing = publish(client)
    assert client.get('/listings').json()['items'][0]['seller']['avatar_thumbnail_url'] == public['avatar_thumbnail_url']
    assert client.get('/buyers/seller').json()['avatar_thumbnail_url'] == public['avatar_thumbnail_url']
    login(client, 'buyer')
    profile = client.get('/profile/' + users[0]['id']).json()
    assert profile['bio'] == public['bio'] and 'email' not in profile and 'contact_value' not in profile
    assert profile['listings'][0]['id'] == listing
    assert client.put('/profile/me', json=profile_payload(avatar_image_id=image)).status_code == 403
    login(client, 'seller')
    replacement = photo(users[0]['id'])
    assert client.put('/profile/me', json=profile_payload(avatar_image_id=replacement)).status_code == 200
    assert image in [row['id'] for row in client.get('/images').json()]
    assert client.put('/profile/me', json=profile_payload(avatar_image_id=None)).json()['avatar_thumbnail_url'] is None


@pytest.mark.parametrize('changes', [{'bio': 'x' * 501}, {'bio': 'bad\x00text'}, {'display_name': 'x' * 81},
    {'display_name': '\x01'}, {'university': 'NYCU'}, {'email': 'someone@nycu.edu.tw'}])
def test_profile_validation(client, users, changes):
    login(client, 'seller')
    assert client.put('/profile/me', json=profile_payload(**changes)).status_code == 422


def test_wanted_images_ownership_attachment_and_detachment(client, users):
    login(client, 'seller')
    image = photo(users[0]['id'])
    stranger = photo(users[1]['id'])
    assert client.post('/forum', json=wanted_payload(image_ids=[stranger])).status_code == 403
    assert client.post('/forum', json=wanted_payload(image_ids=[image, image])).status_code == 422
    assert client.post('/forum', json=wanted_payload(image_ids=[str(uuid4()) for _ in range(9)])).status_code == 422
    post = client.post('/forum', json=wanted_payload(image_ids=[image])).json()
    assert post['images'][0]['id'] == image
    assert client.post('/listings', json=listing_payload(image_ids=[image])).status_code == 403
    assert client.put('/profile/me', json=profile_payload(avatar_image_id=image)).status_code == 403
    assert client.delete('/images/' + image).status_code == 409
    login(client, 'buyer')
    public = client.get('/forum').json()['items'][0]
    assert public['images'][0]['id'] == image
    assert 'contact_value' not in public and 'email' not in public['owner']
    assert client.put('/forum/' + post['id'], json=wanted_payload(image_ids=[])).status_code == 403
    login(client, 'unverified')
    assert client.get('/forum/' + post['id'] + '/contact').status_code == 403
    assert client.post('/forum', json=wanted_payload()).status_code == 403
    login(client, 'seller')
    changed = client.put('/forum/' + post['id'], json=wanted_payload(image_ids=[], status='closed'))
    assert changed.status_code == 200 and changed.json()['images'] == []
    assert image in [row['id'] for row in client.get('/images').json()]
    assert client.post('/listings', json=listing_payload(image_ids=[image])).status_code == 201
    assert client.post('/forum', json=wanted_payload(image_ids=[image])).status_code == 403


def test_upload_pipeline_reused_for_avatar_and_wanted(client, users, monkeypatch):
    login(client, 'seller')
    for name in ('cloudinary_cloud_name', 'cloudinary_api_key', 'cloudinary_api_secret'):
        monkeypatch.setattr(settings, name, 'test-only')
    def upload(stream, **kwargs):
        assert PILImage.open(stream).format == 'WEBP'
        identifier = str(uuid4())
        return dict(secure_url='https://example.com/seed.webp', eager=[{'secure_url': 'https://example.com/thumb.webp'}],
                    public_id=identifier, asset_id=identifier, width=100, height=100, bytes=100)
    monkeypatch.setattr('app.routers.media_ai.cloudinary.uploader.upload', upload)
    raw = io.BytesIO()
    PILImage.new('RGB', (100, 100)).save(raw, format='PNG')
    ids = []
    for _ in range(2):
        response = client.post('/images', files={'file': ('seed.png', raw.getvalue(), 'image/png')})
        assert response.status_code == 201
        ids.append(response.json()['id'])
    assert client.put('/profile/me', json=profile_payload(avatar_image_id=ids[0])).status_code == 200
    assert client.post('/forum', json=wanted_payload(image_ids=[ids[1]])).status_code == 201


def test_avatar_in_bids_and_transaction_parties(client, users):
    login(client, 'seller')
    listing = publish(client, kind='auction', minimum_increment=10, ends_at=(datetime.now(timezone.utc) + timedelta(hours=1)).isoformat())
    login(client, 'buyer')
    image = photo(users[1]['id'])
    assert client.put('/profile/me', json=profile_payload(avatar_image_id=image)).status_code == 200
    assert client.post(f'/listings/{listing}/bids', json={'amount': 500}).status_code == 201
    ranking = client.get(f'/listings/{listing}/bids').json()['ranking'][0]['bidder']
    assert ranking['avatar_thumbnail_url'] and 'email' not in ranking
    login(client, 'seller')
    negotiable = publish(client)
    tx = client.post(f'/listings/{negotiable}/select-buyer', json={'username': 'buyer', 'price': 500}).json()['id']
    detail = client.get('/transactions/' + tx).json()
    assert detail['buyer']['avatar_thumbnail_url'] == ranking['avatar_thumbnail_url']
    own = client.get('/profile/' + users[0]['id']).json()
    assert own['transactions'][0]['other_party']['id'] == users[1]['id']
    assert 'email' not in own['transactions'][0]['other_party']
    login(client, 'other')
    assert client.get('/transactions/' + tx).status_code == 403


def test_review_author_avatar_and_unverified_upload(client, users):
    login(client, 'seller')
    listing = publish(client)
    tx = client.post(f'/listings/{listing}/select-buyer', json={'username': 'buyer', 'price': 500}).json()['id']
    login(client, 'buyer')
    image = photo(users[1]['id'])
    assert client.put('/profile/me', json=profile_payload(avatar_image_id=image)).status_code == 200
    assert client.post(f'/transactions/{tx}/actions', json={'action': 'accept'}).status_code == 200
    assert client.post(f'/transactions/{tx}/actions', json={'action': 'confirm'}).status_code == 200
    login(client, 'seller')
    assert client.post(f'/transactions/{tx}/actions', json={'action': 'confirm'}).status_code == 200
    login(client, 'buyer')
    assert client.post(f'/transactions/{tx}/reviews', json={'rating': 5, 'body': 'Demo review'}).status_code == 201
    profile = client.get('/profile/' + users[0]['id']).json()
    author = profile['reviews'][0]['author']
    assert author['avatar_thumbnail_url'] and author['username'] == 'buyer' and 'email' not in author
    login(client, 'unverified')
    owned = photo(users[3]['id'])
    assert client.put('/profile/me', json=profile_payload(avatar_image_id=owned)).status_code == 403
    assert client.post('/images', files={'file': ('seed.png', b'demo', 'image/png')}).status_code == 403
