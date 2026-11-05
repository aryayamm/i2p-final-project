from datetime import timedelta
from urllib.parse import urlparse, parse_qs
from sqlalchemy import select
from app.core.db import SessionLocal, database_now
from app.models.entities import EmailToken
from app.core.config import Settings
from pydantic import ValidationError
import pytest
from conftest import login, publish, listing_payload

def registration(email='new@gapp.nthu.edu.tw'):
    return dict(email=email, username='new_user', display_name='New User', password='strong-password-123')

@pytest.mark.parametrize('domain,allowed', [('nthu.edu.tw', True), ('gapp.nthu.edu.tw', True), ('nycu.edu.tw', True),
    ('cs.nycu.edu.tw', True), ('evilnthu.edu.tw', False), ('nthu.edu.tw.evil.com', False), ('gmail.com', False)])
def test_exact_domains(client, domain, allowed):
    response = client.post('/auth/register', json=registration('new@' + domain))
    assert response.status_code == (201 if allowed else 422)

def test_verification_expiry_reuse_and_unique_accounts(client):
    response = client.post('/auth/register', json=registration())
    token = parse_qs(urlparse(response.json()['dev_link']).query)['token'][0]
    assert client.post('/auth/verify', json={'token': token}).status_code == 200
    assert client.post('/auth/verify', json={'token': token}).status_code == 400
    assert client.post('/auth/register', json=registration()).status_code == 409
    response = client.post('/auth/register', json={**registration('second@nthu.edu.tw'), 'username': 'second'})
    token = parse_qs(urlparse(response.json()['dev_link']).query)['token'][0]
    with SessionLocal.begin() as db:
        for record in db.scalars(select(EmailToken).where(EmailToken.used.is_(False))):
            record.expires_at = database_now(db) - timedelta(seconds=1)
    assert 'expired' in client.post('/auth/verify', json={'token': token}).json()['detail']

def test_unverified_permissions(client, users):
    login(client, 'seller')
    item = publish(client)
    login(client, 'unverified')
    assert client.get('/listings').status_code == 200
    assert client.get('/listings/' + item + '/contact').status_code == 403
    assert client.post('/listings', json=listing_payload()).status_code == 403
    assert client.post('/listings/' + item + '/select-buyer', json={'username': 'buyer', 'price': 5}).status_code == 403
    assert client.post('/estimates', json={'title': 'Book', 'description': 'A textbook for class', 'category': 'Books', 'condition': 'Good'}).status_code == 403

def test_reset_logout_and_cookie_security(client, users):
    login(client, 'buyer')
    old_cookie = client.cookies.get('agora_session')
    response = client.post('/auth/reset-request', json={'email': 'buyer@nthu.edu.tw'})
    token = parse_qs(urlparse(response.json()['dev_link']).query)['token'][0]
    unknown = client.post('/auth/reset-request', json={'email': 'missing@nthu.edu.tw'})
    assert response.json()['message'] == unknown.json()['message']
    assert client.post('/auth/reset', json={'token': token, 'password': 'new-password-123'}).status_code == 200
    assert client.post('/auth/reset', json={'token': token, 'password': 'other-password-123'}).status_code == 400
    assert client.get('/auth/me').json()['user'] is None
    response = client.post('/auth/login', json={'email': 'buyer@nthu.edu.tw', 'password': 'new-password-123'})
    assert 'HttpOnly' in response.headers['set-cookie'] and 'SameSite=lax' in response.headers['set-cookie']
    assert client.post('/auth/logout').status_code == 200
    client.cookies.set('agora_session', old_cookie)
    assert client.get('/auth/me').json()['user'] is None

def test_origin_rate_limit_and_production_config(client):
    assert client.post('/auth/register', json=registration(), headers={'origin': 'https://evil.example'}).status_code == 403
    for _ in range(3):
        assert client.post('/auth/resend', json={'email': 'nobody@nthu.edu.tw'}).status_code == 200
    assert client.post('/auth/resend', json={'email': 'nobody@nthu.edu.tw'}).status_code == 429
    with pytest.raises(ValidationError, match='Production must not enable DEV_MODE'):
        Settings(environment='production', dev_mode=True)
