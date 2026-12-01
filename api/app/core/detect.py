"""Selector-type auto-detection. Pure, fast, side-effect free."""
from __future__ import annotations

import ipaddress
import re

from .module import SelectorType

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
DOMAIN_RE = re.compile(r"^(?=.{1,253}$)(?!-)[a-z0-9-]{1,63}(\.(?!-)[a-z0-9-]{1,63})+\.?$", re.I)
URL_RE = re.compile(r"^https?://", re.I)
PHONE_RE = re.compile(r"^\+?[0-9][0-9\s().-]{5,}$")
IMAGE_EXT_RE = re.compile(r"\.(png|jpe?g|gif|webp|bmp|tiff?|svg|ico)(\?.*)?$", re.I)
USERNAME_RE = re.compile(r"^[a-zA-Z0-9_.\-]{1,64}$")

# words that suggest a phone number vs a username
def _looks_phone(v: str) -> bool:
    digits = re.sub(r"[^0-9]", "", v)
    if len(digits) < 7 or len(digits) > 15:
        return False
    if v.strip().startswith("+"):
        return True
    # mostly digits/separators
    stripped = re.sub(r"[0-9\s().+-]", "", v)
    return stripped == "" and len(digits) >= 7


def detect_selector_type(value: str) -> SelectorType:
    v = value.strip()
    if not v:
        return "username"

    # explicit image URL
    if IMAGE_EXT_RE.search(v):
        return "image"
    if URL_RE.match(v):
        return "url"

    # email
    if EMAIL_RE.match(v):
        return "email"

    # IP
    try:
        ipaddress.ip_address(v.strip("[]"))
        return "ip"
    except ValueError:
        pass

    # phone
    if _looks_phone(v):
        return "phone"

    # domain (bare hostname.tld, no spaces, not a username with @)
    if "@" not in v and DOMAIN_RE.match(v):
        return "domain"

    return "username"


def normalize_selector(value: str, selector_type: SelectorType | None = None) -> tuple[SelectorType, str]:
    st = selector_type or detect_selector_type(value)
    v = value.strip()
    if st == "url":
        if not URL_RE.match(v):
            v = "https://" + v
    if st == "domain":
        v = v.lower().rstrip(".")
    if st == "email":
        v = v.lower()
    if st == "username":
        v = v.lstrip("@").strip()
    return st, v
