FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    OPENBLAS_NUM_THREADS=1 \
    OMP_NUM_THREADS=1 \
    MKL_NUM_THREADS=1

WORKDIR /srv/commerceiq/backend
RUN useradd --system --user-group commerceiq
COPY requirements.lock ./
RUN python -m pip install -r requirements.lock
COPY app ./app
COPY migrations ./migrations
COPY alembic.ini ./

USER commerceiq
CMD ["python", "-m", "app.cloud", "serve"]
