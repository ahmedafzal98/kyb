"""Shared test setup."""
import pytest


@pytest.fixture(autouse=True)
def no_local_sanctions_list(tmp_path, monkeypatch):
    """Tests never read the real local UK Sanctions List; sanctions tests make their own."""
    monkeypatch.setenv("KYB_SANCTIONS_DIR", str(tmp_path / "no-sanctions-list"))
