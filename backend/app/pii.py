"""CNIC handling: validated, encrypted at rest (Fernet), HMAC-hashed for uniqueness checks."""
import hashlib
import hmac
import re
from typing import Optional

from cryptography.fernet import Fernet

from .config import settings


def normalize_cnic(raw: str) -> str:
    """Accepts '35202-1234567-1' or digits only; returns 13 digits or raises ValueError."""
    digits = re.sub(r"[\s-]", "", raw or "")
    if not re.fullmatch(r"\d{13}", digits) or digits[0] == "0":
        raise ValueError("CNIC must be 13 digits (e.g. 35202-1234567-1)")
    return digits


def format_cnic(digits: str) -> str:
    return f"{digits[:5]}-{digits[5:12]}-{digits[12]}"


def cnic_hash(digits: str) -> str:
    return hmac.new(settings.cnic_hash_key.encode(), digits.encode(), hashlib.sha256).hexdigest()


def encrypt(digits: str) -> str:
    return Fernet(settings.cnic_key.encode()).encrypt(digits.encode()).decode()


def decrypt_formatted(token: Optional[str]) -> Optional[str]:
    if not token:
        return None
    return format_cnic(Fernet(settings.cnic_key.encode()).decrypt(token.encode()).decode())
