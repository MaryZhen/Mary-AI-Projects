"""All application tests run against fresh disposable databases."""

import os
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url

from app.core.config import Settings
from app.main import create_app
from app.models.entities import Base, GlobalQuota
from app.schemas.resume import TailoredResult

SOURCE = (
    "张三\n前端工程师，使用React与TypeScript开发业务系统。\n"
    "2020年加入示例公司，负责页面开发与性能优化。"
)
JOB = (
    "招聘前端工程师：熟悉React、TypeScript，"
    "能够独立开发业务功能、编写测试并参与产品交付。"
)


class FakeGenerator:
    configured = True

    def extract(self, source):
        return TailoredResult.model_validate(
            {
                "sections": [
                    {
                        "heading": "工作经历",
                        "items": [
                            {
                                "text": "示例公司",
                                "source_quote": SOURCE.splitlines()[2],
                                "entry_id": "work1",
                                "field": "organization",
                            },
                            {
                                "text": "前端工程师",
                                "source_quote": SOURCE.splitlines()[1],
                                "entry_id": "work1",
                                "field": "title",
                            },
                            {
                                "text": SOURCE.splitlines()[1],
                                "source_quote": SOURCE.splitlines()[1],
                                "entry_id": "work1",
                                "field": "description",
                            },
                        ],
                    }
                ],
                "gaps": [],
                "suggestions": [],
            }
        )

    def generate(self, source, job):
        return TailoredResult.model_validate(
            {
                "sections": [
                    {
                        "heading": "工作经历",
                        "items": [
                            {
                                "text": "使用React与TypeScript开发业务系统。",
                                "source_quote": (
                                    "前端工程师，使用React与TypeScript开发业务系统。"
                                ),
                            }
                        ],
                    }
                ],
                "gaps": ["原文没有自动化测试经验的证据"],
                "suggestions": ["如有真实测试经验，可由本人补充"],
            }
        )


@pytest.fixture
def application(tmp_path):
    database_url = f"sqlite:///{(tmp_path / 'test.db').as_posix()}"
    postgres_url = os.environ.get("API_TEST_DATABASE_URL")
    admin = None
    schema = "api_test_" + uuid.uuid4().hex
    if postgres_url:
        url = make_url(postgres_url)
        if not (url.database or "").endswith("_test"):
            raise ValueError("API tests require a disposable *_test database")
        admin = create_engine(url, isolation_level="AUTOCOMMIT")
        with admin.connect() as connection:
            connection.exec_driver_sql(f'CREATE SCHEMA "{schema}"')
        database_url = url.update_query_dict({"options": f"-csearch_path={schema}"})
    app = create_app(
        Settings(
            _env_file=None,
            database_url=str(database_url)
            if isinstance(database_url, str)
            else database_url.render_as_string(hide_password=False),
        )
    )
    Base.metadata.create_all(app.state.engine)
    with app.state.sessions() as db:
        db.add(GlobalQuota(id=1, day="", used=0))
        db.commit()
    app.state.generator = FakeGenerator()
    yield app
    app.state.engine.dispose()
    if admin:
        with admin.connect() as connection:
            connection.exec_driver_sql(f'DROP SCHEMA "{schema}" CASCADE')
        admin.dispose()


@pytest.fixture
def client(application):
    with TestClient(application, headers={"X-Requested-With": "JobResume"}) as client:
        yield client


def register(client, email="test@example.com"):
    response = client.post(
        "/api/auth/register",
        json={
            "email": email,
            "password": "example-password-123",
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


@pytest.fixture
def resume(client):
    register(client)
    response = client.post("/api/resumes", json={"title": "简历", "content": SOURCE})
    assert response.status_code == 201
    return response.json()
