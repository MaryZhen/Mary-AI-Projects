"""Test-only server. Never used by the production or development entry point."""

import tempfile
from io import BytesIO
from pathlib import Path

import uvicorn
from docx import Document
from fastapi.responses import Response

from app.core.config import Settings
from app.main import create_app
from app.models.entities import Base, GlobalQuota
from tests.conftest import SOURCE, FakeGenerator


class BrowserTestGenerator(FakeGenerator):
    def generate(self, source, job):
        result = super().generate(source, job)
        if "TEST_NUMERIC_REPAIR" in job:
            result.sections[0].items[0].text += "性能提升90%。"
        return result


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="resume-e2e-") as temporary:
        settings = Settings(
            _env_file=None,
            database_url=f"sqlite:///{Path(temporary).as_posix()}/test.db",
            model_provider_notice="自动化测试专用固定替身，不调用真实模型",
            daily_ip_register_limit=50,
            daily_ip_generation_limit=50,
        )
        app = create_app(settings, serve_frontend=False)
        Base.metadata.create_all(app.state.engine)
        with app.state.sessions() as db:
            db.add(GlobalQuota(id=1, day="", used=0))
            db.commit()
        app.state.generator = BrowserTestGenerator()

        @app.get("/fixture.docx")
        def fixture():
            document = Document()
            document.add_paragraph(SOURCE)
            output = BytesIO()
            document.save(output)
            return Response(output.getvalue())

        uvicorn.run(app, host="127.0.0.1", port=18080)
