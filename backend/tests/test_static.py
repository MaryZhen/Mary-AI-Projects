"""Production-style SPA serving must not swallow unknown API routes."""

from fastapi.testclient import TestClient

from app.core.config import BACKEND_DIR, Settings
from app.main import create_app


def test_static_build_and_frontend_routes(tmp_path):
    assert Settings(_env_file=None).static_dir == BACKEND_DIR.parent / "dist"
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text("<html>Test app</html>", encoding="utf-8")
    (dist / "assets" / "test.js").write_text("// fixture", encoding="utf-8")
    app = create_app(
        Settings(_env_file=None, database_url="sqlite://", static_dir=dist)
    )
    with TestClient(app) as client:
        assert "Test app" in client.get("/").text
        assert "Test app" in client.get("/history").text
        assert client.get("/assets/test.js").status_code == 200
        assert client.get("/api/not-real").status_code == 404
