import os
from dataclasses import dataclass

from dotenv import load_dotenv

DEFAULT_BASE_URL = "https://api.company-information.service.gov.uk"


@dataclass(frozen=True)
class Settings:
    api_key: str
    base_url: str = DEFAULT_BASE_URL
    timeout: float = 10.0


def load_settings() -> Settings:
    load_dotenv()  
    api_key = os.getenv("COMPANIES_HOUSE_API_KEY")
    if not api_key:
        raise RuntimeError(
            "COMPANIES_HOUSE_API_KEY is not set, Create .env file."
        )
    return Settings(
        api_key=api_key,
        base_url=os.getenv("COMPANIES_HOUSE_BASE_URL", DEFAULT_BASE_URL),
        timeout=float(os.getenv("COMPANIES_HOUSE_TIMEOUT", "10")),
    )