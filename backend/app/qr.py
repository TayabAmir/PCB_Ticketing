"""Signed QR credentials: '<ticket_id>.<sig>' where sig = base64url(HMAC-SHA256(secret, ticket_id))[:22].
Static (non-dynamic) QR per PRD exclusions. Server still checks ticket status on every scan."""
import base64
import hashlib
import hmac
import io
from typing import Optional

import qrcode

from .config import settings


def _sig(ticket_id: str) -> str:
    mac = hmac.new(settings.qr_secret.encode(), ticket_id.encode(), hashlib.sha256).digest()
    return base64.urlsafe_b64encode(mac).decode().rstrip("=")[:22]


def make_token(ticket_id: str) -> str:
    return f"{ticket_id}.{_sig(ticket_id)}"


def verify_token(token: str) -> Optional[str]:
    """Returns ticket_id if the signature is valid, else None."""
    tid, _, sig = token.partition(".")
    if not tid or not sig or not hmac.compare_digest(sig, _sig(tid)):
        return None
    return tid


def qr_png(token: str) -> bytes:
    buf = io.BytesIO()
    qrcode.make(token, box_size=8, border=2).save(buf, format="PNG")
    return buf.getvalue()
