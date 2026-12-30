"""Free, no-key utility endpoints: Open-Meteo live Weather & Daily Study Quote."""

from datetime import datetime, timezone
import random
import time

import httpx
from fastapi import APIRouter, Query

from app.core.settings_store import load_ai_settings
from app.schemas.utilities import StudyQuoteResponse, WeatherResponse

router = APIRouter(prefix="/utilities", tags=["utilities"])

WEATHER_CACHE_TTL_SECONDS = 600  # 10 min cache to stay polite to Open-Meteo
QUOTE_CACHE_TTL_SECONDS = 3600  # 1 hour cache

_weather_cache: dict[str, tuple[float, WeatherResponse]] = {}
_quote_cache: tuple[float, StudyQuoteResponse] | None = None

BUILTIN_QUOTES = [
    ("Tell me and I forget. Teach me and I remember. Involve me and I learn.", "Benjamin Franklin"),
    ("The secret of getting ahead is getting started.", "Mark Twain"),
    ("Education is not the filling of a pail, but the lighting of a fire.", "William Butler Yeats"),
    ("Small daily improvements over time lead to remarkable results.", "Robin Sharma"),
    ("Live as if you were to die tomorrow. Learn as if you were to live forever.", "Mahatma Gandhi"),
    ("Wisdom is not a product of schooling but of the lifelong attempt to acquire it.", "Albert Einstein"),
]


def _wmo_condition(code: int) -> tuple[str, str]:
    if code == 0:
        return "Clear sky", "sun"
    if code in (1, 2):
        return "Partly cloudy", "cloud"
    if code == 3:
        return "Overcast", "cloud"
    if code in (45, 48):
        return "Foggy", "fog"
    if code in (51, 53, 55, 56, 57):
        return "Drizzle", "rain"
    if code in (61, 63, 65, 66, 67, 80, 81, 82):
        return "Rain", "rain"
    if code in (71, 73, 75, 77, 85, 86):
        return "Snow", "snow"
    if code in (95, 96, 99):
        return "Thunderstorm", "storm"
    return "Cloudy", "cloud"


@router.get("/weather", response_model=WeatherResponse)
async def get_weather(
    city: str | None = Query(default=None, min_length=1, max_length=100),
) -> WeatherResponse:
    prefs = load_ai_settings()
    target_city = (city or prefs.weather_city or "New Delhi").strip()
    cache_key = target_city.lower()
    now_mono = time.monotonic()

    cached_entry = _weather_cache.get(cache_key)
    if cached_entry and (now_mono - cached_entry[0]) < WEATHER_CACHE_TTL_SECONDS:
        return cached_entry[1].model_copy(update={"cached": True})

    now_utc = datetime.now(timezone.utc)
    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            geo_resp = await client.get(
                "https://geocoding-api.open-meteo.com/v1/search",
                params={"name": target_city, "count": 1, "language": "en", "format": "json"},
            )
            geo_resp.raise_for_status()
            geo_data = geo_resp.json()
            results = geo_data.get("results") or []
            if not results:
                return WeatherResponse(
                    available=False,
                    city=target_city,
                    error=f"City '{target_city}' not found. Try a larger nearby city name.",
                    fetched_at=now_utc,
                )

            place = results[0]
            lat = place["latitude"]
            lon = place["longitude"]
            resolved_name = str(place.get("name") or target_city)
            country = place.get("country")

            forecast_resp = await client.get(
                "https://api.open-meteo.com/v1/forecast",
                params={
                    "latitude": lat,
                    "longitude": lon,
                    "current": (
                        "temperature_2m,relative_humidity_2m,apparent_temperature,"
                        "is_day,weather_code,wind_speed_10m"
                    ),
                    "timezone": "auto",
                },
            )
            forecast_resp.raise_for_status()
            forecast = forecast_resp.json()
            current = forecast.get("current") or {}

        wmo_code = int(current.get("weather_code", 3))
        condition, icon_key = _wmo_condition(wmo_code)
        result = WeatherResponse(
            available=True,
            city=resolved_name,
            country=country,
            temperature_c=round(float(current.get("temperature_2m", 0.0)), 1),
            feels_like_c=round(float(current.get("apparent_temperature", 0.0)), 1),
            humidity_percent=int(current.get("relative_humidity_2m", 0)),
            wind_speed_kmh=round(float(current.get("wind_speed_10m", 0.0)), 1),
            condition=condition,
            icon_key=icon_key,  # type: ignore[arg-type]
            is_day=bool(current.get("is_day", 1)),
            timezone=forecast.get("timezone"),
            cached=False,
            fetched_at=now_utc,
        )
        _weather_cache[cache_key] = (now_mono, result)
        return result
    except (httpx.HTTPError, ValueError, KeyError) as exc:
        return WeatherResponse(
            available=False,
            city=target_city,
            error=f"Weather currently unavailable (offline or API error): {exc}",
            fetched_at=now_utc,
        )


@router.get("/quote", response_model=StudyQuoteResponse)
async def get_study_quote(refresh: bool = Query(default=False)) -> StudyQuoteResponse:
    global _quote_cache
    now_mono = time.monotonic()
    if (
        not refresh
        and _quote_cache is not None
        and (now_mono - _quote_cache[0]) < QUOTE_CACHE_TTL_SECONDS
    ):
        return _quote_cache[1]

    now_utc = datetime.now(timezone.utc)
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.get("https://zenquotes.io/api/random")
            resp.raise_for_status()
            items = resp.json()
            if isinstance(items, list) and items and items[0].get("q"):
                quote = StudyQuoteResponse(
                    text=str(items[0]["q"]).strip(),
                    author=str(items[0].get("a") or "Unknown").strip(),
                    source="live",
                    fetched_at=now_utc,
                )
                _quote_cache = (now_mono, quote)
                return quote
    except (httpx.HTTPError, ValueError, KeyError):
        pass

    text, author = random.choice(BUILTIN_QUOTES)
    fallback = StudyQuoteResponse(
        text=text,
        author=author,
        source="builtin",
        fetched_at=now_utc,
    )
    _quote_cache = (now_mono, fallback)
    return fallback
