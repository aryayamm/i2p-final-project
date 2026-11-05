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
            json={'candidates': [{'content': {'parts': [{'text': json.dumps(answer)}]}}]})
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
        return EstimateResult(low=200, high=400, explanation='General estimate only.')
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
