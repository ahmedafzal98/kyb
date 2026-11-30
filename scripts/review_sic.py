"""Review the plain-English SIC code phrases in data/sic_codes.json, section by section.

    .venv/bin/python scripts/review_sic.py                    sections, with how many are reviewed
    .venv/bin/python scripts/review_sic.py C                  every code in section C
    .venv/bin/python scripts/review_sic.py C --unreviewed     only the codes still to review
    .venv/bin/python scripts/review_sic.py --mark C           mark all of section C reviewed
    .venv/bin/python scripts/review_sic.py --mark 10110 10120 mark single codes reviewed
    .venv/bin/python scripts/review_sic.py --unmark 10110     back to not reviewed
    .venv/bin/python scripts/review_sic.py --set 10110 "Grows cereals ..."
                                                              change a phrase (it becomes not reviewed)

Only "plain" and "reviewed" are ever changed; "official" stays as Companies House wrote it.
"""
import argparse
import json
import sys
from pathlib import Path

FILE = Path(__file__).resolve().parent.parent / "data" / "sic_codes.json"


def load(path: Path = FILE) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def save(data: dict, path: Path = FILE) -> None:
    path.write_text(json.dumps(data, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")


def overview(data: dict) -> str:
    lines = []
    for letter, title in data["sections"].items():
        codes = [c for c in data["codes"].values() if c["section"] == letter]
        done = sum(c["reviewed"] for c in codes)
        lines.append(f"{letter}  {done:>3}/{len(codes):<3} reviewed  {title}")
    total = len(data["codes"])
    done = sum(c["reviewed"] for c in data["codes"].values())
    lines.append(f"\n{done} of {total} reviewed. Show a section with: review_sic.py <letter>")
    return "\n".join(lines)


def show(data: dict, letter: str, unreviewed_only: bool = False) -> str:
    letter = letter.upper()
    if letter not in data["sections"]:
        raise ValueError(f"No section '{letter}': use A to U")
    lines = [f"Section {letter}: {data['sections'][letter]}", ""]
    for code, c in data["codes"].items():
        if c["section"] != letter or (unreviewed_only and c["reviewed"]):
            continue
        mark = "[x]" if c["reviewed"] else "[ ]"
        vague = "  (vague: the report says this tells little)" if c.get("vague") else ""
        lines += [f"{mark} {code}  {c['plain']}{vague}", f"          official: {c['official']}"]
    return "\n".join(lines)


def targets(data: dict, items: list[str]) -> list[str]:
    """Codes named directly, or every code in a named section."""
    codes = []
    for item in items:
        if item.upper() in data["sections"]:
            codes += [code for code, c in data["codes"].items() if c["section"] == item.upper()]
        elif item in data["codes"]:
            codes.append(item)
        else:
            raise ValueError(f"'{item}' is neither a section (A to U) nor a SIC code in the file")
    return codes


def set_reviewed(data: dict, items: list[str], value: bool) -> int:
    codes = targets(data, items)
    for code in codes:
        data["codes"][code]["reviewed"] = value
    return len(codes)


def set_plain(data: dict, code: str, text: str) -> None:
    if code not in data["codes"]:
        raise ValueError(f"'{code}' is not a SIC code in the file")
    text = text.strip()
    if not text:
        raise ValueError("The phrase is empty")
    data["codes"][code]["plain"] = text
    data["codes"][code]["reviewed"] = False   # a new phrase needs a new review


def main(argv: list[str] | None = None, path: Path = FILE) -> int:
    parser = argparse.ArgumentParser(description="Review the plain-English SIC code phrases")
    parser.add_argument("section", nargs="?", help="A section letter (A to U) to show")
    parser.add_argument("--unreviewed", action="store_true", help="Show only codes not yet reviewed")
    parser.add_argument("--mark", nargs="+", metavar="CODE_OR_SECTION", help="Mark reviewed")
    parser.add_argument("--unmark", nargs="+", metavar="CODE_OR_SECTION", help="Mark not reviewed")
    parser.add_argument("--set", nargs=2, metavar=("CODE", "PHRASE"), help="Change a phrase")
    args = parser.parse_args(argv)
    data = load(path)
    try:
        if args.mark or args.unmark or args.set:
            if args.mark:
                print(f"Marked {set_reviewed(data, args.mark, True)} reviewed")
            if args.unmark:
                print(f"Marked {set_reviewed(data, args.unmark, False)} not reviewed")
            if args.set:
                set_plain(data, *args.set)
                print(f"Changed {args.set[0]}; it is now not reviewed")
            save(data, path)
        elif args.section:
            print(show(data, args.section, args.unreviewed))
        else:
            print(overview(data))
    except ValueError as e:
        print(f"Error: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
