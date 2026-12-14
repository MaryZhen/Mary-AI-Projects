"""Migrate a disposable database up/down and inspect schema consistency."""

import os

from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import make_url

from app.models.entities import Base


def test_migration_upgrade_and_downgrade(tmp_path, monkeypatch):
    # CI supplies a disposable PostgreSQL service; local checks use temp SQLite.
    url = os.environ.get("MIGRATION_TEST_DATABASE_URL") or (
        f"sqlite:///{(tmp_path / 'migration.db').as_posix()}"
    )
    if os.environ.get("MIGRATION_TEST_DATABASE_URL"):
        if not (make_url(url).database or "").endswith("_test"):
            raise ValueError("Migration tests require a disposable *_test database")
    monkeypatch.setenv("APP_DATABASE_URL", url)
    config = Config("alembic.ini")
    command.upgrade(config, "head")
    engine = create_engine(url)
    with engine.connect() as connection:
        assert connection.scalar(text("SELECT used FROM global_quota WHERE id=1")) == 0
        differences = compare_metadata(
            MigrationContext.configure(connection), Base.metadata
        )
        assert differences == []
    command.downgrade(config, "base")
    assert "users" not in inspect(engine).get_table_names()
    command.upgrade(config, "head")
    assert "users" in inspect(engine).get_table_names()
    engine.dispose()
