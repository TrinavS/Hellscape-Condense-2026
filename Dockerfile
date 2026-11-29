# syntax=docker/dockerfile:1

ARG PYTHON_VERSION=3.13

# ---------------------------------------------------------------------------
# Stage 1: build the C++ pybind11 extension for Linux
# ---------------------------------------------------------------------------
FROM python:${PYTHON_VERSION}-slim-bookworm AS builder

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      build-essential \
      cmake \
 && rm -rf /var/lib/apt/lists/*

COPY requirements.txt /app/requirements.txt
RUN python -m pip install --no-cache-dir -r /app/requirements.txt

COPY backend /app/backend

RUN cmake -S /app/backend/core -B /tmp/cpp-build \
      -DBUILD_PYTHON_BINDINGS=ON \
      -DBUILD_ENGINE_TESTS=OFF \
      -DBUILD_ENGINE_BENCHMARKS=OFF \
      -Dpybind11_DIR="$(python -m pybind11 --cmakedir)" \
 && cmake --build /tmp/cpp-build --config Release --parallel

# ---------------------------------------------------------------------------
# Stage 2: runtime image
# ---------------------------------------------------------------------------
FROM python:${PYTHON_VERSION}-slim-bookworm AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    FLEET_ENGINE_PATH=/app/backend/core/build \
    KAFKA_AUTO_OFFSET_RESET=latest

WORKDIR /app

RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      ca-certificates \
      libstdc++6 \
 && rm -rf /var/lib/apt/lists/* \
 && useradd --create-home --uid 10001 appuser

COPY --from=builder /app/requirements.txt /app/requirements.txt
RUN python -m pip install --no-cache-dir -r /app/requirements.txt

COPY --from=builder /app/backend /app/backend
COPY --from=builder /tmp/cpp-build/fleet_engine*.so /app/backend/core/build/

RUN chown -R appuser:appuser /app

USER appuser

EXPOSE 8020

HEALTHCHECK --interval=30s --timeout=3s --start-period=20s --retries=3 \
  CMD python -c "import os, urllib.request; urllib.request.urlopen('http://127.0.0.1:' + os.getenv('PORT', '8020') + '/api/test', timeout=3)"

CMD exec gunicorn --bind 0.0.0.0:${PORT:-8020} --workers 1 --threads 2 --timeout 120 --worker-class gthread backend.__main__:app
