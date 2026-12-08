import os
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parents[2]
load_dotenv(ROOT / "backend" / ".env", override=False, interpolate=False)

STORAGE_NAMES = {
    "local": "Local SQLite", "azure": "Azure Blob Storage",
    "gcs": "Google Cloud Storage", "s3": "Amazon S3",
}
LLM_NAMES = {
    "demo": "Built-in summary", "ollama": "Local Ollama", "openai": "OpenAI",
    "azure": "Azure OpenAI", "gemini": "Google Gemini", "bedrock": "Amazon Bedrock",
    "compatible": "OpenAI-compatible service",
}


class ConfigurationError(RuntimeError):
    pass


def setting(name: str, default: str = "") -> str:
    return os.environ.get(name, default).strip()


def required(name: str) -> str:
    value = setting(name)
    if not value:
        raise ConfigurationError(f"Set {name} in backend/.env and restart Porter.")
    return value


def selected(name: str, choices: dict[str, str], default: str) -> str:
    value = setting(name, default).lower()
    if value not in choices:
        raise ConfigurationError(f"Choose one of {', '.join(choices)} for {name}.")
    return value


def storage_provider() -> str:
    return selected("PORTER_STORAGE_PROVIDER", STORAGE_NAMES, "local")


def llm_provider() -> str:
    return selected("PORTER_LLM_PROVIDER", LLM_NAMES, "demo")
