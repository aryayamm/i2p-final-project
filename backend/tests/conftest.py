import os
from pathlib import Path
import sys
import pytest
from sqlalchemy import text
from fastapi.testclient import TestClient
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ['DATABASE_URL'] = os.environ.get('TEST_DATABASE_URL', 'postgresql+psycopg2://127.0.0.1:55432/agorap2p_test')
os.environ['JWT_SECRET'] = 'test-only-secret-never-use-in-deployment-12345'
os.environ['DEV_MODE'] = 'true'
os.environ['ENVIRONMENT'] = 'local'
os.environ['FRONTEND_URL'] = 'http://localhost:3000'
from app.main import app
from app.core.db import engine, Base, SessionLocal
from app.models.entities import User
from app.core.security import hasher

@pytest.fixture(autouse=True)
def database():
    if not engine.url.database.endswith('_test'):
        raise RuntimeError('Tests require a dedicated database whose name ends with _test.')
    Base.metadata.create_all(engine)
    with engine.begin() as connection:
        connection.execute(text('TRUNCATE ' + ', '.join(Base.metadata.tables) + ' CASCADE'))
    yield

@pytest.fixture
def client():
    with TestClient(app, headers={'origin': 'http://localhost:3000'}) as client:
        yield client

@pytest.fixture
def users():
    with SessionLocal.begin() as db:
        records = []
        for name in ('seller', 'buyer', 'other', 'unverified'):
            user = User(email=name + '@nthu.edu.tw', username=name, display_name=name,
                university='NTHU', verified=name != 'unverified', password_hash=hasher.hash('demo-password-123'),
                contact_method='Instagram', contact_value='demo_' + name)
            db.add(user)
            db.flush()
            records.append({'id': user.id, 'username': name, 'email': user.email})
        return records

def login(client, name):
    response = client.post('/auth/login', json={'email': name + '@nthu.edu.tw', 'password': 'demo-password-123'})
    assert response.status_code == 200, response.text

def listing_payload(**changes):
    data = dict(title='Demo calculus textbook', description='Seed data for a used calculus textbook.', category='Books',
                condition='Good', pickup_note='Library entrance', contact_method='Instagram', contact_value='demo_seller',
                kind='negotiable', price=500, image_ids=[])
    data.update(changes)
    return data

def publish(client, **changes):
    response = client.post('/listings', json=listing_payload(**changes))
    assert response.status_code == 201, response.text
    return response.json()['id']
