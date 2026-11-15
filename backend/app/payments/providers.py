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

    def create_checkout(self, booking_id: str, amount_pkr: int, method: Optional[str] = None) -> Checkout: ...
    def verify_webhook(self, body: bytes, headers: dict) -> WebhookEventData: ...
    def refund(self, provider_ref: str, amount_pkr: int) -> bool: ...


class InvalidSignature(Exception):
    pass


def sign(body: bytes, secret: str) -> str:
    return hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()


class MockProvider:
    """Local/dev provider. Webhook = JSON body signed with HMAC-SHA256 in X-Signature."""
    name = "mock"

    def create_checkout(self, booking_id, amount_pkr, method=None):
        ref = f"mock_{uuid.uuid4().hex}"
        q = f"?m={method}" if method else ""
        return Checkout(ref, f"{settings.public_base_url}/mock-checkout/{ref}{q}")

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

    def create_checkout(self, booking_id, amount_pkr, method=None):
        raise NotImplementedError("Safepay checkout not implemented; needs sandbox credentials")

    def verify_webhook(self, body, headers):
        raise NotImplementedError("Safepay webhook verification not implemented")

    def refund(self, provider_ref, amount_pkr):
        raise NotImplementedError("Safepay refunds not implemented")


# What the fan sees. Which ones are on is the PAYMENT_METHODS setting; which gateway handles them is the provider.
METHODS = {
    "card": {"label": "Debit or credit card", "hint": "Visa, Mastercard, PayPak", "field": "card"},
    "jazzcash": {"label": "JazzCash", "hint": "Pay from your JazzCash wallet", "field": "mobile"},
    "easypaisa": {"label": "Easypaisa", "hint": "Pay from your Easypaisa wallet", "field": "mobile"},
    "raast": {"label": "Raast QR", "hint": "Scan with any bank or wallet app", "field": "qr"},
}


def enabled_methods() -> list:
    codes = [c.strip() for c in settings.payment_methods.split(",") if c.strip() in METHODS]
    return [{"code": c, **METHODS[c]} for c in codes]


def get_provider() -> PaymentProvider:
    return SafepayProvider() if settings.payment_provider == "safepay" else MockProvider()
