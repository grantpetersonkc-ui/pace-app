"""Pull a run's date, distance, time and heart rate out of OCR text from an
activity screenshot (e.g. a Strava activity summary).

OCR output is messy and the label/value order depends on the app's layout, so
values are found by their *units* (mi/km, h:mm:ss, /mi pace, bpm) and labels
are only used to break ties. The user always confirms the result.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import date, timedelta

from .units import KM_PER_MI

MONTHS = {m: i + 1 for i, m in enumerate(
    ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"])}

_NUM = r"\d{1,3}(?:[.,]\d{1,2})?"
DIST_RE = re.compile(rf"(?<![\d:.,/])({_NUM})\s*(mi|miles|km|kilometers|kilometres)\b(?!\s*/\s*h)", re.I)
TIME_RE = re.compile(r"(?<![\d:])(\d{1,2}:\d{2}(?::\d{2})?)(?![\d:])")
PACE_TAIL_RE = re.compile(r"^\s*/\s*(mi|km)\b", re.I)
CLOCK_TAIL_RE = re.compile(r"^\s*(am|pm)\b", re.I)
HR_RE = re.compile(r"(?<!\d)(\d{2,3})\s*bpm\b", re.I)
DATE_MDY_RE = re.compile(r"\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s*(\d{4})?\b")
DATE_DMY_RE = re.compile(r"\b(\d{1,2})\s+([A-Za-z]{3,9})\.?,?\s*(\d{4})?\b")


@dataclass(frozen=True)
class ParsedActivity:
    date: date | None
    distance_km: float | None
    duration_s: float | None
    avg_hr: int | None
    pace_s_per_km: float | None


def _seconds(t: str) -> float:
    parts = [int(p) for p in t.split(":")]
    total = 0
    for p in parts:
        total = total * 60 + p
    return float(total)


def _to_km(value: float, unit: str) -> float:
    return value * KM_PER_MI if unit.lower().startswith("mi") else value


def _month(word: str) -> int | None:
    return MONTHS.get(word[:3].lower())


def _find_date(text: str, today: date) -> date | None:
    low = text.lower()
    if re.search(r"\btoday\b", low):
        return today
    if re.search(r"\byesterday\b", low):
        return today - timedelta(days=1)
    for rx, order in ((DATE_MDY_RE, "mdy"), (DATE_DMY_RE, "dmy")):
        for m in rx.finditer(text):
            if order == "mdy":
                mon, day, year = _month(m.group(1)), int(m.group(2)), m.group(3)
            else:
                day, mon, year = int(m.group(1)), _month(m.group(2)), m.group(3)
            if mon is None or not 1 <= day <= 31:
                continue
            y = int(year) if year else today.year
            try:
                d = date(y, mon, day)
            except ValueError:
                continue
            if not year and d > today:
                d = date(y - 1, mon, day)
            if d <= today and (today - d).days < 3 * 365:
                return d
    return None


def _label_near(text: str, pos: int, labels: tuple[str, ...], window: int = 40) -> bool:
    before = text[max(0, pos - window):pos].lower()
    return any(lbl in before for lbl in labels)


def parse_activity_text(text: str, today: date) -> ParsedActivity:
    text = text.replace("—", "-").replace("–", "-")

    # distance: first value with a distance unit (not a pace like "8:15 /mi")
    distance_km = None
    dists = []
    for m in DIST_RE.finditer(text):
        value = float(m.group(1).replace(",", "."))
        if 0.2 <= value <= 200:
            dists.append((m.start(), _to_km(value, m.group(2))))
    if dists:
        labelled = [d for d in dists if _label_near(text, d[0], ("distance",))]
        distance_km = (labelled or dists)[0][1]

    # times: split into paces (followed by /mi or /km), clock times (AM/PM) and durations
    paces, durations = [], []
    for m in TIME_RE.finditer(text):
        tail = text[m.end():m.end() + 8]
        pm = PACE_TAIL_RE.match(tail)
        if pm:
            sec = _seconds(m.group(1))
            per_km = sec / KM_PER_MI if pm.group(1).lower() == "mi" else sec
            if 120 <= per_km <= 1200:
                paces.append(per_km)
            continue
        if CLOCK_TAIL_RE.match(tail):
            continue
        sec = _seconds(m.group(1))
        if 60 <= sec <= 24 * 3600:
            durations.append((m.start(), sec))
    pace = paces[0] if paces else None

    duration_s = None
    if durations:
        moving = [d for d in durations if _label_near(text, d[0], ("moving time", "moving"))]
        if moving:
            duration_s = moving[0][1]
        elif pace and distance_km:
            expected = pace * distance_km
            duration_s = min(durations, key=lambda d: abs(d[1] - expected))[1]
        else:
            timed = [d for d in durations if _label_near(text, d[0], ("time",))]
            duration_s = (timed or durations)[0][1]
    if distance_km is None and pace and duration_s:
        distance_km = round(duration_s / pace, 2)

    # heart rate: prefer an average, skip a max
    avg_hr = None
    hrs = [(m.start(), int(m.group(1))) for m in HR_RE.finditer(text) if 40 <= int(m.group(1)) <= 230]
    if hrs:
        avg = [h for h in hrs if _label_near(text, h[0], ("avg", "average"), 30)]
        not_max = [h for h in hrs if not _label_near(text, h[0], ("max",), 15)]
        avg_hr = (avg or not_max or hrs)[0][1]

    return ParsedActivity(_find_date(text, today), distance_km, duration_s, avg_hr, pace)
