from fastapi import FastAPI
from fastapi.responses import JSONResponse
from sqlalchemy.exc import TimeoutError as SATimeout

from .payments.routes import router as payments_router
from .gates import router as gates_router
from .reports import router as reports_router
from .routers import router
from .tickets import router as tickets_router

from fastapi.middleware.cors import CORSMiddleware

from .config import settings

prod = settings.env == "production"
app = FastAPI(title="PCB Ticketing API", docs_url=None if prod else "/docs",
              redoc_url=None, openapi_url=None if prod else "/openapi.json")

_origins = [o.strip() for o in settings.cors_origins.split(",") if o.strip()]
if _origins:
    app.add_middleware(CORSMiddleware, allow_origins=_origins, allow_credentials=False,
                       allow_methods=["GET", "POST", "PUT"], allow_headers=["Authorization", "Content-Type", "Idempotency-Key"])


@app.middleware("http")
async def security_headers(request, call_next):
    resp = await call_next(request)
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("X-Frame-Options", "DENY")
    resp.headers.setdefault("Referrer-Policy", "no-referrer")
    resp.headers.setdefault("Cache-Control", "no-store")
    if prod:
        resp.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    return resp

@app.exception_handler(SATimeout)
async def busy(request, exc):
    """All database connections are in use: tell the client to retry instead of failing with a 500."""
    return JSONResponse({"detail": "The system is busy. Please try again in a moment."}, status_code=503,
                        headers={"Retry-After": "2"})


app.include_router(router, prefix="/api")
app.include_router(payments_router, prefix="/api")
app.include_router(tickets_router, prefix="/api")
app.include_router(gates_router, prefix="/api")
app.include_router(reports_router, prefix="/api")


@app.get("/health")
def health():
    return {"ok": True}
