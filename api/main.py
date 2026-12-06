"""FastAPI app: JSON API under /api, the built PWA everywhere else."""
from __future__ import annotations

from contextlib import asynccontextmanager
from datetime import date, datetime
from pathlib import Path
from typing import Literal, Optional
from zoneinfo import ZoneInfo

from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, Field
from sqlmodel import Session, select

from engine.race_predictor import RACE_DISTANCES_M
from engine.units import from_display_distance, parse_duration

from . import auth, services as svc
from .backup import backup_sqlite
from .config import Settings
from .db import make_engine
from .models import AdaptationEvent, PlannedWorkout, RunnerProfile

PUBLIC_API = {"/api/health", "/api/auth/login", "/api/auth/me"}


# ------------------------------------------------------------------ request bodies

class LoginBody(BaseModel):
    password: str


class FitnessInput(BaseModel):
    """Either a recent race/time trial, or a 'what could you run a 5K in today?' guess."""
    distance: Literal["1mi", "5k", "10k", "half", "marathon"] = "5k"
    time: str = Field(description="h:mm:ss or mm:ss")
    is_estimate: bool = False


class OnboardingBody(BaseModel):
    units: Literal["mi", "km"] = "mi"
    goal: Literal["5k", "10k", "half", "marathon", "maintenance"]
    race_date: Optional[date] = None
    plan_weeks: Optional[int] = Field(default=None, ge=8, le=20)
    weekly: float = Field(gt=0, description="current weekly distance in display units")
    longest_run: float = Field(ge=0)
    runs_per_week: int = Field(ge=2, le=6)
    long_run_day: int = Field(ge=0, le=6)
    rest_days: list[int] = [6]
    experience: Literal["beginner", "intermediate", "advanced"] = "intermediate"
    preferred_time: str = "early-morning"
    fitness: FitnessInput


class ProfileUpdate(BaseModel):
    units: Optional[Literal["mi", "km"]] = None
    preferred_time: Optional[str] = None


class RaceResultBody(BaseModel):
    distance: Literal["1mi", "5k", "10k", "half", "marathon"]
    time: str


class MoveBody(BaseModel):
    date: date
    dry_run: bool = False


class RegenerateBody(BaseModel):
    """Optional profile changes applied before regenerating."""
    goal: Optional[Literal["5k", "10k", "half", "marathon", "maintenance"]] = None
    race_date: Optional[date] = None
    plan_weeks: Optional[int] = Field(default=None, ge=8, le=20)
    weekly: Optional[float] = Field(default=None, gt=0)
    longest_run: Optional[float] = Field(default=None, ge=0)
    runs_per_week: Optional[int] = Field(default=None, ge=2, le=6)
    long_run_day: Optional[int] = Field(default=None, ge=0, le=6)
    rest_days: Optional[list[int]] = None
    experience: Optional[Literal["beginner", "intermediate", "advanced"]] = None
    clear_race_date: bool = False


# ------------------------------------------------------------------ app factory

def create_app(settings: Settings | None = None, today_fn=None) -> FastAPI:
    settings = settings or Settings.from_env()
    engine = make_engine(settings.db_path)
    tz = ZoneInfo(settings.timezone)
    limiter = auth.LoginLimiter()

    def today() -> date:
        return today_fn() if today_fn else datetime.now(tz).date()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        scheduler = None
        if settings.start_scheduler:
            from apscheduler.schedulers.background import BackgroundScheduler
            scheduler = BackgroundScheduler(timezone=tz)
            scheduler.add_job(lambda: backup_sqlite(settings.db_path, settings.backup_dir),
                              "cron", hour=3, minute=0, id="nightly-backup")
            scheduler.start()
        yield
        if scheduler:
            scheduler.shutdown(wait=False)

    app = FastAPI(title="Pace", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    app.state.settings = settings
    app.state.engine = engine

    def get_session():
        with Session(engine) as s:
            yield s

    def logged_in(request: Request) -> bool:
        return auth.verify_token(settings.secret_key, request.cookies.get(auth.COOKIE_NAME))

    @app.middleware("http")
    async def require_login(request: Request, call_next):
        path = request.url.path
        if path.startswith("/api/") and path not in PUBLIC_API and not logged_in(request):
            return JSONResponse({"detail": "Not logged in"}, status_code=401)
        response = await call_next(request)
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("Referrer-Policy", "same-origin")
        return response

    def profile_or_404(s: Session) -> RunnerProfile:
        p = svc.get_profile(s)
        if p is None:
            raise HTTPException(404, "Finish onboarding first")
        return p

    def plan_or_404(s: Session):
        try:
            return svc.require_plan(s)
        except svc.NotFound:
            raise HTTPException(404, "No plan yet")

    # ---------------------------------------------------------------- auth
    @app.get("/api/health")
    def health():
        return {"ok": True}

    @app.post("/api/auth/login")
    def login(body: LoginBody, response: Response):
        if limiter.blocked():
            raise HTTPException(429, "Too many attempts. Try again in 15 minutes.")
        if not auth.check_password(settings.password, body.password):
            limiter.record_failure()
            raise HTTPException(401, "Wrong password")
        limiter.reset()
        response.set_cookie(auth.COOKIE_NAME, auth.make_token(settings.secret_key), max_age=auth.MAX_AGE_S,
                            httponly=True, secure=settings.cookie_secure, samesite="lax", path="/")
        return {"ok": True}

    @app.post("/api/auth/logout")
    def logout(response: Response):
        response.delete_cookie(auth.COOKIE_NAME, path="/")
        return {"ok": True}

    @app.get("/api/auth/me")
    def me(request: Request, s: Session = Depends(get_session)):
        if not logged_in(request):
            return {"logged_in": False}
        return {"logged_in": True, "onboarded": svc.get_profile(s) is not None,
                "has_plan": svc.get_active_plan(s) is not None}

    # ---------------------------------------------------------------- onboarding & profile
    @app.get("/api/onboarding/defaults")
    def defaults():
        return svc.onboarding_defaults()

    @app.post("/api/onboarding")
    def onboarding(body: OnboardingBody, s: Session = Depends(get_session)):
        try:
            time_s = parse_duration(body.fitness.time)
        except ValueError as e:
            raise HTTPException(422, str(e))
        existing = svc.get_profile(s)
        if existing is not None:
            s.delete(existing)
            s.flush()
        p = RunnerProfile(
            units=body.units, runs_per_week=body.runs_per_week, rest_days=sorted(set(body.rest_days)),
            long_run_day=body.long_run_day, experience=body.experience,
            weekly_km=from_display_distance(body.weekly, body.units),
            longest_run_km=from_display_distance(body.longest_run, body.units),
            preferred_time=body.preferred_time, goal=body.goal,
            race_date=body.race_date if body.goal != "maintenance" else None,
            plan_weeks=None if (body.race_date and body.goal != "maintenance") else (body.plan_weeks or 12),
            reference_distance_m=RACE_DISTANCES_M[body.fitness.distance], reference_time_s=time_s,
            vdot_confidence="low" if body.fitness.is_estimate else "high",
        )
        s.add(p)
        try:
            plan = svc.create_plan(s, p, today())
        except ValueError as e:
            s.rollback()
            raise HTTPException(422, str(e))
        return {"plan_id": plan.id}

    @app.get("/api/profile")
    def get_profile(s: Session = Depends(get_session)):
        return svc.serialize_profile(profile_or_404(s))

    @app.patch("/api/profile")
    def patch_profile(body: ProfileUpdate, s: Session = Depends(get_session)):
        p = profile_or_404(s)
        for k, v in body.model_dump(exclude_none=True).items():
            setattr(p, k, v)
        s.add(p)
        s.commit()
        return svc.serialize_profile(p)

    # ---------------------------------------------------------------- plan
    @app.get("/api/plan")
    def get_plan(s: Session = Depends(get_session)):
        p = profile_or_404(s)
        return svc.serialize_plan(s, plan_or_404(s), p.units)

    @app.get("/api/today")
    def get_today(s: Session = Depends(get_session)):
        p = profile_or_404(s)
        return svc.today_view(s, plan_or_404(s), p, today())

    @app.get("/api/workouts/{workout_id}")
    def get_workout(workout_id: int, s: Session = Depends(get_session)):
        p = profile_or_404(s)
        plan = plan_or_404(s)
        w = s.get(PlannedWorkout, workout_id)
        if w is None or w.plan_id != plan.id:
            raise HTTPException(404, "Workout not found")
        return svc.serialize_workout(w, plan, p.units, detail=True)

    @app.post("/api/workouts/{workout_id}/move")
    def move(workout_id: int, body: MoveBody, s: Session = Depends(get_session)):
        p = profile_or_404(s)
        plan = plan_or_404(s)
        try:
            return svc.move_workout(s, plan, p, workout_id, body.date, body.dry_run)
        except svc.NotFound:
            raise HTTPException(404, "Workout not found")
        except ValueError as e:
            raise HTTPException(422, str(e))

    @app.post("/api/race-result")
    def race_result(body: RaceResultBody, s: Session = Depends(get_session)):
        p = profile_or_404(s)
        plan = plan_or_404(s)
        try:
            time_s = parse_duration(body.time)
            old, new = svc.update_vdot_from_race(s, p, plan, RACE_DISTANCES_M[body.distance], time_s, today())
        except ValueError as e:
            raise HTTPException(422, str(e))
        return {"old_vdot": round(old, 1), "new_vdot": round(new, 1)}

    @app.post("/api/plan/regenerate")
    def regenerate(body: RegenerateBody, s: Session = Depends(get_session)):
        p = profile_or_404(s)
        changes = body.model_dump(exclude_none=True)
        clear = changes.pop("clear_race_date", False)
        if "weekly" in changes:
            p.weekly_km = from_display_distance(changes.pop("weekly"), p.units)
        if "longest_run" in changes:
            p.longest_run_km = from_display_distance(changes.pop("longest_run"), p.units)
        for k, v in changes.items():
            setattr(p, k, sorted(set(v)) if k == "rest_days" else v)
        if clear or p.goal == "maintenance":
            p.race_date = None
        if p.race_date is None and p.plan_weeks is None:
            p.plan_weeks = 12
        if p.race_date is not None:
            p.plan_weeks = None
        plan = svc.get_active_plan(s)
        try:
            new = svc.create_plan(s, p, today(), vdot=plan.current_vdot if plan else None,
                                  reason="Plan regenerated")
        except ValueError as e:
            s.rollback()
            raise HTTPException(422, str(e))
        return {"plan_id": new.id}

    @app.get("/api/predictions")
    def get_predictions(s: Session = Depends(get_session)):
        return svc.predictions(plan_or_404(s), profile_or_404(s))

    @app.get("/api/changes")
    def changes(s: Session = Depends(get_session)):
        rows = s.exec(select(AdaptationEvent).order_by(AdaptationEvent.created_at.desc()).limit(50)).all()
        return [{"date": r.date.isoformat(), "what": r.what, "reason": r.reason} for r in rows]

    # ---------------------------------------------------------------- static PWA
    static = Path(settings.static_dir)

    @app.get("/{path:path}", include_in_schema=False)
    def spa(path: str):
        if path.startswith("api/"):
            raise HTTPException(404)
        index = static / "index.html"
        if not index.exists():
            return JSONResponse({"detail": "Frontend not built. Run `npm run build` in web/."}, status_code=404)
        candidate = (static / path).resolve()
        if path and candidate.is_file() and static.resolve() in candidate.parents:
            headers = {}
            if path in ("sw.js", "registerSW.js", "manifest.webmanifest", "index.html"):
                headers["Cache-Control"] = "no-cache"
            elif path.startswith("assets/"):
                headers["Cache-Control"] = "public, max-age=31536000, immutable"
            return FileResponse(candidate, headers=headers)
        return FileResponse(index, headers={"Cache-Control": "no-cache"})

    return app
