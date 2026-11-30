"""Deployment settings, read only from environment variables (or .env), with safe defaults
for running on your own computer. Every variable is listed in .env.example.
"""
import os

from dotenv import load_dotenv

LOCAL_CORS_ORIGINS = ("http://localhost:3000",)
DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 8000
# The API cannot do anything useful without these in production
REQUIRED_IN_PRODUCTION = ("COMPANIES_HOUSE_API_KEY",)


def load_env() -> None:
    """Read .env if there is one. Real environment variables win over the file."""
    load_dotenv(override=False)


def is_production() -> bool:
    return os.getenv("KYB_ENV", "").strip().lower() == "production"


def cors_origins() -> list[str]:
    """KYB_CORS_ORIGINS: comma-separated origins allowed to call the API from a browser.
    Unset: the local website in development, none in production (the website calls the API
    from its server, so a browser never needs to)."""
    value = os.getenv("KYB_CORS_ORIGINS")
    if value is not None:
        return [o.strip().rstrip("/") for o in value.split(",") if o.strip()]
    return [] if is_production() else list(LOCAL_CORS_ORIGINS)


def api_host() -> str:
    return os.getenv("KYB_API_HOST") or DEFAULT_HOST


def api_port() -> int:
    value = os.getenv("KYB_API_PORT")
    if not value:
        return DEFAULT_PORT
    try:
        port = int(value)
    except ValueError:
        raise RuntimeError(f"KYB_API_PORT must be a number, not '{value}'") from None
    if not 0 < port < 65536:
        raise RuntimeError(f"KYB_API_PORT must be between 1 and 65535, not {port}")
    return port


def missing_secrets() -> list[str]:
    """Required variables that are not set. Always empty outside production."""
    if not is_production():
        return []
    return [name for name in REQUIRED_IN_PRODUCTION if not os.getenv(name, "").strip()]


def check_production() -> None:
    """Refuse to start in production without the required secrets."""
    missing = missing_secrets()
    if missing:
        raise RuntimeError("KYB_ENV=production but these are not set: " + ", ".join(missing)
                           + ". See .env.example.")
