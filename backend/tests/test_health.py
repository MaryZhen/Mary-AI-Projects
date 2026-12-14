"""Verify the HTTP liveness contract without external services."""

from fastapi.testclient import TestClient

from app.main import create_app


def test_health_returns_json_without_credentials():
    with TestClient(create_app()) as client:
        response = client.get("/api/health")

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("application/json")
    assert response.json() == {"status": "ok"}
