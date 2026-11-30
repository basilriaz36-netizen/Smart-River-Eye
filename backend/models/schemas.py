from datetime import datetime

from pydantic import BaseModel, Field


class ReadingOut(BaseModel):
    id: int
    timestamp: datetime
    flood_extent_percentage: float
    source_type: str
    source_id: str
    event_id: str | None
    created_at: datetime
    preview_url: str | None = None
    vv_url: str | None = None

    model_config = {"from_attributes": True}


class ForecastOut(BaseModel):
    id: int
    created_at: datetime
    horizon_step: int
    flood_extent_percentage: float
    lower_bound: float
    upper_bound: float
    method: str

    model_config = {"from_attributes": True}


class AlertOut(BaseModel):
    id: int
    created_at: datetime
    severity: str
    message: str
    status: str
    channel: str
    delivery_status: str
    recipient: str

    model_config = {"from_attributes": True}


class ChatIn(BaseModel):
    message: str = Field(min_length=1, max_length=2000)


class ChatOut(BaseModel):
    reply: str
    language: str
    grounded: bool


class ScenarioIn(BaseModel):
    name: str


class ReplayStartIn(BaseModel):
    speed: float = 1.0
    start_offset: int = 0


class JumpIn(BaseModel):
    source_id: str


class TestAlertIn(BaseModel):
    phone: str


class PushIn(BaseModel):
    endpoint: str
    p256dh: str = ""
    auth: str = ""
