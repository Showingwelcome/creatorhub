"""Scheduling boundary: explicit offsets in, naive UTC for existing DB code."""
from __future__ import annotations

import re
from datetime import datetime, timezone
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError


def parse_schedule(value: str | None, timezone_name: str = "Asia/Shanghai") -> datetime | None:
    if value is None or not value.strip():
        return None
    raw = value.strip()
    if not re.match(r"^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}", raw):
        raise ValueError("Scheduled time must include a valid date and time (hours and minutes)")
    try:
        parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError as exc:
        raise ValueError("Invalid scheduled time format") from exc
    if parsed.tzinfo is None:
        try:
            zone = ZoneInfo(timezone_name or "Asia/Shanghai")
        except ZoneInfoNotFoundError as exc:
            raise ValueError("Invalid account time zone. Please correct the account time zone first") from exc
        aware = parsed.replace(tzinfo=zone)
        if aware.astimezone(timezone.utc).astimezone(zone).replace(tzinfo=None) != parsed:
            raise ValueError("This time does not exist in the selected time zone; please choose again")
        if aware.utcoffset() != parsed.replace(tzinfo=zone, fold=1).utcoffset():
            raise ValueError("This time falls within a DST overlap; please use a time with a time zone offset")
        parsed = aware
    return parsed.astimezone(timezone.utc).replace(tzinfo=None)


def utc_iso(value: datetime | None) -> str | None:
    if value is None:
        return None
    aware = value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value
    return aware.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
