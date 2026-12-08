import json
import os
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

_LOCK = threading.Lock()
_NEXT_AT = 0.0


class AddressLookupError(Exception):
    pass


def _get_json(url):
    global _NEXT_AT
    with _LOCK:
        wait = _NEXT_AT - time.monotonic()
        if wait > 0:
            time.sleep(wait)
        request = urllib.request.Request(
            url,
            headers={
                "User-Agent": "WSGWelcomeForms/1.0 (account address lookup)",
                "Accept": "application/json",
                "Accept-Language": "en-ZA,en;q=0.9",
            },
        )
        try:
            with urllib.request.urlopen(request, timeout=8) as response:
                payload = json.loads(response.read().decode("utf-8"))
        except (OSError, ValueError, TimeoutError) as exc:
            raise AddressLookupError("Address search is unavailable.") from exc
        finally:
            _NEXT_AT = time.monotonic() + 1.05
    return payload


def format_address(address):
    if not isinstance(address, dict):
        return ""
    street = " ".join(
        part.strip()
        for part in (address.get("house_number"), address.get("road"))
        if isinstance(part, str) and part.strip()
    )
    suburb = _first(address, "suburb", "neighbourhood", "quarter", "hamlet")
    city = _first(address, "city", "town", "village", "municipality")
    province = _first(address, "state")
    postcode = _first(address, "postcode")
    parts = []
    for part in (street, suburb, city, province, postcode):
        if part and part not in parts:
            parts.append(part)
    return ", ".join(parts)[:300]


def _first(address, *keys):
    for key in keys:
        value = address.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    return ""


def _label(item):
    if not isinstance(item, dict):
        return ""
    label = format_address(item.get("address") or {})
    if not label:
        label = item.get("display_name") or ""
        if isinstance(label, str):
            label = label.replace(", South Africa", "")
    return " ".join(str(label).split())[:300]


def _google_autocomplete(text, key):
    request = urllib.request.Request(
        "https://places.googleapis.com/v1/places:autocomplete",
        data=json.dumps({
            "input": text,
            "includedRegionCodes": ["za"],
            "languageCode": "en",
        }).encode(),
        headers={
            "Content-Type": "application/json",
            "X-Goog-Api-Key": key,
            "X-Goog-FieldMask": "suggestions.placePrediction.text.text",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=8) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        raise AddressLookupError("Address search is unavailable.") from exc
    except (OSError, ValueError, TimeoutError) as exc:
        raise AddressLookupError("Address search is unavailable.") from exc
    suggestions = payload.get("suggestions") if isinstance(payload, dict) else None
    if not isinstance(suggestions, list):
        return []
    results = []
    for item in suggestions:
        prediction = item.get("placePrediction") if isinstance(item, dict) else None
        label_text = prediction.get("text") if isinstance(prediction, dict) else None
        label = label_text.get("text") if isinstance(label_text, dict) else ""
        label = " ".join(str(label).split())[:300]
        if label and label not in results:
            results.append(label)
    return results[:5]


def search_addresses(query):
    text = " ".join((query or "").split())[:120]
    if len(text) < 3:
        return []
    key = os.environ.get("GOOGLE_MAPS_API_KEY", "").strip()
    if key:
        return _google_autocomplete(text, key)
    url = "https://nominatim.openstreetmap.org/search?" + urllib.parse.urlencode({
        "q": text,
        "format": "json",
        "addressdetails": "1",
        "countrycodes": "za",
        "limit": "5",
    })
    payload = _get_json(url)
    if not isinstance(payload, list):
        return []
    results = []
    for item in payload:
        label = _label(item)
        if label and label not in results:
            results.append(label)
    return results


def reverse_address(latitude, longitude):
    url = "https://nominatim.openstreetmap.org/reverse?" + urllib.parse.urlencode({
        "lat": f"{latitude:.6f}",
        "lon": f"{longitude:.6f}",
        "format": "json",
        "addressdetails": "1",
        "zoom": "14",
    })
    payload = _get_json(url)
    if not isinstance(payload, dict):
        return ""
    address = payload.get("address") if isinstance(payload.get("address"), dict) else {}
    place = _first(address, "city", "town", "village", "suburb", "municipality", "state")
    return place or _label(payload)
