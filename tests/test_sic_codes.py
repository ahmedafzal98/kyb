"""data/sic_codes.json (plain-English SIC phrases) and scripts/review_sic.py."""
import json
import re
import shutil
from pathlib import Path

import pytest

from scripts import review_sic

ROOT = Path(__file__).resolve().parent.parent
DATA = json.loads((ROOT / "data" / "sic_codes.json").read_text(encoding="utf-8"))
OFFICIAL = json.loads((ROOT / "data" / "sic_risk.json").read_text(encoding="utf-8"))["descriptions"]
CODES = DATA["codes"]

SECTION_DIVISIONS = {"A": (1, 3), "B": (5, 9), "C": (10, 33), "D": (35, 35), "E": (36, 39), "F": (41, 43),
                     "G": (45, 47), "H": (49, 53), "I": (55, 56), "J": (58, 63), "K": (64, 66), "L": (68, 68),
                     "M": (69, 75), "N": (77, 82), "O": (84, 84), "P": (85, 85), "Q": (86, 88), "R": (90, 93),
                     "S": (94, 96), "T": (97, 98), "U": (99, 99)}
AMERICAN = re.compile(r"\b\w*(ize|izes|ized|izing|ization|yze|color|center|fiber|liter|meter|aluminum|"
                      r"jewelry|tire|gray|catalog|defense|license)\b", re.I)


def test_every_sic_2007_code_has_a_phrase_and_the_official_text():
    assert set(CODES) == set(OFFICIAL)
    assert len(CODES) == 731
    for code, c in CODES.items():
        assert c["official"] == OFFICIAL[code], code


def test_each_code_is_in_the_right_section():
    assert list(DATA["sections"]) == list(SECTION_DIVISIONS)
    for code, c in CODES.items():
        low, high = SECTION_DIVISIONS[c["section"]]
        assert low <= int(code[:2]) <= high, code


@pytest.mark.parametrize("code", sorted(CODES))
def test_phrase_rules(code):
    plain = CODES[code]["plain"]
    first = plain.split()[0].rstrip(",")
    assert re.fullmatch(r"[A-Z][a-z]+s|Is", first), f"{code}: starts with a verb: {plain}"
    assert len(plain.split()) <= 15, f"{code}: at most 15 words: {plain}"
    assert not AMERICAN.search(plain), f"{code}: British English: {plain}"
    assert not plain.endswith("."), f"{code}: a phrase, not a sentence: {plain}"
    assert isinstance(CODES[code]["reviewed"], bool)


def test_the_vague_codes():
    vague = {code for code, c in CODES.items() if c["vague"]}
    assert vague == {"82990", "70229", "74909", "74990", "96090", "64209", "64999", "68100", "46900",
                     "32990", "46190", "63990", "66190"}
    assert CODES["64999"]["plain"] == "Provides other financial services"   # the phrase stays as it is
    assert CODES["47190"]["vague"] is False   # department stores really use it


def test_nothing_is_marked_reviewed_until_a_person_reviews_it():
    assert not any(c["reviewed"] for c in CODES.values())


# ---------- The review script ----------

@pytest.fixture
def copy(tmp_path):
    path = tmp_path / "sic_codes.json"
    shutil.copy(ROOT / "data" / "sic_codes.json", path)
    return path


def test_overview_and_section(copy, capsys):
    assert review_sic.main([], copy) == 0
    out = capsys.readouterr().out
    assert "C    0/259 reviewed  Manufacturing" in out
    assert "0 of 731 reviewed" in out
    assert review_sic.main(["b"], copy) == 0
    out = capsys.readouterr().out
    assert out.startswith("Section B: Mining and quarrying")
    assert "[ ] 05101  Mines coal in deep mines\n          official: Deep coal mines" in out


def test_mark_unmark_and_set(copy, capsys):
    assert review_sic.main(["--mark", "B", "10110"], copy) == 0
    data = review_sic.load(copy)
    assert all(c["reviewed"] for c in data["codes"].values() if c["section"] == "B")
    assert data["codes"]["10110"]["reviewed"] and not data["codes"]["10120"]["reviewed"]
    review_sic.main(["B", "--unreviewed"], copy)
    assert "05101" not in capsys.readouterr().out.split("\n", 2)[2]
    assert review_sic.main(["--unmark", "05101"], copy) == 0
    assert review_sic.load(copy)["codes"]["05101"]["reviewed"] is False
    # A changed phrase needs a new review; the official text never changes
    assert review_sic.main(["--set", "10110", "Grows cereals, pulses and oil seeds"], copy) == 0
    c = review_sic.load(copy)["codes"]["10110"]
    assert c == {**CODES["10110"], "plain": "Grows cereals, pulses and oil seeds", "reviewed": False}


def test_bad_input_is_refused(copy, capsys):
    assert review_sic.main(["Z"], copy) == 1
    assert review_sic.main(["--mark", "12345"], copy) == 1
    assert review_sic.main(["--set", "10110", "  "], copy) == 1
    assert review_sic.load(copy) == DATA   # nothing was written
