"""Optional model adapters that return typed query plans, with no database access."""

import json
from collections.abc import Callable
from urllib.parse import urlsplit

import httpx
from pydantic import ValidationError

from app.assistant.catalog import Plan, Question
from app.database import settings

Provider = Callable[[list[dict[str, str]]], str]


def ollama_endpoint(url: str) -> str:
    parts = urlsplit(url)
    if (
        parts.scheme != "http"
        or parts.hostname not in {"127.0.0.1", "localhost", "::1"}
        or parts.username is not None
        or parts.password is not None
        or parts.path not in {"", "/"}
        or parts.query
        or parts.fragment
    ):
        raise ValueError("Ollama must use a local HTTP address.")
    return url.rstrip("/") + "/api/chat"


def openai(messages: list[dict[str, str]]) -> str:
    with httpx.Client(timeout=12, follow_redirects=False) as client:
        response = client.post(
            "https://api.openai.com/v1/chat/completions",
            headers={
                "Authorization": "Bearer "
                + settings.commerceiq_assistant_openai_key.get_secret_value()
            },
            json={
                "model": settings.commerceiq_assistant_model,
                "messages": messages,
                "response_format": {"type": "json_object"},
                "max_completion_tokens": 512,
            },
        )
    response.raise_for_status()
    return response.json()["choices"][0]["message"]["content"]


def ollama(messages: list[dict[str, str]]) -> str:
    with httpx.Client(timeout=15, follow_redirects=False, trust_env=False) as client:
        response = client.post(
            ollama_endpoint(settings.commerceiq_assistant_ollama_url),
            json={
                "model": settings.commerceiq_assistant_model,
                "messages": messages,
                "format": Plan.model_json_schema(),
                "stream": False,
                "options": {"temperature": 0, "num_predict": 160},
            },
        )
    response.raise_for_status()
    return response.json()["message"]["content"]


PROVIDERS: dict[str, Provider] = {"openai": openai, "ollama": ollama}


def available_provider() -> str | None:
    name = settings.commerceiq_assistant_provider
    if name not in PROVIDERS or not settings.commerceiq_assistant_model:
        return None
    if name == "openai" and not settings.commerceiq_assistant_openai_key.get_secret_value():
        return None
    return name


def model_plan(
    question: str,
    supported: dict[str, Question],
    previous: str | None,
) -> tuple[Plan | None, str]:
    provider = available_provider()
    if provider is None:
        return None, "No model provider is configured."
    catalog = {key: value.prompt for key, value in supported.items()}
    messages = [
        {
            "role": "system",
            "content": (
                "Return only JSON with intent, limit and lowest. Choose an intent from the "
                'approved catalog or use "unsupported". Limit is an integer 1 to 50. '
                "Lowest is a boolean. Return no SQL, facts or explanations. "
                f"Approved catalog: {json.dumps(catalog)}. Previous approved intent: {previous}."
            ),
        },
        {"role": "user", "content": question},
    ]
    try:
        content = PROVIDERS[provider](messages)
        if not isinstance(content, str) or len(content) > 1200:
            raise ValueError("Invalid provider result.")
        plan = Plan.model_validate_json(content)
        if plan.intent in supported:
            return plan, provider
        return None, "The model did not find a supported analysis."
    except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError, ValidationError):
        return None, "The model could not return a valid plan."
