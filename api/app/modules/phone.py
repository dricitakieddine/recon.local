"""Phone module: E.164 parse (libphonenumber), carrier + region, timezone.

Fully offline (phonenumbers' bundled metadata DB). NOT a live HLR/lookup:
carrier is inferred from number prefix, region from country code. Everything
except syntactic validity is marked unverified.
"""
from __future__ import annotations

from app.core.module import Finding, Module, Selector

try:
    import phonenumbers
    from phonenumbers import carrier, geocoder, timezone as pn_tz
    _HAVE_PN = True
except Exception:  # pragma: no cover
    _HAVE_PN = False

_TYPE_NAMES = {
    "FIXED_LINE": "fixed line", "MOBILE": "mobile", "FIXED_LINE_OR_MOBILE": "fixed line or mobile",
    "TOLL_FREE": "toll free", "PREMIUM_RATE": "premium rate", "SHARED_COST": "shared cost",
    "VOIP": "VoIP", "PERSONAL_NUMBER": "personal number", "PAGER": "pager",
    "UAN": "UAN", "VOICEMAIL": "voicemail", "UNKNOWN": "unknown",
}


class PhoneModule(Module):
    key = "phone"
    name = "Phone"
    description = "E.164 parse (libphonenumber), carrier + region, timezone. Offline."
    selector_types = ("phone",)
    source_url = "https://github.com/google/libphonenumber"
    stub_fixture = "phone.json"

    async def run(self, selector: Selector) -> list[Finding]:
        raw = selector.normalized().strip()
        findings: list[Finding] = []
        if not _HAVE_PN:
            return [self.system_finding("libphonenumber unavailable", "phonenumbers package not installed")]
        if not raw:
            return []

        # try parse; allow numbers without + by trying common regions
        parsed = None
        try:
            parsed = phonenumbers.parse(raw, None)
        except phonenumbers.NumberParseException:
            for region in ("US", "GB", None):
                try:
                    parsed = phonenumbers.parse(raw, region)
                    break
                except phonenumbers.NumberParseException:
                    continue
        if parsed is None:
            return [self.system_finding("unparseable", f"could not parse {raw!r} as a phone number")]

        valid = phonenumbers.is_valid_number(parsed)
        possible = phonenumbers.is_possible_number(parsed)
        e164 = phonenumbers.format_number(parsed, phonenumbers.PhoneNumberFormat.E164)
        intl = phonenumbers.format_number(parsed, phonenumbers.PhoneNumberFormat.INTERNATIONAL)
        national = phonenumbers.format_number(parsed, phonenumbers.PhoneNumberFormat.NATIONAL)
        rfc3966 = phonenumbers.format_number(parsed, phonenumbers.PhoneNumberFormat.RFC3966)

        findings.append(self.finding(category="identity", label="input", value=raw, confidence="verified"))
        findings.append(self.finding(category="format", label="E.164", value=e164, confidence="verified" if valid else "unverified"))
        findings.append(self.finding(category="format", label="international", value=intl, confidence="unverified"))
        findings.append(self.finding(category="format", label="national", value=national, confidence="unverified"))
        findings.append(self.finding(category="format", label="RFC3966", value=rfc3966, confidence="unverified"))
        findings.append(self.finding(category="validity", label="valid", value=str(valid).lower(),
                                     confidence="verified"))
        findings.append(self.finding(category="validity", label="possible", value=str(possible).lower(),
                                     confidence="verified"))
        findings.append(self.finding(category="identity", label="country calling code",
                                     value=str(parsed.country_code), confidence="verified"))
        if parsed.italian_leading_zero:
            findings.append(self.finding(category="format", label="italian leading zero", value="true", confidence="verified"))

        # region
        region = phonenumbers.region_code_for_number(parsed)
        findings.append(self.finding(category="region", label="region code", value=region or "(unknown)",
                                     confidence="unverified"))
        try:
            desc = geocoder.description_for_number(parsed, "en")
            if desc:
                findings.append(self.finding(category="region", label="region", value=desc, confidence="unverified"))
        except Exception:  # noqa: BLE001
            pass
        try:
            country = geocoder.country_name_for_number(parsed, "en")
            if country:
                findings.append(self.finding(category="region", label="country", value=country, confidence="unverified"))
        except Exception:  # noqa: BLE001
            pass

        # number type
        ntype = phonenumbers.number_type(parsed)
        # map enum value -> our label without relying on private attrs
        _rev = {getattr(phonenumbers.PhoneNumberType, k): k for k in _TYPE_NAMES if hasattr(phonenumbers.PhoneNumberType, k)}
        tname = _TYPE_NAMES.get(_rev.get(ntype, "UNKNOWN"), "unknown")
        findings.append(self.finding(category="type", label="number type", value=tname, confidence="unverified"))

        # carrier (prefix-based, NOT live HLR)
        try:
            c = carrier.name_for_number(parsed, "en")
            if c:
                findings.append(self.finding(category="carrier", label="carrier (prefix-based)", value=c,
                                             confidence="unverified"))
            else:
                findings.append(self.finding(category="carrier", label="carrier (prefix-based)", value="(unknown)",
                                             confidence="unverified"))
        except Exception:  # noqa: BLE001
            pass

        # timezones
        try:
            tzs = pn_tz.time_zones_for_number(parsed)
            for tz in tzs:
                findings.append(self.finding(category="timezone", label="timezone", value=tz, confidence="unverified"))
        except Exception:  # noqa: BLE001
            pass

        findings.append(self.finding(
            category="note", label="accuracy",
            value="offline metadata only; not a live carrier/HLR check; ownership unverified",
            confidence="unverified"))
        return findings
