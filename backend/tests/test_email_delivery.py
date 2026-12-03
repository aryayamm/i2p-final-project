"""Exercise real email-provider payloads without sending messages."""
import httpx
import pytest
from fastapi import HTTPException
from sqlalchemy import select
from app.core.db import SessionLocal
from app.models.entities import User
from app.services import email

@pytest.mark.parametrize("provider", ["resend", "brevo"])
def test_verification_provider_payload(users, monkeypatch, provider):
    monkeypatch.setattr(email.settings, "dev_mode", False)
    monkeypatch.setattr(email.settings, "email_provider", provider)
    monkeypatch.setattr(email.settings, "email_api_key", "test-key")
    monkeypatch.setattr(email.settings, "email_from", "sender@example.com")
    calls = []
    def post(url, **kwargs):
        calls.append((url, kwargs))
        return httpx.Response(201, request=httpx.Request("POST", url))
    monkeypatch.setattr(email.httpx, "post", post)
    with SessionLocal.begin() as db:
        user = db.scalar(select(User).where(User.username == "unverified"))
        assert email.issue_link(db, user, "verify") is None
    assert len(calls) == 1
    url, options = calls[0]
    payload = options["json"]
    if provider == "brevo":
        assert url == "https://api.brevo.com/v3/smtp/email"
        assert payload["to"] == [{"email": "unverified@nthu.edu.tw"}]
        content = payload["htmlContent"]
        assert options["headers"]["api-key"] == "test-key"
    else:
        assert url == "https://api.resend.com/emails"
        assert payload["to"] == ["unverified@nthu.edu.tw"]
        content = payload["html"]
        assert options["headers"]["Authorization"] == "Bearer test-key"
    assert "/verify-email?token=" in content
    assert "Verify my email" in content
    assert "60 minutes" in content


def test_delivery_failure_is_reported(users, monkeypatch):
    monkeypatch.setattr(email.settings, "dev_mode", False)
    monkeypatch.setattr(email.settings, "email_api_key", "test-key")
    monkeypatch.setattr(email.settings, "email_from", "sender@example.com")
    def post(url, **kwargs):
        return httpx.Response(503, request=httpx.Request("POST", url))
    monkeypatch.setattr(email.httpx, "post", post)
    with SessionLocal.begin() as db:
        user = db.scalar(select(User).where(User.username == "unverified"))
        with pytest.raises(HTTPException) as error:
            email.issue_link(db, user, "verify")
        assert error.value.status_code == 503
        assert "could not be sent" in error.value.detail
