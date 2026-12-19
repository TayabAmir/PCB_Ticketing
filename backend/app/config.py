from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    projection_reads: bool = False
    tickets_url: str = "http://tickets:3000"
    orders_url: str = "http://orders:3000"
    projection_token: str = ""
    database_url: str = "postgresql+psycopg://pcb:pcb@localhost:5433/pcb"
    jwt_secret: str = "dev-secret-change-me-dev-secret-change-me"
    jwt_expire_minutes: int = 60 * 12
    org_name: str = "Pakistan Cricket Board"
    site_name: str = "Pakistan Cricket Tickets"
    db_pool_size: int = 10  # connections kept per worker process
    db_max_overflow: int = 10  # extra connections allowed per worker under bursts
    db_pool_timeout: int = 10  # seconds a request waits for a connection before answering "busy" (503)
    reservation_ttl_minutes: int = 10
    max_tickets_per_booking: int = 6
    payment_provider: str = "mock"  # mock | safepay
    payment_methods: str = "card,jazzcash,easypaisa,raast"  # enabled methods, in display order; remove one to switch it off
    demo_seed_password: str = ""
    demo_mode: bool = False  # public prototype: simulated payments allowed, banner shown, sample data can be reset. Never use with real customers
    webhook_secret: str = "dev-webhook-secret-dev-webhook-secret"
    public_base_url: str = "http://localhost:3000"  # where the mock checkout page lives (web app)
    env: str = "production"  # production | dev. Defaults to production so default secrets are refused unless ENV=dev is set explicitly
    offline_manifest_enabled: bool = False  # lets gate devices download all valid QR tokens; enable only for offline-capable gates
    cors_origins: str = ""  # comma-separated; empty = none
    trust_proxy: bool = False  # honour X-Forwarded-For (only behind a trusted reverse proxy)
    rate_limit_backend: str = "redis"  # redis | memory
    rate_auth_per_min: int = 10  # register/login per IP
    rate_login_per_email: int = 8  # failed+ok attempts per email per 5 min
    rate_booking_per_min: int = 10  # booking/pay per user
    rate_scan_per_min: int = 240  # per operator
    rate_webhook_per_min: int = 600  # per IP
    rate_public_per_min: int = 120  # browse endpoints per IP
    redis_url: str = "redis://localhost:6380/0"
    email_async: bool = False  # True: send emails via Celery worker
    expiry_sweep_seconds: int = 30
    cnic_key: str = "2V2namtHxeel_9YFXRU71SkQzlVC-qj9J5V2yYJzzQA="  # Fernet key (encrypts CNICs at rest)
    cnic_hash_key: str = "dev-cnic-hash-key-dev-cnic-hash-key"  # HMAC key for uniqueness lookups
    qr_secret: str = "dev-qr-secret-change-me-dev-qr-secret"
    email_backend: str = "smtp"  # smtp | memory
    email_from: str = "tickets@pcb-ticketing.local"
    smtp_host: str = "localhost"
    smtp_port: int = 1026
    safepay_api_key: str = ""
    safepay_base_url: str = "https://sandbox.api.getsafepay.com"

    model_config = SettingsConfigDict(env_file=".env")


_INSECURE = {"jwt_secret": "dev-secret-change-me-dev-secret-change-me", "qr_secret": "dev-qr-secret-change-me-dev-qr-secret",
             "webhook_secret": "dev-webhook-secret-dev-webhook-secret",
             "cnic_key": "2V2namtHxeel_9YFXRU71SkQzlVC-qj9J5V2yYJzzQA=", "cnic_hash_key": "dev-cnic-hash-key-dev-cnic-hash-key"}


def validate_for_production(s: Settings):
    """Refuse to boot in production with default secrets or mock payments."""
    if s.env != "production":
        return
    bad = [k for k, v in _INSECURE.items() if getattr(s, k) == v or len(getattr(s, k)) < 32]
    if bad:
        raise RuntimeError(f"Insecure/default secrets in production (need >=32 chars): {', '.join(bad)}")
    if s.payment_provider == "mock" and not s.demo_mode:
        raise RuntimeError("PAYMENT_PROVIDER=mock is not allowed in production (set DEMO_MODE=true for a public demo)")
    if s.rate_limit_backend != "redis":
        raise RuntimeError("RATE_LIMIT_BACKEND must be redis in production")


settings = Settings()
validate_for_production(settings)
