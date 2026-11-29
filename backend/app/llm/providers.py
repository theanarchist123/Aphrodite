import logging
import time
from dataclasses import dataclass

import httpx

from app.llm.prompts import SYSTEM_PROMPT
from app.settings import Settings

logger = logging.getLogger(__name__)


@dataclass
class ProviderFailureState:
    consecutive_failures: int = 0
    cooldown_until: float = 0.0

    def is_available(self) -> bool:
        return time.monotonic() >= self.cooldown_until

    def record_failure(self, cooldown_s: float = 60.0) -> None:
        self.consecutive_failures += 1
        if self.consecutive_failures >= 1:
            self.cooldown_until = time.monotonic() + cooldown_s

    def record_success(self) -> None:
        self.consecutive_failures = 0
        self.cooldown_until = 0.0


class ProviderCircuitBreakers:
    def __init__(self) -> None:
        self._states: dict[str, ProviderFailureState] = {}

    def state(self, name: str) -> ProviderFailureState:
        if name not in self._states:
            self._states[name] = ProviderFailureState()
        return self._states[name]


async def call_groq(prompt: str, settings: Settings) -> tuple[str, str]:
    async with httpx.AsyncClient(timeout=35.0) as client:
        resp = await client.post(
            "https://api.groq.com/openai/v1/chat/completions",
            headers={
                "Authorization": f"Bearer {settings.groq_api_key}",
                "Content-Type": "application/json",
            },
            json={
                "model": settings.groq_model,
                "messages": [
                    {"role": "system", "content": SYSTEM_PROMPT},
                    {"role": "user", "content": prompt},
                ],
                "temperature": 0.2,
                "response_format": {"type": "json_object"},
            },
        )
        resp.raise_for_status()
        data = resp.json()
        return data["choices"][0]["message"]["content"], settings.groq_model


async def call_gemini(prompt: str, settings: Settings) -> tuple[str, str]:
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.gemini_model}:generateContent"
    )
    async with httpx.AsyncClient(timeout=35.0) as client:
        resp = await client.post(
            url,
            params={"key": settings.gemini_api_key},
            json={
                "system_instruction": {"parts": [{"text": SYSTEM_PROMPT}]},
                "contents": [{"role": "user", "parts": [{"text": prompt}]}],
                "generationConfig": {
                    "temperature": 0.2,
                    "responseMimeType": "application/json",
                },
            },
        )
        resp.raise_for_status()
        data = resp.json()
        text = data["candidates"][0]["content"]["parts"][0]["text"]
        return text, settings.gemini_model


async def call_openrouter(prompt: str, settings: Settings) -> tuple[str, str]:
    async with httpx.AsyncClient(timeout=35.0) as client:
        resp = await client.post(
            "https://openrouter.ai/api/v1/chat/completions",
            headers={
                "Authorization": f"Bearer {settings.openrouter_api_key}",
                "Content-Type": "application/json",
            },
            json={
                "model": settings.openrouter_model,
                "messages": [
                    {"role": "system", "content": SYSTEM_PROMPT},
                    {"role": "user", "content": prompt},
                ],
                "temperature": 0.2,
            },
        )
        resp.raise_for_status()
        data = resp.json()
        return data["choices"][0]["message"]["content"], settings.openrouter_model
