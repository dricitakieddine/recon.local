"""Image module: EXIF/GPS extraction, hashes, reverse-image deep links.

Keyless. EXIF presence is verified-from-source; GPS/EXIF *content* is marked
unverified because it can be spoofed/stripped. Reverse-image links are deep
links only (no keyless reverse-image API); they require a publicly reachable
image URL. Local uploads are analyzed in-memory; raw bytes stored truncated.
"""
from __future__ import annotations

import hashlib
import io
from pathlib import Path
from typing import Any
from urllib.parse import quote

from app.core.http import fetch
from app.core.module import Finding, Module, Selector
from app.core.rawstore import store_raw
from app.core.settings import MAX_DOWNLOAD_BYTES

try:
    from PIL import ExifTags, Image
    _HAVE_PIL = True
except Exception:  # pragma: no cover
    _HAVE_PIL = False

IMAGE_MIME_PREFIX = "image/"


def _rational(v: Any) -> float | None:
    try:
        if isinstance(v, tuple):
            num, den = v
            return float(num) / float(den) if den else None
        return float(v)
    except (TypeError, ValueError, ZeroDivisionError):
        return None


def _dms_to_deg(dms: Any, ref: str | None) -> float | None:
    try:
        d = _rational(dms[0]); m = _rational(dms[1]); s = _rational(dms[2])
        if d is None or m is None or s is None:
            return None
        deg = d + m / 60.0 + s / 3600.0
        if ref and ref.upper() in ("S", "W"):
            deg = -deg
        return deg
    except (TypeError, IndexError, KeyError):
        return None


def _average_hash(img: "Image.Image", size: int = 8) -> str:
    g = img.convert("L").resize((size, size))
    px = list(g.getdata())
    avg = sum(px) / float(len(px)) if px else 0
    bits = "".join("1" if p > avg else "0" for p in px)
    return f"{int(bits, 2):0{size*size//4}x}"


def _difference_hash(img: "Image.Image", size: int = 8) -> str:
    g = img.convert("L").resize((size + 1, size))
    px = list(g.getdata())
    bits = []
    for row in range(size):
        for col in range(size):
            left = px[row * (size + 1) + col]
            right = px[row * (size + 1) + col + 1]
            bits.append("1" if left > right else "0")
    return f"{int(''.join(bits), 2):0{size*size//4}x}"


def _perceptual_hash(img: "Image.Image", size: int = 32) -> str:
    """Compute a perceptual hash (pHash) using the DCT of the luminance channel.

    pHash is robust to minor resizing, compression, and colour changes. Returns
    a hex string. Two images with similar pHash values are likely visually
    similar — not a guarantee, and never used for biometric identification.
    """
    try:
        import numpy as np
    except Exception:
        # Fallback: use aHash if numpy unavailable
        return _average_hash(img)

    # Grayscale, resize to 32x32
    g = img.convert("L").resize((size, size))
    data = np.asarray(g, dtype=np.float64)

    # 2D DCT
    dct = np.fft.dct(np.fft.dct(data.T, norm="ortho").T, norm="ortho")

    # Top-left 8x8 excluding DC (0,0) -> 64 coefficients
    coeffs = dct[1:9, 1:9].flatten()
    median = float(np.median(coeffs))
    bits = "".join("1" if c > median else "0" for c in coeffs)
    return f"{int(bits, 2):0{len(bits)//4}x}"


def _hamming_distance_hex(h1: str, h2: str) -> int | None:
    """Hamming distance between two hex-encoded hashes. None if lengths differ."""
    if len(h1) != len(h2):
        return None
    try:
        n1 = int(h1, 16)
        n2 = int(h2, 16)
    except ValueError:
        return None
    x = n1 ^ n2
    return bin(x).count("1")


def _looks_recompressed(img: "Image.Image") -> dict[str, Any]:
    """Heuristic edit/recompression detection.

    Returns a dict with "suspected" (bool) and "notes". This is a statistical
    heuristic only — never presented as proof of manipulation.
    """
    notes: list[str] = []
    suspected = False

    # Check for EXIF software/editors that suggest post-processing
    try:
        exif = img.getexif()
    except Exception:
        exif = None
    if exif:
        tagnames = getattr(ExifTags, "TAGS", {})
        for tag_id, val in exif.items():
            name = tagnames.get(tag_id, str(tag_id))
            if name in ("Software", "Modifier", "Editor") and val:
                sval = str(val)
                for keyword in ("Photoshop", "GIMP", "Paint", "Lightroom", "Canva", "Editor"):
                    if keyword.lower() in sval.lower():
                        suspected = True
                        notes.append(f"EXIF {name}: {sval}")
                        break

    # Check image format for recompression hints
    fmt = (img.format or "").upper()
    if fmt == "JPEG":
        # JPEG quality estimation is unreliable without full decode; note it
        notes.append("JPEG format — may have been recompressed")
        # Not flagging as suspected by default since JPEG is a common capture format

    return {"suspected": suspected, "notes": notes}


class ImageModule(Module):
    key = "image"
    name = "Image"
    description = "EXIF/GPS extraction, MD5/SHA256 + perceptual hash (pHash), edit detection, reverse-image deep links."
    selector_types = ("image",)
    source_url = None
    timeout = 20.0
    stub_fixture = "image.json"

    async def run(self, selector: Selector) -> list[Finding]:
        findings: list[Finding] = []
        value = selector.normalized()
        if not _HAVE_PIL:
            return [self.system_finding("Pillow unavailable", "Pillow package not installed")]

        public_url: str | None = None
        content_type = ""

        # obtain bytes
        if value.lower().startswith(("http://", "https://")):
            public_url = value
            res = await fetch(value, module=self.key, timeout=15.0, max_bytes=MAX_DOWNLOAD_BYTES, use_cache=False)
            if not res.ok or not res.content:
                return [self.system_finding("fetch failed", f"could not retrieve image ({res.error})")]
            data = res.content
            content_type = res.content_type
            source_url = res.final_url or value
            raw_ref = res.raw_ref
        else:
            p = Path(value)
            try:
                data = p.read_bytes()[:MAX_DOWNLOAD_BYTES]
            except OSError as exc:
                return [self.system_finding("read failed", f"could not read local file: {exc}")]
            source_url = value
            # store local bytes raw (truncated 64KB)
            raw_ref = store_raw(module=self.key, url=value, final_url=value, status=200,
                                headers={}, body=data, content_type="image/local")

        findings.append(self.finding(category="identity", label="source", value=source_url, confidence="verified"))
        if content_type:
            findings.append(self.finding(category="identity", label="content-type", value=content_type, confidence="verified"))

        # hashes
        md5 = hashlib.md5(data).hexdigest()
        sha256 = hashlib.sha256(data).hexdigest()
        findings.append(self.finding(category="hash", label="MD5", value=md5, confidence="verified", raw_ref=raw_ref))
        findings.append(self.finding(category="hash", label="SHA-256", value=sha256, confidence="verified", raw_ref=raw_ref))
        findings.append(self.finding(category="hash", label="size bytes", value=str(len(data)), confidence="verified"))

        # image properties + EXIF
        try:
            img = Image.open(io.BytesIO(data))
            img.load()
        except Exception as exc:  # noqa: BLE001
            findings.append(self.finding(category="image", label="decode", value=f"not a readable image: {exc}",
                                         confidence="unverified"))
            return findings

        fmt = img.format or "unknown"
        w, h = img.size
        findings.append(self.finding(category="image", label="format", value=fmt, confidence="verified"))
        findings.append(self.finding(category="image", label="dimensions", value=f"{w}x{h}", confidence="verified"))
        findings.append(self.finding(category="image", label="mode", value=img.mode, confidence="verified"))
        findings.append(self.finding(category="hash", label="aHash", value=_average_hash(img), confidence="unverified"))
        findings.append(self.finding(category="hash", label="dHash", value=_difference_hash(img), confidence="unverified"))
        findings.append(self.finding(category="hash", label="pHash", value=_perceptual_hash(img), confidence="unverified"))

        # Edit/recompression detection (heuristic only)
        edit = _looks_recompressed(img)
        if edit["suspected"]:
            findings.append(self.finding(
                category="image", label="edit detection",
                value="Possible post-processing detected",
                confidence="unverified",
                note="; ".join(edit["notes"]),
            ))
        elif edit["notes"]:
            findings.append(self.finding(
                category="image", label="edit detection",
                value="No clear signs of post-processing",
                confidence="unverified",
                note="; ".join(edit["notes"]),
            ))
        else:
            findings.append(self.finding(
                category="image", label="edit detection",
                value="Unable to determine",
                confidence="unverified",
            ))

        findings.extend(self._exif(img, raw_ref))

        # reverse-image deep links (require a public image URL)
        target = public_url
        if target:
            q = quote(target, safe="")
            links = {
                "Google Lens": f"https://lens.google.com/uploadbyurl?url={q}",
                "TinEye": f"https://tineye.com/search/?url={q}",
                "Yandex": f"https://yandex.com/images/search?rpt=imageview&url={q}",
                "Bing Visual": f"https://www.bing.com/images/search?q=imgurl:{q}&view=detailv2&iss=sbi",
                "Baidu": f"https://graph.baidu.com/details?isfromtts=0&queryImageUrl={q}",
            }
            for name, link in links.items():
                findings.append(self.finding(category="reverse-image", label=name, value="open to search",
                                             url=link, confidence="unverified"))
        else:
            findings.append(self.finding(
                category="reverse-image", label="deep links",
                value="not available for local uploads; expose the image at a public URL to use reverse-image search",
                confidence="unverified"))

        return findings

    def _exif(self, img: "Image.Image", raw_ref: str | None) -> list[Finding]:
        out: list[Finding] = []
        try:
            exif = img.getexif()
        except Exception:  # noqa: BLE001
            exif = None
        if not exif:
            out.append(self.finding(category="exif", label="EXIF", value="(no EXIF metadata)", confidence="verified"))
            return out

        tagnames = getattr(ExifTags, "TAGS", {})
        count = 0
        for tag_id, val in exif.items():
            name = tagnames.get(tag_id, str(tag_id))
            if name in ("ExifOffset", "GPSInfo"):
                continue
            sval = _stringify(val)
            if not sval:
                continue
            out.append(self.finding(category="exif", label=name, value=sval, confidence="unverified", raw_ref=raw_ref))
            count += 1
        if count == 0:
            out.append(self.finding(category="exif", label="EXIF", value="(no readable EXIF fields)", confidence="verified"))

        # GPS
        try:
            gps_ifd = exif.get_ifd(ExifTags.IFD.GPSInfo)
        except Exception:  # noqa: BLE001
            gps_ifd = {}
        if gps_ifd:
            gpstags = getattr(ExifTags, "GPSTAGS", {})
            for tag_id, val in gps_ifd.items():
                name = gpstags.get(tag_id, str(tag_id))
                sval = _stringify(val)
                if sval:
                    out.append(self.finding(category="gps", label=name, value=sval, confidence="unverified", raw_ref=raw_ref))
            gpslat = gps_ifd.get(2); gpslat_ref = gps_ifd.get(1)
            gpslon = gps_ifd.get(4); gpslon_ref = gps_ifd.get(3)
            lat = _dms_to_deg(gpslat, gpslat_ref if isinstance(gpslat_ref, str) else None)
            lon = _dms_to_deg(gpslon, gpslon_ref if isinstance(gpslon_ref, str) else None)
            if lat is not None and lon is not None:
                loc = f"{lat:.6f},{lon:.6f}"
                out.append(self.finding(category="gps", label="coordinates (unverified)", value=loc,
                                        url=f"https://www.google.com/maps?q={loc}", confidence="unverified", raw_ref=raw_ref))
        return out


def _stringify(val: Any) -> str:
    if val is None:
        return ""
    if isinstance(val, bytes):
        try:
            return val.decode("utf-8", "replace").strip("\x00").strip()
        except Exception:  # noqa: BLE001
            return val.hex()
    if isinstance(val, (tuple, list)):
        return ", ".join(_stringify(v) for v in val if _stringify(v))
    s = str(val).strip().strip("\x00").strip()
    return s
