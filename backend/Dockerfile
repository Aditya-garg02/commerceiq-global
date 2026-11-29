FROM node:24-slim AS frontend

WORKDIR /build/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend ./
RUN npm run build

FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    OPENBLAS_NUM_THREADS=1 \
    OMP_NUM_THREADS=1 \
    MKL_NUM_THREADS=1 \
    COMMERCEIQ_FRONTEND_DIST=/srv/commerceiq/frontend/dist

WORKDIR /srv/commerceiq/backend
RUN useradd --system --user-group commerceiq
COPY backend/requirements.lock ./
RUN python -m pip install -r requirements.lock
COPY backend/app ./app
COPY backend/migrations ./migrations
COPY backend/alembic.ini ./
COPY --from=frontend /build/frontend/dist /srv/commerceiq/frontend/dist

USER commerceiq
CMD ["python", "-m", "app.cloud", "serve"]
