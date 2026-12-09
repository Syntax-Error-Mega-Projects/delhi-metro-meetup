"""
Authentication, OTP & Password Security Helpers (PBKDF2-HMAC-SHA256 + Signed HMAC Tokens).
Uses Python standard library primitives so it works cleanly across platforms with zero C-extension issues.
"""

import base64
from email.message import EmailMessage
import hashlib
import hmac
import json
import os
import re
import secrets
import smtplib
import time
from typing import Optional
import urllib.request

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

_AUTH_SECRET = os.environ.get(
    "METRO_AUTH_SECRET", "delhi-metro-meetup-dev-hmac-secret-key-2026"
).encode("utf-8")
_PBKDF2_ITERATIONS = 180_000
_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 14  # 14 days
_OTP_TTL_SECONDS = 60 * 10  # 10 minutes
_OTP_PROOF_TTL_SECONDS = 60 * 15  # 15 minutes

_bearer_scheme = HTTPBearer(auto_error=False)
_INDIAN_MOBILE_RE = re.compile(r"^[6-9]\d{9}$")


def normalize_phone(raw_phone: str) -> str:
    """Normalizes a phone number into canonical digits form, raising ValueError if invalid."""
    cleaned = re.sub(r"[\s\-().]+", "", (raw_phone or "").strip())
    has_plus = cleaned.startswith("+")
    digits = re.sub(r"\D", "", cleaned)
    if len(digits) == 11 and digits.startswith("0") and _INDIAN_MOBILE_RE.match(digits[1:]):
        digits = digits[1:]
    if len(digits) == 10 and _INDIAN_MOBILE_RE.match(digits):
        return f"+91{digits}"
    if len(digits) == 12 and digits.startswith("91") and _INDIAN_MOBILE_RE.match(digits[2:]):
        return f"+{digits}"
    if 10 <= len(digits) <= 15:
        return f"+{digits}" if has_plus or len(digits) > 10 else digits
    raise ValueError("Please enter a valid 10-digit mobile number.")


def mask_email(email: str) -> str:
    local, _, domain = email.strip().partition("@")
    if not domain:
        return email
    prefix = local[:2] if len(local) > 2 else local[:1]
    return f"{prefix}***@{domain}"


def mask_phone(phone: str) -> str:
    digits = re.sub(r"\D", "", phone)
    if len(digits) <= 4:
        return phone
    return f"******{digits[-4:]}"


def generate_otp_code() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


def hash_otp_code(challenge_id: str, channel: str, code: str) -> str:
    msg = f"{challenge_id}:{channel}:{code.strip()}".encode("utf-8")
    return hmac.new(_AUTH_SECRET, msg, hashlib.sha256).hexdigest()


def verify_otp_code(challenge_id: str, channel: str, code: str, expected_hash: str) -> bool:
    candidate = hash_otp_code(challenge_id, channel, code)
    return hmac.compare_digest(candidate, expected_hash)


def try_send_email_otp(to_email: str, otp_code: str, purpose: str) -> bool:
    """Attempts real SMTP delivery ONLY if SMTP env vars are configured; otherwise returns False."""
    smtp_host = os.environ.get("SMTP_HOST", "").strip()
    if not smtp_host:
        return False
    smtp_port = int(os.environ.get("SMTP_PORT", "587"))
    smtp_user = os.environ.get("SMTP_USER", "").strip()
    smtp_pass = os.environ.get("SMTP_PASS", "").strip()
    smtp_from = os.environ.get("SMTP_FROM", smtp_user or "noreply@delhi-metro-meetup.local")

    action_label = "account registration" if purpose == "register" else "password reset"
    msg = EmailMessage()
    msg["Subject"] = f"Delhi-NCR Metro Meetup OTP: {otp_code}"
    msg["From"] = smtp_from
    msg["To"] = to_email
    msg.set_content(
        f"Your 6-digit email OTP for {action_label} is: {otp_code}\n\n"
        f"This code expires in 10 minutes. Never share it with anyone."
    )
    try:
        with smtplib.SMTP(smtp_host, smtp_port, timeout=8) as server:
            server.starttls()
            if smtp_user and smtp_pass:
                server.login(smtp_user, smtp_pass)
            server.send_message(msg)
        return True
    except Exception:
        return False


def try_send_sms_otp(to_phone: str, otp_code: str, purpose: str) -> bool:
    """Attempts real SMS webhook delivery ONLY if SMS_WEBHOOK_URL is configured; otherwise returns False."""
    webhook_url = os.environ.get("SMS_WEBHOOK_URL", "").strip()
    if not webhook_url:
        return False
    action_label = "registration" if purpose == "register" else "password reset"
    body = json.dumps(
        {
            "to": to_phone,
            "message": f"Delhi-NCR Metro Meetup OTP for {action_label}: {otp_code} (valid 10 min).",
        }
    ).encode("utf-8")
    req = urllib.request.Request(
        webhook_url,
        data=body,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            return 200 <= getattr(resp, "status", 500) < 300
    except Exception:
        return False


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt, _PBKDF2_ITERATIONS
    )
    return f"pbkdf2_sha256${_PBKDF2_ITERATIONS}${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        scheme, iter_str, salt_hex, hash_hex = stored_hash.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        iterations = int(iter_str)
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(hash_hex)
    except Exception:
        return False
    candidate = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt, iterations
    )
    return hmac.compare_digest(candidate, expected)


def _b64_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64_decode(s: str) -> bytes:
    pad = "=" * (-len(s) % 4)
    return base64.urlsafe_b64decode((s + pad).encode("ascii"))


def create_access_token(user_id: int, email: str) -> str:
    payload = {
        "sub": user_id,
        "email": email,
        "exp": int(time.time()) + _TOKEN_TTL_SECONDS,
    }
    payload_bytes = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    payload_b64 = _b64_encode(payload_bytes)
    sig = hmac.new(_AUTH_SECRET, payload_b64.encode("ascii"), hashlib.sha256).digest()
    return f"{payload_b64}.{_b64_encode(sig)}"


def decode_access_token(token: str) -> Optional[dict]:
    try:
        payload_b64, sig_b64 = token.split(".", 1)
        expected_sig = hmac.new(
            _AUTH_SECRET, payload_b64.encode("ascii"), hashlib.sha256
        ).digest()
        if not hmac.compare_digest(_b64_decode(sig_b64), expected_sig):
            return None
        payload = json.loads(_b64_decode(payload_b64).decode("utf-8"))
        if payload.get("exp", 0) < int(time.time()):
            return None
        if payload.get("typ") == "otp_verified":
            return None
        return payload
    except Exception:
        return None


def create_otp_verification_token(challenge_id: str, purpose: str, email: str, phone: str) -> str:
    payload = {
        "typ": "otp_verified",
        "cid": challenge_id,
        "purpose": purpose,
        "email": email.strip().lower(),
        "phone": phone.strip(),
        "exp": int(time.time()) + _OTP_PROOF_TTL_SECONDS,
    }
    payload_bytes = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    payload_b64 = _b64_encode(payload_bytes)
    sig = hmac.new(_AUTH_SECRET, payload_b64.encode("ascii"), hashlib.sha256).digest()
    return f"{payload_b64}.{_b64_encode(sig)}"


def decode_otp_verification_token(token: str) -> Optional[dict]:
    try:
        payload_b64, sig_b64 = token.split(".", 1)
        expected_sig = hmac.new(
            _AUTH_SECRET, payload_b64.encode("ascii"), hashlib.sha256
        ).digest()
        if not hmac.compare_digest(_b64_decode(sig_b64), expected_sig):
            return None
        payload = json.loads(_b64_decode(payload_b64).decode("utf-8"))
        if payload.get("typ") != "otp_verified":
            return None
        if payload.get("exp", 0) < int(time.time()):
            return None
        return payload
    except Exception:
        return None


def get_current_user_id(
    creds: Optional[HTTPAuthorizationCredentials] = Depends(_bearer_scheme),
) -> int:
    if not creds or creds.scheme.lower() != "bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please log in.",
        )
    payload = decode_access_token(creds.credentials)
    if not payload or "sub" not in payload:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired session token. Please log in again.",
        )
    return int(payload["sub"])
