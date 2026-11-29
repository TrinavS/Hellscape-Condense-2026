"""Small server-side client for openrouteservice (ORS) routing and geocoding."""

import json
import os
from functools import lru_cache
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen


ORS_API_KEY = os.getenv("OPENROUTESERVICE_API_KEY", "").strip()
ORS_BASE_URL = os.getenv(
    "OPENROUTESERVICE_BASE_URL", "https://api.heigit.org/openrouteservice"
).rstrip("/")
ORS_PROFILE = os.getenv("OPENROUTESERVICE_PROFILE", "driving-hgv").strip()
ORS_GEOCODING_URL = os.getenv(
    "OPENROUTESERVICE_GEOCODING_URL", "https://api.heigit.org/pelias/v1"
).rstrip("/")


class ORSError(RuntimeError):
    """An ORS request could not be completed or did not return usable data."""


def _request_json(url, method="GET", body=None):
    if not ORS_API_KEY:
        return None
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {"Authorization": ORS_API_KEY, "Accept": "application/json"}
    if body is not None:
        headers["Content-Type"] = "application/json"
    outbound = Request(url, data=data, headers=headers, method=method)
    try:
        with urlopen(outbound, timeout=20) as response:
            return json.loads(response.read().decode("utf-8"))
    except (HTTPError, URLError, TimeoutError, json.JSONDecodeError) as exc:
        detail = ""
        if isinstance(exc, HTTPError):
            try:
                detail = exc.read().decode("utf-8", errors="replace")[:500]
            except Exception:
                pass
        raise ORSError(f"ORS request failed: {exc}{': ' + detail if detail else ''}") from exc


def directions(points):
    """Return road geometry and summary for ordered (lat, lon) waypoints."""
    if not ORS_API_KEY:
        return None
    if len(points) < 2:
        return None
    coordinates = [[float(lon), float(lat)] for lat, lon in points]
    url = f"{ORS_BASE_URL}/v2/directions/{ORS_PROFILE}/geojson"
    payload = _request_json(url, "POST", {"coordinates": coordinates, "instructions": False})
    try:
        feature = payload["features"][0]
        geometry = feature["geometry"]["coordinates"]
        summary = feature["properties"]["summary"]
        if len(geometry) < 2:
            raise ValueError("route geometry has fewer than two points")
        return {
            "coordinates": geometry,
            "distance_m": float(summary["distance"]),
            "duration_s": float(summary["duration"]),
            "source": "OpenRouteService",
        }
    except (KeyError, IndexError, TypeError, ValueError) as exc:
        raise ORSError("ORS returned an invalid directions response") from exc


@lru_cache(maxsize=2048)
def geocode_place(text):
    """Resolve a place/address name to its best-match WGS84 coordinate."""
    if not ORS_API_KEY:
        raise ORSError("Place-name lookup requires OPENROUTESERVICE_API_KEY")
    name = str(text or "").strip()
    if not name:
        raise ORSError("Enter a place name")
    query = urlencode({"text": name, "size": 1})
    payload = _request_json(f"{ORS_GEOCODING_URL}/search?{query}")
    try:
        feature = payload["features"][0]
        lon, lat = feature["geometry"]["coordinates"][:2]
        label = feature["properties"].get("label") or feature["properties"].get("name") or name
        if not (-90 <= float(lat) <= 90 and -180 <= float(lon) <= 180):
            raise ValueError("invalid coordinate")
        return {"lat": float(lat), "lon": float(lon), "label": str(label)}
    except (KeyError, IndexError, TypeError, ValueError) as exc:
        raise ORSError(f"Could not find a location matching '{name}'") from exc


@lru_cache(maxsize=4096)
def reverse_geocode(lat, lon):
    """Return a nearby human-readable place label for a WGS84 coordinate."""
    if not ORS_API_KEY:
        return None
    query = urlencode({"point.lat": lat, "point.lon": lon, "size": 1})
    url = f"{ORS_GEOCODING_URL}/reverse?{query}"
    payload = _request_json(url)
    try:
        properties = payload["features"][0]["properties"]
        return properties.get("label") or properties.get("name")
    except (KeyError, IndexError, TypeError):
        return None
