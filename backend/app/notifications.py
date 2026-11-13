"""Email sending behind a small interface. Sync for now; wrap in a Celery task when the worker is added."""
import smtplib
from email.message import EmailMessage
from typing import Optional

from .config import settings

outbox: list = []  # captured when email_backend == "memory" (tests/dev)


def send_email(to: str, subject: str, body: str, attachments: Optional[list] = None):
    """attachments: [(filename, bytes, mime_subtype)]"""
    if settings.email_backend == "memory":
        outbox.append({"to": to, "subject": subject, "body": body,
                       "attachments": [a[0] for a in (attachments or [])]})
        return
    msg = EmailMessage()
    msg["From"], msg["To"], msg["Subject"] = settings.email_from, to, subject
    msg.set_content(body)
    for name, data, sub in attachments or []:
        msg.add_attachment(data, maintype="application", subtype=sub, filename=name)
    with smtplib.SMTP(settings.smtp_host, settings.smtp_port) as s:
        s.send_message(msg)


def safe_send(to, subject, body, attachments=None):
    """Notifications must never break payment/booking flows. With email_async the send is queued on
    Celery (retried with backoff there); if the broker is unreachable we fall back to sending inline."""
    if settings.email_async:
        try:
            import base64
            from .tasks import send_email_task
            enc = [[n, base64.b64encode(d).decode(), sub] for n, d, sub in (attachments or [])]
            send_email_task.apply_async((to, subject, body, enc), retry=False)
            return
        except Exception:  # noqa: BLE001
            pass
    try:
        send_email(to, subject, body, attachments)
    except Exception:  # noqa: BLE001
        pass
