from typing import Dict, Literal
from urllib.parse import urlparse
from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    environment: Literal["local", "demo", "production"] = "local"
    dev_mode: bool = False
    database_url: str = "postgresql+psycopg2://localhost:5432/agorap2p"
    jwt_secret: str
    frontend_url: str = "http://localhost:3000"
    admin_user_id: str = ""
    email_provider: Literal["resend", "brevo"] = "resend"
    email_api_key: str = ""
    email_from: str = ""
    gemini_api_key: str = ""
    gemini_model: str = "gemini-3.5-flash-lite"
    cloudinary_cloud_name: str = ""
    cloudinary_api_key: str = ""
    cloudinary_api_secret: str = ""
    allowed_domains: Dict[str, str] = {
        "nthu.edu.tw": "NTHU", "gapp.nthu.edu.tw": "NTHU",
        "nycu.edu.tw": "NYCU", "cs.nycu.edu.tw": "NYCU",
    }

    @model_validator(mode="after")
    def safe_environment(self):
        if len(self.jwt_secret) < 32 or self.jwt_secret.startswith("replace-"):
            raise ValueError("JWT_SECRET must contain at least 32 random characters.")
        if self.environment == "production":
            if self.dev_mode:
                raise ValueError("Production must not enable DEV_MODE.")
            if not self.frontend_url.startswith("https://"):
                raise ValueError("Production FRONTEND_URL must use HTTPS.")
            if not self.email_api_key or not self.email_from:
                raise ValueError("Production requires email credentials and a verified sender.")
        if self.dev_mode and self.environment == "local":
            if urlparse(self.frontend_url).hostname not in ("localhost", "127.0.0.1"):
                raise ValueError("Local DEV_MODE requires a localhost frontend.")
        if not self.database_url.startswith("postgresql"):
            raise ValueError("Use PostgreSQL; SQLite does not provide the required row locking.")
        if not self.allowed_domains or any(v not in ("NTHU", "NYCU") for v in self.allowed_domains.values()):
            raise ValueError("Configure exact email domains mapped to NTHU or NYCU.")
        return self


settings = Settings()
