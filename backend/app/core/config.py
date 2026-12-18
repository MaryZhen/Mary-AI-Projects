"""Environment-backed settings; secrets never belong in source control."""

from pathlib import Path

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="APP_",
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    database_url: str = f"sqlite:///{(BACKEND_DIR / 'data' / 'app.db').as_posix()}"
    static_dir: Path = BACKEND_DIR.parent / "dist"
    cookie_secure: bool = False  # Enable for HTTPS deployment.
    registration_enabled: bool = True
    invite_code: SecretStr = SecretStr("")
    model_base_url: str = ""
    model_api_key: SecretStr = SecretStr("")
    model_name: str = ""
    model_fallback_base_url: str = ""
    model_fallback_api_key: SecretStr = SecretStr("")
    model_fallback_name: str = ""
    model_max_retries: int = Field(default=1, ge=0, le=3)
    model_provider_notice: str = "未配置模型服务；暂不能生成"
    quota_enabled: bool = True
    daily_user_limit: int = Field(default=5, ge=1, le=100)
    daily_global_limit: int = Field(default=30, ge=1, le=1000)
    trial_enabled: bool = True
    trial_user_limit: int = Field(default=2, ge=1, le=20)
    trial_ip_daily_limit: int = Field(default=2, ge=1, le=50)
    trial_daily_global_limit: int = Field(default=15, ge=1, le=500)
    model_timeout: float = Field(default=45, gt=0, le=90)


def get_settings() -> Settings:
    return Settings()
