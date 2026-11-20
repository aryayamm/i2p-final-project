import io
import json
import httpx
import pytest
from PIL import Image
from app.services.estimates import generate_estimate, UNAVAILABLE
from app.schemas.inputs import ItemDetails, EstimateResult
from app.core.config import settings
from app.routers.media_ai import compress_image
from fastapi import HTTPException
from conftest import login
DETAILS = dict(title='Demo desk', description='A used wooden study desk.', category='Furniture', condition='Good')

@pytest.mark.parametrize('answer', [dict(low=200, high=400, explanation='Wear affects value.'),
    dict(low=500, high=200, explanation='Invalid'), dict(low=-1, high=200, explanation='Invalid'),
    dict(low=20.5, high=200, explanation='Invalid'), dict(low=20, high=200, explanation='')])
def test_gemini_range_validation(monkeypatch, answer):
    monkeypatch.setattr(settings, 'gemini_api_key', 'test-key')
    def response(*args, **kwargs):
        payload = kwargs['json']
        assert set(json.loads(payload['contents'][0]['parts'][0]['text'])) == {'title', 'description', 'category', 'condition'}
        assert payload['generationConfig']['responseMimeType'] == 'application/json'
        return httpx.Response(200, request=httpx.Request('POST', 'https://example.com'),
            json={'candidates': [{'content': {'parts': [{'text': json.dumps({**answer, 'confidence': 'medium', 'factors': ['Condition']})}]}}]})
    monkeypatch.setattr('app.services.estimates.httpx.post', response)
    if answer['low'] == 200:
        assert generate_estimate(ItemDetails(**DETAILS)).high == 400
    else:
        with pytest.raises(HTTPException, match=UNAVAILABLE):
            generate_estimate(ItemDetails(**DETAILS))

def test_ai_failure_cache_and_no_invented_price(client, users, monkeypatch):
    login(client, 'seller')
    monkeypatch.setattr(settings, 'gemini_api_key', '')
    response = client.post('/estimates', json=DETAILS)
    assert response.status_code == 503 and response.json()['detail'] == UNAVAILABLE
    calls = []
    def generate(data):
        calls.append(data)
        return EstimateResult(confidence="medium", factors=["Condition"], low=200, high=400, explanation='General estimate only.')
    monkeypatch.setattr('app.routers.media_ai.generate_estimate', generate)
    first = client.post('/estimates', json=DETAILS).json()
    assert client.post('/estimates', json=DETAILS).json()['id'] == first['id'] and len(calls) == 1
    assert client.post('/estimates', json={**DETAILS, 'title': 'Another desk'}).json()['id'] != first['id']

def test_gemini_network_failure(monkeypatch):
    monkeypatch.setattr(settings, 'gemini_api_key', 'test-key')
    def fail(*args, **kwargs):
        raise httpx.ConnectError('offline')
    monkeypatch.setattr('app.services.estimates.httpx.post', fail)
    with pytest.raises(HTTPException, match=UNAVAILABLE):
        generate_estimate(ItemDetails(**DETAILS))

def test_image_compression_and_invalid_upload(client, users):
    raw = io.BytesIO()
    Image.new('RGB', (2000, 1000)).save(raw, format='PNG')
    image = Image.open(compress_image(raw.getvalue()))
    assert image.size == (1600, 800) and image.format == 'WEBP'
    login(client, 'seller')
    assert client.post('/images', files={'file': ('x.png', b'not an image', 'image/png')}).status_code == 422
    assert client.post('/images', files={'file': ('x.svg', b'<svg/>', 'image/svg+xml')}).status_code == 422


def test_snapshot_privacy_staleness_and_reference_cache(client, users, monkeypatch):
    from app.core.db import SessionLocal
    from app.models.entities import Listing
    from conftest import listing_payload
    calls = []
    def generate(data):
        calls.append(data.reference_price)
        return EstimateResult(low=100, high=200, confidence="high", factors=["Model"], explanation="Used price.")
    monkeypatch.setattr("app.routers.media_ai.generate_estimate", generate)
    login(client, "seller")
    details = {**DETAILS, "title": "DDR5 RAM kit"}
    data = listing_payload(**details)
    item = client.post("/listings", json=data).json()["id"]
    url = "/listings/" + item
    request = {**details, "listing_id": item}
    initial = client.post("/estimates", json=request).json()
    assert initial["volatile"] and initial["confidence"] == "low"
    reference = {**request, "reference_price": 150, "reference_note": "same model"}
    anchored = client.post("/estimates", json=reference).json()
    assert not anchored["volatile"] and anchored["id"] != initial["id"]
    assert client.post("/estimates", json=reference).json()["id"] == anchored["id"]
    assert client.post("/estimates", json={**reference, "reference_note": "used"}).json()["id"] != anchored["id"]
    assert calls == [None, 150, 150]
    data["estimate_id"] = anchored["id"]
    assert client.put(url, json=data).json()["estimate"] is None
    assert client.put(url, json={**data, "show_estimate": True}).json()["estimate"]["id"] == anchored["id"]
    login(client, "buyer")
    assert client.get(url).json()["estimate"]["id"] == anchored["id"]
    assert client.post("/estimates", json=reference).status_code == 403
    assert client.delete(url + "/estimate").status_code == 403
    with SessionLocal.begin() as db:
        db.get(Listing, item).description += " Changed condition."
    assert client.get(url).json()["estimate"] is None
    login(client, "seller")
    assert client.delete(url + "/estimate").status_code == 200


def test_estimate_input_limits_and_categories(client, users):
    from conftest import listing_payload
    login(client, "seller")
    for invalid in ({"reference_price": -1}, {"reference_price": 0.5},
                    {"reference_price": 100000001}, {"reference_note": "x" * 101}):
        assert client.post("/estimates", json={**DETAILS, **invalid}).status_code == 422
    assert client.post("/estimates", json={**DETAILS, "reference_note": "Contact: private@example.com"}).status_code == 422
    categories = client.get("/config").json()["categories"]
    assert len(categories) == 16 and categories[-1] == "Other"
    for category in categories:
        assert client.post("/listings", json=listing_payload(category=category)).status_code == 201
    assert client.post("/listings", json=listing_payload(category="Invalid")).status_code == 422
