"""
NØX - Neural Network Intrusion Detection System
FastAPI Backend Application (Module 03)

Exposes RESTful endpoints for real-time intrusion detection, batch classification,
bounded CSV upload analysis, live SQLite threat event logging, and dashboard telemetry.
"""

import sys
import logging
from pathlib import Path
from contextlib import asynccontextmanager

# Add project root to sys.path
_project_root = Path(__file__).resolve().parent.parent.parent
if str(_project_root) not in sys.path:
    sys.path.insert(0, str(_project_root))

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError

from backend.database.db import init_db
from backend.database.models import DetectionEventDAO
from backend.services.model_service import ModelService
from backend.services.detection_service import DetectionService
from backend.api.routes.health import router as health_router, get_health
from backend.api.routes.detection import router as detection_router
from backend.api.routes.history import router as history_router
from backend.api.schemas.detection_schema import HealthResponseSchema

# Configure backend logging
logs_dir = Path(__file__).resolve().parent.parent / "logs"
logs_dir.mkdir(parents=True, exist_ok=True)
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    handlers=[
        logging.StreamHandler(sys.stdout),
        logging.FileHandler(logs_dir / "nox_backend.log", encoding="utf-8"),
    ],
)
logger = logging.getLogger("NOX.API")


@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    FastAPI Lifespan Context Manager:
    Initializes SQLite schema and loads PyTorch model & preprocessing pipeline
    once during application startup.
    """
    logger.info("Initializing NØX database schema...")
    init_db()

    logger.info("Loading PyTorch model & preprocessing pipeline into memory...")
    model_service = ModelService()
    try:
        model_service.load_artifacts()
    except Exception as e:
        logger.error("Failed to load model artifacts during startup: %s", e, exc_info=True)

    event_dao = DetectionEventDAO()
    detection_service = DetectionService(model_service=model_service, event_dao=event_dao)

    # Attach to app.state for request dependency access
    app.state.model_service = model_service
    app.state.event_dao = event_dao
    app.state.detection_service = detection_service

    logger.info("NØX Intrusion Detection Backend is READY. Listening on interface.")
    logger.info("Configured CORS Origins: %s (Regex: %s)", origins, cors_regex)
    yield
    logger.info("NØX Backend is shutting down gracefully.")


app = FastAPI(
    title="NØX — Neural Network Intrusion Detection System",
    description=(
        "Industrial Cybersecurity Telemetry & Deep Learning Intrusion Detection API. "
        "Provides real-time packet flow classification, batch processing, CSV upload telemetry, "
        "threat severity categorization, and SQLite event persistence."
    ),
    version="1.0.0",
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc",
)

import os
import re

# CORS Configuration
# Supports local development, custom domains, and Vercel preview/production domains
default_origins = [
    "https://nox-eight-red.vercel.app",
    "http://localhost:3000",
    "http://localhost:5173",
    "http://localhost:4173",
    "http://127.0.0.1:3000",
    "http://127.0.0.1:5173",
    "http://127.0.0.1:4173",
    "http://localhost:8000",
    "http://127.0.0.1:8000",
    "http://localhost:8001",
    "http://127.0.0.1:8001",
    "http://[::1]:5173",
    "http://[::1]:3000",
]

env_cors = os.getenv("CORS_ORIGINS", "")
origins = list(default_origins)
if env_cors:
    for origin in env_cors.split(","):
        cleaned = origin.strip().rstrip("/")
        if cleaned and cleaned not in origins:
            origins.append(cleaned)

# Allow regex for Vercel deployments (*.vercel.app) and local loopback dev ports by default unless overridden
cors_regex = os.getenv("CORS_ORIGIN_REGEX", r"^(https://.*\.vercel\.app|http://(localhost|127\.0\.0\.1|\[::1\]):\d+)$")
if cors_regex:
    cors_regex = cors_regex.strip()
    # Normalize double-escaped dots or backslashes from YAML / environment injection
    # e.g., '^https://.*\\.vercel\\.app$' -> '^https://.*\.vercel\.app$'
    cors_regex = cors_regex.replace("\\\\.", "\\.")
    cors_regex = cors_regex.replace("\\\\", "\\")

allow_creds = True
if "*" in origins:
    allow_creds = False

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_origin_regex=cors_regex if cors_regex else None,
    allow_credentials=allow_creds,
    allow_methods=["GET", "POST", "OPTIONS", "HEAD", "PUT", "DELETE", "PATCH"],
    allow_headers=["*"],
    expose_headers=["*"],
    max_age=3600,
)

# Root-level lightweight health check (required by standard cloud load balancers & monitors)
@app.get(
    "/health",
    response_model=HealthResponseSchema,
    tags=["System Health"],
    summary="Lightweight System Health Check",
    description="Confirms backend readiness, model loading state, and runtime environment.",
)
@app.head("/health", tags=["System Health"], include_in_schema=False)
async def health_check_root(request: Request) -> HealthResponseSchema:
    """Lightweight root-level health check endpoint returning identical schema to /api/health."""
    return await get_health(request, require_ready=False)

# Include API Routers
app.include_router(health_router)
app.include_router(detection_router)
app.include_router(history_router)


@app.get("/", tags=["Root"], summary="NØX Backend Root")
async def root():
    """Root entrypoint linking to interactive documentation."""
    return {
        "system": "NØX — Neural Network Intrusion Detection System",
        "module": "FastAPI Backend & Neural Inference Engine",
        "documentation": "/docs",
        "health": "/health",
        "api_health": "/api/health",
        "status": "operational",
        "storage": "SQLite (Ephemeral on Render Free Tier)",
    }


# Structured Exception Handling
@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    """Formats validation errors cleanly without exposing internals."""
    logger.warning("Input validation error on %s: %s", request.url.path, exc.errors())
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content={
            "error": "Validation Error",
            "message": "The submitted network traffic parameters failed schema validation.",
            "details": exc.errors(),
        },
    )


@app.exception_handler(Exception)
async def generic_exception_handler(request: Request, exc: Exception):
    """Catches unhandled server errors safely."""
    logger.error("Unhandled exception on %s: %s", request.url.path, str(exc), exc_info=True)
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={
            "error": "Internal Server Error",
            "message": "An unexpected error occurred while processing network traffic telemetry.",
        },
    )


if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("PORT", "8000"))
    is_cloud = bool(os.getenv("RENDER") or os.getenv("PORT"))
    host = os.getenv("HOST", "0.0.0.0" if is_cloud else "127.0.0.1")
    uvicorn.run("backend.api.main:app", host=host, port=port, reload=False if is_cloud else True)
