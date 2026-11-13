"""Payment provider abstraction. The booking flow depends only on PaymentProvider."""
import hashlib
import hmac
import json
import uuid
from dataclasses import dataclass
from typing import Optional, Protocol

from ..config import settings


@dataclass
class Checkout:
    provider_ref: str
    checkout_url: str


@dataclass
class WebhookEventData:
    event_id: str
    provider_ref: str
    status: str  # "paid" | "failed"
    amount_pkr: Optional[int] = None


class PaymentProvider(Protocol):
    name: str

    def create_checkout(self, booking_id: str, amount_pkr: int) -> Checkout: ...
    def verify_webhook(self, body: bytes, headers: dict) -> WebhookEventData: ...
    def refund(self, provider_ref: str, amount_pkr: int) -> bool: ...


class InvalidSignature(Exception):
    pass


def sign(body: bytes, secret: str) -> str:
    return hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()


class MockProvider:
    """Local/dev provider. Webhook = JSON body signed with HMAC-SHA256 in X-Signature."""
    name = "mock"

    def create_checkout(self, booking_id, amount_pkr):
        ref = f"mock_{uuid.uuid4().hex}"
        return Checkout(ref, f"{settings.public_base_url}/mock-checkout/{ref}")

    def verify_webhook(self, body, headers):
        sig = headers.get("x-signature", "")
        if not hmac.compare_digest(sig, sign(body, settings.webhook_secret)):
            raise InvalidSignature()
        d = json.loads(body)
        return WebhookEventData(d["event_id"], d["provider_ref"], d["status"], d.get("amount_pkr"))

    def refund(self, provider_ref, amount_pkr):
        return True


class SafepayProvider:
    """SKELETON: needs Safepay sandbox credentials + their API docs to complete.
    Signature scheme, payload fields and endpoints below are NOT yet verified."""
    name = "safepay"

    def create_checkout(self, booking_id, amount_pkr):
        raise NotImplementedError("Safepay checkout not implemented; needs sandbox credentials")

    def verify_webhook(self, body, headers):
        raise NotImplementedError("Safepay webhook verification not implemented")

    def refund(self, provider_ref, amount_pkr):
        raise NotImplementedError("Safepay refunds not implemented")


def get_provider() -> PaymentProvider:
    return SafepayProvider() if settings.payment_provider == "safepay" else MockProvider()
