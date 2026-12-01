# recon.local API — Python 3.11 FastAPI
FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    RECON_HOST=0.0.0.0 \
    RECON_PORT=8000 \
    RECON_DATA_DIR=/data

WORKDIR /app

# system deps for image hashing + TLS (Pillow ships wheels; keep minimal)
RUN apt-get update && apt-get install -y --no-install-recommends \
        ca-certificates curl \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY app ./app

# data volume (SQLite db + cache)
RUN mkdir -p /data
VOLUME ["/data"]

EXPOSE 8000

# single-user local app; bind 0.0.0.0 inside container, publish to 127.0.0.1 on host
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
