/**
 * Browser-side Open-Meteo client (zero API key required).
 * Calling Open-Meteo from the user's browser avoids shared cloud-host IP rate limits (429 on Render).
 */

const CACHE_TTL_MS = 10 * 60 * 1000;
const CITY_KEY = "ember-weather-city";

function wmoCondition(code) {
  if (code === 0) return { condition: "Clear sky", icon_key: "sun" };
  if (code === 1 || code === 2) return { condition: "Partly cloudy", icon_key: "cloud" };
  if (code === 3) return { condition: "Overcast", icon_key: "cloud" };
  if (code === 45 || code === 48) return { condition: "Foggy", icon_key: "fog" };
  if ([51, 53, 55, 56, 57].includes(code)) return { condition: "Drizzle", icon_key: "rain" };
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return { condition: "Rain", icon_key: "rain" };
  if ([71, 73, 75, 77, 85, 86].includes(code)) return { condition: "Snow", icon_key: "snow" };
  if ([95, 96, 99].includes(code)) return { condition: "Thunderstorm", icon_key: "storm" };
  return { condition: "Cloudy", icon_key: "cloud" };
}

export function getSavedWeatherCity() {
  try {
    return localStorage.getItem(CITY_KEY) || "New Delhi";
  } catch {
    return "New Delhi";
  }
}

export function saveWeatherCity(city) {
  try {
    localStorage.setItem(CITY_KEY, city);
  } catch {
    // Ignore storage errors
  }
}

export async function fetchBrowserWeather(cityInput) {
  const targetCity = (cityInput || getSavedWeatherCity() || "New Delhi").trim();
  const cacheKey = `ember-weather-cache-${targetCity.toLowerCase()}`;

  try {
    const raw = localStorage.getItem(cacheKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.ts && Date.now() - parsed.ts < CACHE_TTL_MS && parsed.data?.available) {
        return { ...parsed.data, cached: true };
      }
    }
  } catch {
    // Ignore cache read errors
  }

  const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
    targetCity
  )}&count=1&language=en&format=json`;
  const geoResp = await fetch(geoUrl);
  if (!geoResp.ok) throw new Error(`Geocoding failed (${geoResp.status})`);
  const geoData = await geoResp.json();
  const place = geoData?.results?.[0];
  if (!place) {
    return {
      available: false,
      city: targetCity,
      error: `City '${targetCity}' not found. Try a larger nearby city.`,
      fetched_at: new Date().toISOString(),
    };
  }

  const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m&timezone=auto`;
  const fcResp = await fetch(forecastUrl);
  if (!fcResp.ok) throw new Error(`Forecast failed (${fcResp.status})`);
  const forecast = await fcResp.json();
  const current = forecast?.current || {};
  const { condition, icon_key } = wmoCondition(Number(current.weather_code ?? 3));

  const result = {
    available: true,
    city: place.name || targetCity,
    country: place.country || null,
    temperature_c: Number((current.temperature_2m ?? 0).toFixed(1)),
    feels_like_c: Number((current.apparent_temperature ?? 0).toFixed(1)),
    humidity_percent: Math.round(current.relative_humidity_2m ?? 0),
    wind_speed_kmh: Number((current.wind_speed_10m ?? 0).toFixed(1)),
    condition,
    icon_key,
    is_day: Boolean(current.is_day ?? 1),
    timezone: forecast?.timezone || null,
    cached: false,
    error: null,
    fetched_at: new Date().toISOString(),
  };

  if (cityInput) saveWeatherCity(result.city);
  try {
    localStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), data: result }));
  } catch {
    // Ignore cache write errors
  }

  return result;
}
