"""Guards against committing secrets, the cache or the sanctions list (personal data)."""
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent


def in_git_repo() -> bool:
    if not shutil.which("git"):
        return False
    return subprocess.run(["git", "rev-parse", "--is-inside-work-tree"], cwd=ROOT,
                          capture_output=True).returncode == 0


@pytest.mark.skipif(not in_git_repo(), reason="git is not available, or this is not a git repository")
@pytest.mark.parametrize("path", [".env", ".cache/responses.sqlite3", ".cache/anything",
                                  "data/sanctions/UK-Sanctions-List.xml", "data/sanctions/index.json",
                                  ".data/api_keys.sqlite3", "web/.env.local", "web/node_modules/next/package.json",
                                  "web/.next/static/chunk.js"])
def test_secrets_and_cache_are_ignored_by_git(path):
    result = subprocess.run(["git", "check-ignore", "-q", "--no-index", path], cwd=ROOT)
    assert result.returncode == 0, f"{path} is not ignored by git: check .gitignore"


@pytest.mark.skipif(not in_git_repo(), reason="git is not available, or this is not a git repository")
def test_the_website_env_example_is_not_ignored():
    result = subprocess.run(["git", "check-ignore", "-q", "--no-index", "web/.env.example"], cwd=ROOT)
    assert result.returncode == 1, "web/.env.example should be committed"
