"""Image upload endpoint: analyze an uploaded image file with the image module."""
from __future__ import annotations

import tempfile
from pathlib import Path

from fastapi import APIRouter, HTTPException, UploadFile
from fastapi import File

from app.core.module import Selector
from app.core.runner import get_runner

router = APIRouter(prefix="/api/image", tags=["image"])


@router.post("/analyze")
async def analyze_upload(file: UploadFile = File(...)) -> dict:
    module = None
    from app.core import state

    module = state.registry.get("image")
    if module is None:
        raise HTTPException(status_code=500, detail="image module unavailable")

    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="empty upload")

    suffix = Path(file.filename or "upload").suffix or ".bin"
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        tmp.write(data)
        tmp_path = tmp.name

    try:
        selector = Selector(type="image", value=tmp_path)
        result = await get_runner().run_module(module, selector)
        return {
            "filename": file.filename,
            "findings": [f.to_dict() for f in result.findings],
            "status": result.status,
            "count": len(result.findings),
        }
    finally:
        try:
            Path(tmp_path).unlink(missing_ok=True)
        except OSError:
            pass
