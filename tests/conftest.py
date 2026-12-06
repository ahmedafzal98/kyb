"""Shared test setup."""
import pytest


@pytest.fixture(autouse=True)
def no_local_sanctions_list(tmp_path, monkeypatch):
    """Tests never read the real local UK Sanctions List; sanctions tests make their own."""
    monkeypatch.setenv("KYB_SANCTIONS_DIR", str(tmp_path / "no-sanctions-list"))


@pytest.fixture(autouse=True)
def no_real_api_keys(tmp_path, monkeypatch):
    """Tests never read or write the real API key store."""
    monkeypatch.setenv("KYB_DATA_DIR", str(tmp_path / "data"))


@pytest.fixture(autouse=True)
def local_environment(monkeypatch):
    """Tests start in local mode, whatever the shell has set; production tests set it."""
    for name in ("KYB_ENV", "KYB_CORS_ORIGINS", "KYB_API_HOST", "KYB_API_PORT",
                 "KYB_ALERT_SMTP_HOST", "KYB_ALERT_SMTP_PORT", "KYB_ALERT_SMTP_USER",
                 "KYB_ALERT_SMTP_PASSWORD", "KYB_ALERT_TO", "KYB_ALERT_FROM"):
        monkeypatch.delenv(name, raising=False)
