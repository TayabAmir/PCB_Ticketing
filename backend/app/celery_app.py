from celery import Celery

from .config import settings

celery = Celery("pcb", broker=settings.redis_url, backend=None, include=["app.tasks"])
celery.conf.update(
    task_serializer="json",
    accept_content=["json"],
    timezone="UTC",
    broker_connection_retry_on_startup=True,
    task_acks_late=True,
    beat_schedule={
        "expire-stale-bookings": {
            "task": "app.tasks.expire_stale_bookings",
            "schedule": float(settings.expiry_sweep_seconds),
        },
    },
)
