"""Runtime settings. Secrets come from the environment, never from the repo."""

from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(ROOT / ".env"),
        extra="ignore",
        protected_namespaces=(),
    )

    database_url: str = "sqlite:///./sre.db"
    # Contract export folder (sre_export). Served at /static.
    export_dir: str = "./data/export"
    # Comma-separated list, or "*" for any origin.
    cors_origins: str = "*"
    # Used to build absolute image URLs. Empty = derive from the incoming request.
    public_base_url: str = ""
    # Alerts (docs/03_WhatsApp_Alerts_Setup_and_Masterprompt.md).
    # Provider chain: Meta WhatsApp Cloud API -> CallMeBot -> on-screen log_preview.
    alert_dry_run: bool = False
    alert_min_level: str = "warning"
    alert_cooldown_minutes: int = 30
    demo_allowed_phones: str = ""
    whatsapp_token: str = ""
    whatsapp_phone_number_id: str = ""
    whatsapp_api_version: str = "v20.0"
    whatsapp_base_url: str = "https://graph.facebook.com"
    whatsapp_use_template: bool = False
    whatsapp_template_name: str = "hello_world"
    whatsapp_template_lang: str = "en_US"
    callmebot_url: str = "https://api.callmebot.com/whatsapp.php"
    callmebot_api_key: str = ""
    alert_http_timeout_s: float = 10.0
    admin_key: str = "dev-admin"
    # Demo convenience: threshold edits on /regions work without a password.
    # Set THRESHOLDS_REQUIRE_ADMIN=true to require the X-Admin-Key header again.
    thresholds_require_admin: bool = False
    enable_scheduler: bool = False
    model_path: str = str(ROOT / "ml" / "models" / "flood_unet.onnx")
    lstm_path: str = str(ROOT / "ml" / "models" / "extent_lstm.onnx")
    norm_stats_path: str = str(ROOT / "ml" / "data" / "norm_stats.json")
    splits_path: str = str(ROOT / "ml" / "data" / "splits.json")
    preview_dir: str = str(Path(__file__).resolve().parent / "data" / "previews")
    default_lat: float = 25.275
    default_lon: float = 92.14
    sms_gateway_url: str = ""
    sms_gateway_api_key: str = ""
    sms_sender_id: str = "SRiverEye"
    resend_api_key: str = ""
    alert_from_email: str = ""
    vapid_public_key: str = ""
    vapid_private_key: str = ""
    vapid_subject: str = "mailto:admin@example.com"
    llm_api_key: str = ""
    llm_api_url: str = "https://api.groq.com/openai/v1/chat/completions"
    llm_model: str = "llama-3.1-8b-instant"


settings = Settings()


def cors_origin_list() -> list[str]:
    raw = settings.cors_origins.strip()
    return ["*"] if raw in ("", "*") else [o.strip() for o in raw.split(",") if o.strip()]
