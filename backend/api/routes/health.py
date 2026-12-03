"""
NØX - Health & Readiness Route
Provides server readiness, model status, and runtime environment telemetry.
"""

from typing import Dict, Any
from fastapi import APIRouter, Request, Query, HTTPException, status
from backend.api.schemas.detection_schema import HealthResponseSchema
from backend.services.telemetry_service import collect_system_telemetry

router = APIRouter(prefix="/api", tags=["System Health"])


@router.get(
    "/health",
    response_model=HealthResponseSchema,
    summary="System Health & Model Readiness",
    description="Returns the operational state of the backend and whether neural network weights are loaded.",
)
async def get_health(
    request: Request,
    require_ready: bool = Query(False, description="If true, returns HTTP 503 when model is not ready"),
) -> HealthResponseSchema:
    """Returns application readiness, model version, and computation device."""
    model_service = getattr(request.app.state, "model_service", None)

    # Self-healing recovery attempt if model artifacts were not loaded at cold boot
    if model_service is not None and not model_service.is_loaded:
        try:
            model_service.load_artifacts()
        except Exception:
            pass

    if model_service is not None and model_service.is_loaded:
        info = model_service.get_info()
        return HealthResponseSchema(
            status="ready",
            model_loaded=True,
            model_version=info["model_version"],
            threshold=info["threshold"],
            device=info["device"],
        )

    if require_ready:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Neural detection model is uninitialized.",
        )

    return HealthResponseSchema(
        status="uninitialized",
        model_loaded=False,
        model_version="Unavailable",
        threshold=None,
        device=None,
    )


@router.get(
    "/system/telemetry",
    summary="Real-Time Host & IDS Engine Telemetry",
    description="Returns measured OS-level CPU, RAM, disk, uptime, GPU, and IDS engine status.",
)
async def get_system_telemetry(request: Request) -> Dict[str, Any]:
    """Collects live host and neural IDS engine telemetry."""
    model_service = getattr(request.app.state, "model_service", None)
    event_dao = getattr(request.app.state, "event_dao", None)
    return collect_system_telemetry(model_service=model_service, event_dao=event_dao)
