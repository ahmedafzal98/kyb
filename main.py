"""Command line entry point.

Use:
    python3 main.py check 00445790
    python3 main.py check 00445790 --json
    python3 main.py check 00445790 --raw
    python3 main.py check 00445790 --no-cache
    python3 main.py search tesco
    python3 main.py golden [--no-cache]
    python3 main.py cache clear
    python3 main.py sanctions update
    python3 main.py apikey create NAME | apikey list | apikey delete NAME
    python3 main.py serve   (web API, one worker)
"""
import argparse
import json
import re
import sys

from kyb.client import CompaniesHouseError
from kyb.golden import load_golden, run_golden
from kyb.profile import format_age
from kyb import retention, runtime, sanctions
from kyb.apikeys import KeyStore
from kyb.cache import ResponseCache
from kyb.feedback import FeedbackStore
from kyb.waitlist import WaitlistStore
from kyb.search import rank_results
from kyb.service import build_report, create_client, fetch_raw

def print_company(c: dict) -> None:
    print(f"Company: {c['company_name']} ({c['company_number']}) | {c['company_status'] or 'status unknown'}")

    def show(label: str, value) -> None:
        print(f" - {label}: {value if value not in (None, '') else 'not available'}")

    def due(filing: dict) -> str:
        return f"{filing['next_due'] or 'not available'}{' (OVERDUE)' if filing['overdue'] else ''}"

    def yes_no(value: bool) -> str:
        return "yes" if value else "no"

    print("\nCompany profile:")
    show("Type", c["type"])
    age = "" if c["age_months"] is None else f" ({format_age(c['age_months'])} old)"
    show("Created", f"{c['date_of_creation'] or 'not available'}{age}")
    show("Registered office", c["registered_office_address"])
    show("SIC codes", "; ".join(f"{s['code']} {s['description']}" for s in c["sic_descriptions"]))
    show("Last accounts made up to", c["accounts"]["last_made_up_to"])
    show("Next accounts due", due(c["accounts"]))
    show("Next confirmation statement due", due(c["confirmation_statement"]))
    show("Registered office in dispute", yes_no(c["registered_office_is_in_dispute"]))
    show("Registered office undeliverable", yes_no(c["undeliverable_registered_office_address"]))
    show("Insolvency history", yes_no(c["has_insolvency_history"]))
    show("Has been liquidated", yes_no(c["has_been_liquidated"]))
    if c["previous_company_names"]:
        print(f"\nPrevious names ({len(c['previous_company_names'])}):")
        for n in c["previous_company_names"]:
            print(f" - {n['name']} | {n['effective_from']} to {n['ceased_on']}")


def control_text(control: list[str]) -> str:
    """Make codes readable: 'ownership-of-shares-75-to-100-percent' -> '... shares 75-100%'."""
    text = ", ".join(control).replace("-", " ")
    return re.sub(r"(\d+) to (\d+) percent", r"\1-\2%", text)


def print_tree(node: dict) -> None:
    parts = [node["company_name"] or "name not available"]
    if node["company_number"]:
        parts[0] += f" ({node['company_number']})"
    if node["status"] and node["status"] != "active":
        parts.append(node["status"])
    if node["control"]:
        parts.append(control_text(node["control"]))
    if node["end"]:
        end = node["end"].replace("_", " ")
        parts.append(f"ends: {end}" + (f" ({node['detail']})" if node["detail"] else ""))
    arrow = "└─ " if node["depth"] else ""
    print(f" {'   ' * max(node['depth'] - 1, 0)}{arrow}{' | '.join(parts)}")
    for child in node["children"]:
        print_tree(child)


def appointments_text(a: dict | None) -> str:
    if a is None:
        return "Other companies: not checked"
    text = f"Other companies: {a['total']}"
    parts = [f"{a[key]} {key}" for key in ("active", "dissolved", "other") if a[key]]
    if parts:
        text += f" ({', '.join(parts)})"
    if a["same_group"]:
        text += f", {a['same_group']} in the same group"
    if a["outside_group"]["new_last_12_months"]:
        text += f", {a['outside_group']['new_last_12_months']} new outside the group in 12 months"
    if a["short_appointments"]:
        text += f", {a['short_appointments']} short"
    return text


def print_report(r: dict) -> None:
    risk = r["risk"]
    print(f"RISK: {risk['level'].upper()} | score {risk['score']} of 100")
    print(f"{risk['explanation']}\n")

    print_company(r["company"])

    print(f"\nActive officers ({len(r['active_officers'])} of {r['total_officers']} total):")
    for o in r["active_officers"]:
        print(f" - {o['name']} | {o['role']} | appointed: {o['appointed_on']}")
        print(f"   {appointments_text(o['appointments'])}")
        if o["identity_verification"] == "not_yet_due":
            print(f"   ℹ️  identity verification due by {o['identity_verification_due_on']} (0 points)")
        elif o["identity_verification"] == "incomplete":
            print("   ℹ️  identity verification is not complete; no due date given (0 points)")
    for note in r["officer_check_notes"]:
        print(f" Note: {note}")

    print(f"\nActive PSC ({len(r['active_pscs'])}):")
    for p in r["active_pscs"]:
        print(f" - {p['name']} | {p['role']}")

    if r["psc_statements"]:
        print(f"\nPSC statements ({len(r['psc_statements'])}):")
        for s in r["psc_statements"]:
            print(f" - {s.get('statement')} | notified: {s.get('notified_on')}")

    if r["exemptions"]:
        print(f"\nExemptions ({len(r['exemptions'])}):")
        for e in r["exemptions"]:
            print(f" - {e['type']} | since: {e['since']}")

    t = r["timeline"]
    print(f"\nRecent changes (last {t['months']} months, {len(t['events'])} found):")
    for e in t["events"][:10]:
        print(f" - {e['date']} | {e['kind'].replace('_', ' ')} | {e['description']}")
    if not t["events"]:
        print(" - none")
    if t["capped"]:
        print(f" Note: only {t['pages_read']} pages of filings were read; older changes may be missing")

    print("\nOwnership chain:")
    print_tree(r["ownership"])
    print(f"\nOwnership summary: {r['ownership_summary']}")

    print(f"\nSanctions: {r['sanctions']['summary']}")

    if r["red_flags"]:
        print(f"\n🚩 Red flags ({len(r['red_flags'])}):")
        for flag in r["red_flags"]:
            print(f" - [{flag['severity']}] {flag['code']} ({flag['points']} points): {flag['reason']}")
    else:
        print("\n✅ No red flags found")

    if r["api_calls"] is not None:
        print(f"\nAPI calls used: {r['api_calls']}")
    source = r.get("data_source")
    if source:
        print(data_source_text(source))
    for label, key in (("Jurisdiction list", "jurisdiction_list"), ("SIC risk list", "sic_list")):
        print(f"{label}: {r[key]['version']} (last reviewed {r[key]['last_reviewed']})")

    print("\nLimitations:")
    for text in r["limitations"]:
        print(f" - {text}")
    print(f"\nReport generated at: {r['generated_at']}")


def data_source_text(s: dict) -> str:
    when = s["oldest_fetched_at"]
    if s["newest_fetched_at"] != when:
        when = f"between {when} and {s['newest_fetched_at']}"
    cache = "" if s["file_cache"] else " (file cache not used)"
    return (f"Data: {s['cached_responses']} responses from the cache, {s['api_requests']} requests "
            f"to Companies House{cache}; fetched from Companies House {when or 'not at all'}")


def print_golden(rows: list[dict]) -> None:
    print(f"{'Number':<9} {'Company':<38} {'Expected':<9} {'Actual':<7} {'Score':>5} {'Calls':>5}  Match")
    for r in rows:
        score = "-" if r["score"] is None else r["score"]
        calls = "-" if r["api_calls"] is None else r["api_calls"]
        print(f"{r['company_number']:<9} {r['name'][:38]:<38} {r['expected_level']:<9} "
              f"{r['actual'] or '-':<7} {score:>5} {calls:>5}  {'yes' if r['match'] else 'NO'}")
        if r["error"]:
            print(f"          error: {r['error']}")
        if r.get("missing_flags"):
            print(f"          missing flags: {', '.join(r['missing_flags'])}")
    print(f"\n{sum(r['match'] for r in rows)} of {len(rows)} match")


def serve_api(host: str, port: int) -> None:
    """One worker only: the Companies House rate limiter is per process. The access log is
    off because it would show search text; the API logs its own privacy-safe lines."""
    import logging

    import uvicorn

    from kyb.api import create_app
    runtime.check_production()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(message)s")
    uvicorn.run(create_app(), host=host, port=port, workers=1, access_log=False)


def print_cleanup(removed: dict[str, int], limits: dict) -> None:
    print(f"Feedback older than {limits['feedback_months']} months: {removed['feedback']} removed")
    print(f"Waitlist sign-ups older than {limits['waitlist_months']} months: {removed['waitlist']} removed")
    print(f"Expired cache entries: {removed['cache']} removed")


FEEDBACK_TITLES = {"purpose": "Why are you checking this company?",
                   "useful": "Was this report useful?",
                   "useful_comment": "Comments (by Yes/No answer)"}


def print_feedback_stats(rows: list[dict], waitlist: dict[str, int] | None = None) -> None:
    for kind, title in FEEDBACK_TITLES.items():
        print(title)
        for row in (r for r in rows if r["kind"] == kind):
            print(f"  {row['answer']:<12} {row['count']:>5}")
    if waitlist is not None:
        print(f"Waitlist: {sum(waitlist.values())} email addresses")
        for interest, count in waitlist.items():
            print(f"  {interest:<12} {count:>5}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Companies House KYB checker")
    sub = parser.add_subparsers(dest="command", required=True)
    check = sub.add_parser("check", help="Run a KYB check on a company")
    check.add_argument("number")
    output = check.add_mutually_exclusive_group()
    output.add_argument("--json", action="store_true", help="Print the report as JSON")
    output.add_argument(
        "--raw", action="store_true",
        help="Debugging: print the raw API data (includes personal data; read from or saved "
             "to the file cache unless --no-cache)",
    )
    check.add_argument("--no-cache", action="store_true", help="Do not read or write the file cache")
    sub.add_parser("search", help="Search for a company by name").add_argument("query")
    golden = sub.add_parser("golden", help="Check the golden set against the live API")
    golden.add_argument("--json", action="store_true", help="Print the results as JSON")
    golden.add_argument("--no-cache", action="store_true", help="Do not read or write the file cache")
    sanc = sub.add_parser("sanctions", help="Manage the local copy of the UK Sanctions List")
    sanc.add_argument("action", choices=["update"], help="update: download the latest official list")
    keys = sub.add_parser("apikey", help="Manage API keys for the web API")
    keys.add_argument("action", choices=["create", "list", "delete"])
    keys.add_argument("name", nargs="?", help="The key's name (for create and delete)")
    serve = sub.add_parser("serve", help="Start the web API (one worker only)")
    serve.add_argument("--host", help="Default: KYB_API_HOST, or 127.0.0.1")
    serve.add_argument("--port", type=int, help="Default: KYB_API_PORT, or 8000")
    sub.add_parser("cleanup", help="Delete data older than the privacy policy allows (run daily)")
    cache = sub.add_parser("cache", help="Manage the local response cache")
    cache.add_argument("action", choices=["clear"], help="clear: delete all cached responses")
    fb = sub.add_parser("feedback", help="Answers from the report page")
    fb.add_argument("action", choices=["stats"], help="stats: counts per answer")
    wl = sub.add_parser("waitlist", help="Email addresses on the waitlist")
    wl.add_argument("action", choices=["list", "delete"], help="list, or delete one (for deletion requests)")
    wl.add_argument("email", nargs="?", help="The address to delete")
    args = parser.parse_args()
    if args.command != "check":  # check reads .env itself, and --raw --no-cache opens no files
        runtime.load_env()

    try:
        if args.command == "check":
            client = create_client(use_cache=not args.no_cache)
            report = (fetch_raw(args.number, client) if args.raw
                      else build_report(args.number, client=client))
            if not report:
                print(f"Company '{args.number}' not found", file=sys.stderr if args.json or args.raw else sys.stdout)
                return 1
            if args.json or args.raw:
                print(json.dumps(report, indent=2, ensure_ascii=False))
            else:
                print_report(report)

        elif args.command == "search":
            for c in rank_results(args.query, create_client().search_companies(args.query)):
                print(f" - {c.get('title')} | {c.get('company_number')} | {c.get('company_status')}")

        elif args.command == "golden":
            use_cache = not args.no_cache
            rows = run_golden(load_golden(),
                              lambda n: build_report(n, client=create_client(use_cache=use_cache)))
            if args.json:
                print(json.dumps(rows, indent=2, ensure_ascii=False))
            else:
                print_golden(rows)

        elif args.command == "sanctions":
            meta = sanctions.update()
            print(f"Downloaded the UK Sanctions List published on {meta['published_on']} "
                  f"({meta['designations']} people and entities) to {sanctions.sanctions_dir()}")

        elif args.command == "apikey":
            store = KeyStore()
            if args.action == "list":
                for k in store.list():
                    print(f" - {k['name']} | created {k['created_at']}")
            elif not args.name:
                print("Give the key a name, for example: apikey create acme-ltd", file=sys.stderr)
                return 1
            elif args.action == "create":
                key = store.create(args.name)
                print(f"API key for '{args.name}' (shown only once; store it safely):\n{key}")
            elif not store.delete(args.name):
                print(f"No key named '{args.name}'", file=sys.stderr)
                return 1
            else:
                print(f"Deleted the key '{args.name}'")

        elif args.command == "serve":
            serve_api(args.host or runtime.api_host(), args.port or runtime.api_port())

        elif args.command == "cleanup":
            print_cleanup(retention.cleanup(), retention.load_retention())

        elif args.command == "feedback":
            print_feedback_stats(FeedbackStore().stats(), WaitlistStore().counts())

        elif args.command == "waitlist":
            store = WaitlistStore()
            if args.action == "list":
                rows = store.list()
                for row in rows:
                    print(f" - {row['email']} | {row['interest']} | {row['date']}")
                print(f"{len(rows)} on the waitlist")
            elif not args.email:
                print("Give the address to delete, for example: waitlist delete name@example.com", file=sys.stderr)
                return 1
            elif store.delete(args.email):
                print("Deleted that address from the waitlist")
            else:
                print("That address is not on the waitlist", file=sys.stderr)
                return 1

        elif args.command == "cache":
            print(f"Deleted the cache ({ResponseCache().clear()} responses)")

    except (CompaniesHouseError, RuntimeError, OSError, ValueError) as e:
        print(f"Error: {e}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
