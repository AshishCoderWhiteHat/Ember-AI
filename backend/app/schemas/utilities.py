"""Pydantic schemas for Weather, Time, and Daily Study Quote utility endpoints."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class WeatherResponse(BaseModel):
    available: bool
    city: str
    country: str | None = None
    temperature_c: float | None = None
    feels_like_c: float | None = None
    humidity_percent: int | None = None
    wind_speed_kmh: float | None = None
    condition: str | None = None
    icon_key: Literal["sun", "cloud", "rain", "storm", "snow", "fog"] = "cloud"
    is_day: bool = True
    timezone: str | None = None
    cached: bool = False
    error: str | None = None
    fetched_at: datetime


class StudyQuoteResponse(BaseModel):
    text: str
    author: str
    source: Literal["live", "builtin"]
    fetched_at: datetime
