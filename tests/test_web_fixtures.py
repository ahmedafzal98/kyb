"""The website's flag fixture must match what the engine raises today."""
import json
import re
from pathlib import Path

from scripts.make_web_fixtures import BUSINESS_OUT, OUT, build, build_business


def test_fixture_is_up_to_date():
    assert json.loads(OUT.read_text(encoding="utf-8")) == build(), (
        "Run .venv/bin/python scripts/make_web_fixtures.py")


def test_fixture_has_every_flag_code():
    source = (Path(__file__).resolve().parent.parent / "kyb" / "rules.py").read_text(encoding="utf-8")
    codes = set(re.findall(r'make_flag\(\s*"([A-Z_]+)"', source)) | set(re.findall(r'_(?:ownership|owner)_flag\(\s*"([A-Z_]+)"', source))
    codes |= set(re.findall(r'^\s+"([A-Z][A-Z_]+)", "(?:high|medium|low|info)"', source, re.M))
    assert codes <= {f["code"] for f in build()}


def test_business_fixture_is_up_to_date():
    assert json.loads(BUSINESS_OUT.read_text(encoding="utf-8")) == build_business(), (
        "Run .venv/bin/python scripts/make_web_fixtures.py")
