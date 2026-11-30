from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Header, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from config import settings
from database import get_db
from models.schemas import AlertOut, PushIn, TestAlertIn
from models.tables import Alert, PushSubscription
from services.alerts import check_alerts, send_test

router = APIRouter()


def require_admin(x_admin_key: str | None = Header(default=None)) -> None:
    if x_admin_key != settings.admin_key:
        raise HTTPException(status_code=401, detail="admin key required")


@router.post("/alerts/check", response_model=list[AlertOut])
def check(db: Session = Depends(get_db)):
    return check_alerts(db)


@router.get("/alerts/history", response_model=list[AlertOut])
def history(db: Session = Depends(get_db)):
    return list(db.scalars(select(Alert).order_by(Alert.created_at.desc())).all())


@router.post("/alerts/{alert_id}/resolve", response_model=AlertOut)
def resolve(alert_id: int, db: Session = Depends(get_db), _: None = Depends(require_admin)):
    alert = db.get(Alert, alert_id)
    if alert is None:
        raise HTTPException(status_code=404, detail="alert not found")
    alert.status = "resolved"
    alert.resolved_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(alert)
    return alert


@router.post("/alerts/test", response_model=AlertOut)
def test_alert(body: TestAlertIn, db: Session = Depends(get_db)):
    return send_test(db, body.phone)


@router.post("/push/subscribe")
def subscribe(body: PushIn, db: Session = Depends(get_db)):
    row = PushSubscription(endpoint=body.endpoint, p256dh=body.p256dh, auth=body.auth)
    db.add(row)
    db.commit()
    return {"stored": True}
