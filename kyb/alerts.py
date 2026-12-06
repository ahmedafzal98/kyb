"""Short plain-text email alerts for a new waitlist sign-up or feedback answer.

Settings come from environment variables. If the host, the sender or the recipient is
missing, nothing happens. Sending never raises: a mail error is logged as the kind of error
only (never a password or an address) and the visitor's request is not affected. The API
calls these from a background task, after the response has gone.
"""
import logging
import os
import smtplib
from datetime import datetime, timezone
from email.message import EmailMessage

log = logging.getLogger("kyb.alerts")

DEFAULT_PORT = 587
TIMEOUT_SECONDS = 10


def settings() -> dict | None:
    """The SMTP settings, or None when alerts are not set up."""
    host = os.getenv("KYB_ALERT_SMTP_HOST", "").strip()
    sender = os.getenv("KYB_ALERT_FROM", "").strip()
    to = os.getenv("KYB_ALERT_TO", "").strip()
    if not (host and sender and to):
        return None
    try:
        port = int(os.getenv("KYB_ALERT_SMTP_PORT", "").strip() or DEFAULT_PORT)
    except ValueError:
        port = DEFAULT_PORT
    return {"host": host, "port": port, "sender": sender, "to": to,
            "user": os.getenv("KYB_ALERT_SMTP_USER", "").strip(),
            "password": os.getenv("KYB_ALERT_SMTP_PASSWORD", "")}


def _now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")


def _send(subject: str, lines: list[str]) -> None:
    config = settings()
    if config is None:
        return
    try:
        message = EmailMessage()
        message["Subject"] = subject
        message["From"] = config["sender"]
        message["To"] = config["to"]
        message.set_content("\n".join(lines) + "\n")
        if config["port"] == 465:
            server = smtplib.SMTP_SSL(config["host"], config["port"], timeout=TIMEOUT_SECONDS)
        else:
            server = smtplib.SMTP(config["host"], config["port"], timeout=TIMEOUT_SECONDS)
        with server:
            if config["port"] != 465:
                server.starttls()
            if config["user"] and config["password"]:
                server.login(config["user"], config["password"])
            server.send_message(message)
        log.info("alert sent: %s", subject)
    except Exception as error:   # never let a mail problem reach the visitor
        log.warning("alert failed: %s", type(error).__name__)


def waitlist_alert(email: str, interest: str) -> None:
    _send("New waitlist sign-up", [f"Time: {_now()}", f"Interest: {interest}", f"Email: {email}"])


def feedback_alert(kind: str, answer: str, comment: str | None) -> None:
    _send("New feedback answer", [f"Time: {_now()}", f"Question: {kind}", f"Answer: {answer}",
                                  f"Comment: {comment or '(none)'}"])
