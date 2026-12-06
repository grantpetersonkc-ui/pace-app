"""Database tables (SQLModel on SQLite). Single user."""
from __future__ import annotations

import datetime as dt
from datetime import datetime, timezone
from typing import Any, Optional

from sqlalchemy import JSON, Column
from sqlmodel import Field, SQLModel


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class RunnerProfile(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    units: str = "mi"
    runs_per_week: int = 4
    rest_days: list[int] = Field(default_factory=lambda: [6], sa_column=Column(JSON))
    long_run_day: int = 5
    experience: str = "intermediate"
    weekly_km: float
    longest_run_km: float
    preferred_time: str = "early-morning"
    goal: str
    race_date: Optional[dt.date] = None
    plan_weeks: Optional[int] = None
    # fitness source
    reference_distance_m: Optional[float] = None
    reference_time_s: Optional[float] = None
    vdot_confidence: str = "high"
    updated_at: datetime = Field(default_factory=utcnow)


class Plan(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    active: bool = True
    goal: str
    race_date: Optional[dt.date] = None
    start_date: dt.date
    current_vdot: float
    # [{"date": "2027-01-01", "vdot": 45.0, "reason": "..."}]
    vdot_history: list[dict[str, Any]] = Field(default_factory=list, sa_column=Column(JSON))
    created_at: datetime = Field(default_factory=utcnow)


class PlanWeek(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    plan_id: int = Field(foreign_key="plan.id", index=True)
    index: int
    start_date: dt.date
    phase: str
    target_km: float
    is_cutback: bool = False


class PlannedWorkout(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    plan_id: int = Field(foreign_key="plan.id", index=True)
    week_id: int = Field(foreign_key="planweek.id", index=True)
    date: dt.date = Field(index=True)
    original_date: dt.date
    template_id: str
    category: str
    title: str
    steps: list[dict[str, Any]] = Field(sa_column=Column(JSON))
    distance_km: float
    seconds: float
    hard_seconds: float
    status: str = "planned"            # planned | completed | partial | missed
    garmin_workout_id: Optional[str] = None
    sync_status: Optional[str] = None
    garmin_activity_id: Optional[str] = None


class CompletedRun(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    garmin_activity_id: str = Field(index=True, unique=True)
    date: dt.date
    distance_km: float
    duration_s: float
    avg_pace_s_per_km: Optional[float] = None
    avg_hr: Optional[float] = None
    splits: list[dict[str, Any]] = Field(default_factory=list, sa_column=Column(JSON))
    rpe: Optional[int] = None
    feel: Optional[str] = None


class AdaptationEvent(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    plan_id: Optional[int] = Field(default=None, foreign_key="plan.id")
    date: dt.date
    what: str
    reason: str
    created_at: datetime = Field(default_factory=utcnow)


class SyncLog(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    job: str
    started_at: datetime = Field(default_factory=utcnow)
    finished_at: Optional[datetime] = None
    result: Optional[str] = None
    error: Optional[str] = None
