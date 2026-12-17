import base64
import hashlib
import hmac
import json
import logging
import re
import secrets
import urllib.error
import urllib.request
from datetime import timedelta

from django.conf import settings
from django.core.mail import EmailMessage, send_mail
from django.utils import timezone

logger = logging.getLogger(__name__)

OTP_MINUTES = 10
OTP_ATTEMPTS = 5


class OtpDeliveryError(Exception):
    pass


def one_time_code():
    return f"{secrets.randbelow(1_000_000):06d}"


def hash_code(contract_id, code):
    material = f"{settings.SECRET_KEY}:{contract_id}:{code}".encode()
    return hashlib.sha256(material).hexdigest()


def codes_match(contract, code):
    return hmac.compare_digest(contract.otp_hash, hash_code(contract.pk, code))


def international_msisdn(cell):
    raw = re.sub(r"\D", "", cell or "")
    if raw.startswith("00"):
        raw = raw[2:]
    if raw.startswith("0"):
        raw = "27" + raw[1:]
    if raw.startswith("27") and len(raw) > 11 and raw[2] == "0":
        raw = "27" + raw[3:]
    if len(raw) < 10:
        return ""
    return raw


def stored_cell(raw):
    text = " ".join((raw or "").split())
    if not text or len(text) > 40 or not international_msisdn(text):
        return ""
    if text.startswith("+"):
        return text
    if text.startswith("0"):
        return f"+27 {text}"
    digits = re.sub(r"\D", "", text)
    return f"+{digits}"


def mask_phone(cell):
    number = international_msisdn(cell)
    if len(number) < 4:
        return "your cellphone"
    return f"the cellphone ending {number[-4:]}"


def mask_email(address):
    text = (address or "").strip()
    if "@" not in text:
        return "your email address"
    local, domain = text.split("@", 1)
    prefix = local[:1] or "*"
    return f"{prefix}***@{domain}"


def code_message(code):
    return f"Your WSG Academy confirmation code is {code}. It expires in {OTP_MINUTES} minutes."


def send_sms(number, message):
    token_id = (settings.BULKSMS_TOKEN_ID or "").strip()
    token_secret = (settings.BULKSMS_TOKEN_SECRET or "").strip()
    if not token_id or not token_secret or not number:
        raise OtpDeliveryError("BulkSMS is not configured.")
    token = base64.b64encode(f"{token_id}:{token_secret}".encode()).decode("ascii")
    authorization = f"Basic {token}"
    payload = json.dumps({"to": number, "body": message}).encode()
    request = urllib.request.Request(
        settings.BULKSMS_API_URL,
        data=payload,
        headers={"Authorization": authorization, "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            if response.status >= 300:
                raise OtpDeliveryError("BulkSMS refused the message.")
    except urllib.error.HTTPError as exc:
        raise OtpDeliveryError("BulkSMS refused the message.") from exc
    except urllib.error.URLError as exc:
        raise OtpDeliveryError("BulkSMS could not be reached.") from exc


def send_email(address, message):
    if not address:
        raise OtpDeliveryError("No email address.")
    sent = send_mail(
        "WSG Academy confirmation code",
        message,
        settings.DEFAULT_FROM_EMAIL,
        [address],
        fail_silently=False,
    )
    if not sent:
        raise OtpDeliveryError("Email could not be sent.")


def issue_code(contract):
    code = one_time_code()
    message = code_message(code)
    payload = contract.payload if isinstance(contract.payload, dict) else {}
    number = international_msisdn(payload.get("cell", ""))
    email = (payload.get("email") or "").strip()
    channel = ""
    if number:
        try:
            send_sms(number, message)
            channel = "sms"
        except OtpDeliveryError:
            channel = ""
    if not channel and email:
        try:
            send_email(email, message)
            channel = "email"
        except OtpDeliveryError:
            channel = ""
    contract.otp_hash = hash_code(contract.pk, code) if channel else ""
    contract.otp_expires = timezone.now() + timedelta(minutes=OTP_MINUTES) if channel else None
    contract.otp_attempts = 0
    contract.otp_channel = channel
    contract.save(update_fields=["otp_hash", "otp_expires", "otp_attempts", "otp_channel"])
    return channel


def send_signed_copy(contract):
    payload = contract.payload if isinstance(contract.payload, dict) else {}
    address = (payload.get("email") or "").strip()
    if not address:
        return False
    name = (payload.get("acceptance_name") or payload.get("student_name") or "").strip()
    greeting = f"Dear {name}," if name else "Hello,"
    reference = contract.reference or "wsg-forms"
    message = EmailMessage(
        "Your signed WSG Academy agreement",
        (
            f"{greeting}\n\n"
            "Thank you for completing your WSG Academy forms. "
            f"A copy of the signed agreement ({reference}) is attached.\n"
        ),
        settings.DEFAULT_FROM_EMAIL,
        [address],
    )
    message.attach(f"{reference}.pdf", bytes(contract.pdf), "application/pdf")
    message.send(fail_silently=False)
    return True


def confirmation_notice(contract):
    payload = contract.payload if isinstance(contract.payload, dict) else {}
    if contract.otp_channel == "sms":
        destination = mask_phone(payload.get("cell", ""))
        return f"A confirmation code was sent by SMS to {destination}. Enter the code from that message."
    if contract.otp_channel == "email":
        destination = mask_email(payload.get("email", ""))
        emailed = f"A confirmation code was emailed to {destination}. Enter the code from that email."
        if international_msisdn(payload.get("cell", "")):
            return f"SMS could not be sent. {emailed}"
        return emailed
    return "The confirmation code could not be sent by SMS or email."


def check_code(contract, code):
    text = re.sub(r"\D", "", code or "")
    if contract.otp_attempts >= OTP_ATTEMPTS:
        return "Too many attempts. Send a new code."
    if not contract.otp_hash or not contract.otp_expires or timezone.now() > contract.otp_expires:
        return "That code has expired. Send a new code."
    if len(text) != 6 or not codes_match(contract, text):
        contract.otp_attempts += 1
        contract.save(update_fields=["otp_attempts"])
        return "That code is not correct."
    contract.otp_confirmed = True
    contract.confirmed_at = timezone.now()
    contract.otp_hash = ""
    contract.otp_expires = None
    contract.save(update_fields=["otp_confirmed", "confirmed_at", "otp_hash", "otp_expires"])
    return ""
