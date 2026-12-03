"""
NØX - End-to-End Backend Smoke Tests
Verifies real requests and responses across health, stats, history, single detection,
CSV upload, CORS preflight for the deployed Vercel frontend, and schema validation.
"""

import io
import pytest
from fastapi.testclient import TestClient
from backend.api.main import app

client = TestClient(app)


@pytest.fixture(scope="module", autouse=True)
def _lifespan_client():
    with client:
        yield


def test_e2e_health_and_readiness():
    """Confirms both /health and /api/health report model readiness."""
    for path in ["/health", "/api/health"]:
        response = client.get(path)
        assert response.status_code == 200
        data = response.json()
        assert data["status"] == "ready"
        assert data["model_loaded"] is True
        assert data["model_version"] == "NØX-MLP-v1"
        assert data["device"] == "cpu"
        assert data["threshold"] == 0.50


def test_e2e_stats():
    """Confirms /api/stats returns telemetry aggregation schema."""
    response = client.get("/api/stats")
    assert response.status_code == 200
    data = response.json()
    assert "total_records_analyzed" in data
    assert "predicted_normal_count" in data
    assert "predicted_malicious_count" in data
    assert "attack_percentage" in data
    assert "severity_distribution" in data
    assert "Normal" in data["severity_distribution"]
    assert "High" in data["severity_distribution"]


def test_e2e_history():
    """Confirms /api/history returns paginated security incident audit logs."""
    response = client.get("/api/history?limit=10&offset=0")
    assert response.status_code == 200
    events = response.json()
    assert isinstance(events, list)


def test_e2e_detect_single_flow():
    """Confirms POST /api/detect processes a real network flow record through PyTorch MLP."""
    flow_record = {
        "dur": 0.05,
        "proto": "tcp",
        "service": "http",
        "state": "FIN",
        "spkts": 10,
        "dpkts": 8,
        "sbytes": 1000,
        "dbytes": 2000,
        "rate": 50.0,
        "sttl": 64,
        "dttl": 128,
        "sload": 1000.0,
        "dload": 2000.0,
    }
    response = client.post("/api/detect", json=flow_record)
    assert response.status_code == 200
    result = response.json()
    assert result["prediction"] in ["Normal Traffic", "Potential Attack"]
    assert result["class_id"] in [0, 1]
    assert 0.0 <= result["attack_score"] <= 1.0
    assert result["threshold"] == 0.50
    assert result["severity"] in ["Normal", "Low", "Medium", "High"]
    assert result["model"] == "NØX-MLP-v1"
    assert "timestamp" in result


def test_e2e_detect_csv_upload_fixture():
    """Confirms POST /api/detect/upload processes an in-memory CSV dataset fixture."""
    csv_content = (
        "dur,proto,service,state,spkts,dpkts,sbytes,dbytes,rate,sttl,dttl,sload,dload\n"
        "0.05,tcp,http,FIN,10,8,1000,2000,50.0,64,128,1000.0,2000.0\n"
        "1.20,udp,-,CON,4,0,250,0,3.33,254,0,1666.6,0.0\n"
        "0.01,tcp,dns,FIN,2,2,120,240,200.0,64,128,96000.0,192000.0\n"
        "0.85,tcp,ftp,FIN,15,12,3200,4500,31.7,64,128,30117.6,42352.9\n"
        "0.00,arp,-,INT,1,0,46,0,0.0,0,0,0.0,0.0\n"
    )
    file_bytes = io.BytesIO(csv_content.encode("utf-8"))

    response = client.post(
        "/api/detect/upload",
        files={"file": ("small_test_flows.csv", file_bytes, "text/csv")},
    )
    assert response.status_code == 200
    summary = response.json()
    assert summary["status"] == "success"
    assert summary["total_records_analyzed"] == 5
    assert summary["normal_traffic_count"] + summary["potential_attack_count"] == 5
    assert len(summary["preview_predictions"]) <= 5
    assert "severity_distribution" in summary


def test_e2e_cors_preflight_for_vercel_deployment():
    """Verifies CORS preflight OPTIONS request for the live Vercel frontend origin."""
    origin = "https://nox-eight-red.vercel.app"
    headers = {
        "Origin": origin,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "Content-Type",
    }
    response = client.options("/api/detect", headers=headers)
    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == origin
    assert response.headers.get("access-control-allow-credentials") == "true"
    assert "POST" in response.headers.get("access-control-allow-methods", "")


def test_e2e_invalid_request_schema_returns_422():
    """Verifies invalid payloads trigger structured 422 validation errors."""
    response = client.post("/api/detect", json={"dur": "not_a_valid_number"})
    assert response.status_code == 422
    data = response.json()
    assert data["error"] == "Validation Error"
    assert "details" in data


def test_e2e_system_telemetry_returns_real_metrics():
    """Verifies /api/system/telemetry returns real host measurements and IDS engine status."""
    response = client.get("/api/system/telemetry")
    assert response.status_code == 200
    data = response.json()
    assert data["host_scope"] in ("local_host", "remote_server")
    assert "environment" in data
    assert data["environment"]["python_version"]
    assert data["process_uptime_seconds"] >= 0
    assert data["ids_engine"]["model_loaded"] is True
    assert data["ids_engine"]["status"] == "ready"
    if data["ram_percent"] is not None:
        assert 0.0 <= data["ram_percent"] <= 100.0
    if data["disk_percent"] is not None:
        assert 0.0 <= data["disk_percent"] <= 100.0

