import base64

from .celery_app import celery
from .db import SessionLocal


@celery.task(name="app.tasks.expire_stale_bookings")
def expire_stale_bookings() -> int:
    """Release seats held by unpaid reservations past their deadline. Safe to run concurrently/repeatedly:
    each booking is claimed with a conditional status update."""
    from . import services
    with SessionLocal() as db:
        return services.expire_stale(db)


@celery.task(name="app.tasks.send_email", autoretry_for=(Exception,), retry_backoff=True, max_retries=5)
def send_email_task(to, subject, body, attachments=None):
    from . import notifications
    atts = [(n, base64.b64decode(d), sub) for n, d, sub in (attachments or [])]
    notifications.send_email(to, subject, body, atts)
