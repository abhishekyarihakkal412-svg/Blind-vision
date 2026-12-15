"""Destination search, walking turn-by-turn routing, and reverse geocoding with safety notices."""

import math
import re
from typing import Any, Dict, List, Optional, Tuple

import httpx

from app.core.config import get_settings
from app.schemas.navigation import (
    NavigationPlace,
    NavigationRouteResponse,
    NavigationRouteStep,
    NavigationSearchResponse,
    PlaceCategory,
    ReverseGeocodeResponse,
)

USER_AGENT = "VisionMate-Accessibility-Assistant/1.0"
MAX_SEARCH_RADIUS_METERS = 50000

AMBIGUOUS_QUERIES = {
    "",
    "place",
    "somewhere",
    "nearby",
    "near me",
    "there",
    "destination",
    "location",
    "go",
    "navigate",
}

CATEGORY_OVERPASS_FILTERS: Dict[PlaceCategory, str] = {
    "hospital": 'nwr["amenity"~"hospital|clinic|doctors"]',
    "clinic": 'nwr["amenity"~"clinic|doctors"]',
    "pharmacy": 'nwr["amenity"~"pharmacy|chemist"]',
    "atm": 'nwr["amenity"="atm"];nwr["amenity"="bank"]["atm"="yes"]',
    "bank": 'nwr["amenity"="bank"]',
    "hotel": 'nwr["tourism"~"hotel|guest_house|hostel"]',
    "petrol_station": 'nwr["amenity"="fuel"]',
    "police_station": 'nwr["amenity"="police"]',
    "college": 'nwr["amenity"~"college|university|school"]',
    "bus_stop": 'nwr["highway"="bus_stop"];nwr["amenity"="bus_station"];nwr["public_transport"~"platform|station"]["bus"="yes"]',
    "railway_station": 'nwr["railway"~"station|halt"]',
    "restaurant": 'nwr["amenity"~"restaurant|cafe|fast_food"]',
    "shopping_centre": 'nwr["shop"~"mall|supermarket|department_store"]',
    "public_place": 'nwr["amenity"~"pharmacy|bank|atm|post_office|police|library|community_centre"];nwr["leisure"="park"]',
    "all": 'nwr["amenity"~"hospital|pharmacy|atm|college|university|restaurant|bank|police|fuel"];nwr["highway"="bus_stop"];nwr["railway"="station"]',
}

CATEGORY_KEYWORDS: Dict[PlaceCategory, str] = {
    "hospital": "hospital",
    "clinic": "clinic",
    "pharmacy": "pharmacy",
    "atm": "ATM",
    "bank": "bank",
    "hotel": "hotel",
    "petrol_station": "petrol station",
    "police_station": "police station",
    "college": "college",
    "bus_stop": "bus stop",
    "railway_station": "railway station",
    "restaurant": "restaurant",
    "shopping_centre": "shopping mall",
    "public_place": "public place",
    "all": "nearby place",
}

GOOGLE_NEW_INCLUDED_TYPES: Dict[PlaceCategory, List[str]] = {
    "hospital": ["hospital", "doctor"],
    "clinic": ["doctor", "hospital"],
    "pharmacy": ["pharmacy", "drugstore"],
    "atm": ["atm"],
    "bank": ["bank"],
    "hotel": ["hotel", "lodging"],
    "petrol_station": ["gas_station"],
    "police_station": ["police"],
    "college": ["university", "school"],
    "bus_stop": ["bus_stop", "bus_station"],
    "railway_station": ["train_station", "subway_station", "light_rail_station", "transit_station"],
    "restaurant": ["restaurant", "cafe"],
    "shopping_centre": ["shopping_mall", "supermarket", "department_store"],
    "public_place": ["pharmacy", "atm", "bank", "post_office", "police", "library", "park"],
    "all": [
        "hospital",
        "pharmacy",
        "atm",
        "bus_stop",
        "train_station",
        "restaurant",
        "bank",
        "supermarket",
    ],
}

GOOGLE_LEGACY_TYPES: Dict[PlaceCategory, str] = {
    "hospital": "hospital",
    "clinic": "doctor",
    "pharmacy": "pharmacy",
    "atm": "atm",
    "bank": "bank",
    "hotel": "lodging",
    "petrol_station": "gas_station",
    "police_station": "police",
    "college": "university",
    "bus_stop": "bus_station",
    "railway_station": "train_station",
    "restaurant": "restaurant",
    "shopping_centre": "shopping_mall",
    "public_place": "pharmacy",
    "all": "",
}


def haversine_meters(lat1: float, lng1: float, lat2: float, lng2: float) -> int:
    """Calculate great-circle distance in meters between two WGS84 coordinates."""
    r = 6371000.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlmb = math.radians(lng2 - lng1)
    a = (
        math.sin(dphi / 2) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(dlmb / 2) ** 2
    )
    return int(round(2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))))


def _localize(language: str, en: str, kn: str, hi: str) -> str:
    if language == "kn":
        return kn
    if language == "hi":
        return hi
    return en


def get_navigation_safety_notices(language: str) -> Tuple[str, str]:
    """Return strict mandatory assistive safety disclaimer and GPS uncertainty notice."""
    safety = _localize(
        language,
        "GPS guidance cannot detect obstacles, curbs, stairs, holes, or moving vehicles. It cannot determine whether a road is safe to cross. Always use a white cane, guide dog, or professional Orientation and Mobility skills. VisionMate navigation is an additional aid and does not replace established mobility techniques.",
        "GPS ಮಾರ್ಗದರ್ಶನವು ಅಡೆತಡೆಗಳು, ಕರ್ಬ್‌ಗಳು, ಮೆಟ್ಟಿಲುಗಳು, ಗುಂಡಿಗಳು ಅಥವಾ ಚಲಿಸುವ ವಾಹನಗಳನ್ನು ಪತ್ತೆಹಚ್ಚಲು ಸಾಧ್ಯವಿಲ್ಲ. ರಸ್ತೆ ದಾಟುವುದು ಸುರಕ್ಷಿತವೇ ಎಂಬುದನ್ನು ಇದು ನಿರ್ಧರಿಸಲಾರದು. ಯಾವಾಗಲೂ ಬಿಳಿ ಕೋಲು, ಮಾರ್ಗದರ್ಶಿ ನಾಯಿ ಅಥವಾ ವೃತ್ತಿಪರ ಓರಿಯಂಟೇಶನ್ ಮತ್ತು ಮೊಬಿಲಿಟಿ ಕೌಶಲ್ಯಗಳನ್ನು ಬಳಸಿ. VisionMate ನ್ಯಾವಿಗೇಷನ್ ಹೆಚ್ಚುವರಿ ಸಹಾಯವಾಗಿದೆ ಮತ್ತು ಸ್ಥಾಪಿತ ಚಲನಶೀಲತೆಯ ತಂತ್ರಗಳಿಗೆ ಬದಲಿಯಲ್ಲ.",
        "GPS मार्गदर्शन बाधाओं, कर्ब, सीढ़ियों, गड्ढों या चलते वाहनों का पता नहीं लगा सकता। यह तय नहीं कर सकता कि सड़क पार करना सुरक्षित है या नहीं। हमेशा सफेद छड़ी, गाइड डॉग या पेशेवर ओरिएंटेशन और मोबिलिटी कौशल का उपयोग करें। VisionMate नेविगेशन एक अतिरिक्त सहायता है और स्थापित मोबिलिटी तकनीकों की जगह नहीं लेता।",
    )
    uncertainty = _localize(
        language,
        "GPS accuracy typically varies by 5 to 30 meters outdoors and may drift near tall buildings or indoors.",
        "GPS ನಿಖರತೆಯು ಸಾಮಾನ್ಯವಾಗಿ 5 ರಿಂದ 30 ಮೀಟರ್‌ಗಳವರೆಗೆ ಬದಲಾಗಬಹುದು ಮತ್ತು ಕಟ್ಟಡಗಳ ಹತ್ತಿರ ಬದಲಾಗಬಹುದು.",
        "GPS की सटीकता आमतौर पर 5 से 30 मीटर तक बदलती है और इमारतों के पास भटक सकती है।",
    )
    return safety, uncertainty


def _strip_html(raw: str) -> str:
    return re.sub(r"<[^>]+>", " ", raw).replace("  ", " ").strip()


def _format_osrm_instruction(step: Dict[str, Any], language: str, dest_name: str) -> Tuple[str, str]:
    maneuver = step.get("maneuver") or {}
    m_type = str(maneuver.get("type") or "continue").lower()
    modifier = str(maneuver.get("modifier") or "").lower().replace("_", " ")
    street = str(step.get("name") or "").strip()
    dist = int(round(float(step.get("distance") or 0)))

    if m_type == "arrive":
        text = _localize(
            language,
            f"Arrive near {dest_name}. Carefully verify your entrance and surroundings.",
            f"{dest_name} ಹತ್ತಿರ ತಲುಪಿದ್ದೀರಿ. ಪ್ರವೇಶದ್ವಾರ ಮತ್ತು ಸುತ್ತಮುತ್ತಲನ್ನು ಎಚ್ಚರಿಕೆಯಿಂದ ಪರಿಶೀಲಿಸಿ.",
            f"आप {dest_name} के पास पहुँच गए हैं। कृपया प्रवेश द्वार और आसपास की सावधानीपूर्वक जाँच करें।",
        )
        return text, "arrive"

    if m_type == "depart":
        base_en = f"Start walking{' on ' + street if street else ''}"
        base_kn = f"{street + ' ಮೂಲಕ ' if street else ''}ನಡೆಯಲು ಪ್ರಾರಂಭಿಸಿ"
        base_hi = f"{street + ' पर ' if street else ''}चलना शुरू करें"
    elif m_type in ("turn", "end of road", "fork", "merge", "on ramp", "off ramp", "continue"):
        if "left" in modifier:
            action_en = "Turn slightly left" if "slight" in modifier else "Turn sharp left" if "sharp" in modifier else "Turn left"
            action_kn = "ಎಡಕ್ಕೆ ತಿರುಗಿ"
            action_hi = "बाएँ मुड़ें"
        elif "right" in modifier:
            action_en = "Turn slightly right" if "slight" in modifier else "Turn sharp right" if "sharp" in modifier else "Turn right"
            action_kn = "ಬಲಕ್ಕೆ ತಿರುಗಿ"
            action_hi = "दाएँ मुड़ें"
        elif "uturn" in modifier:
            action_en = "Turn around"
            action_kn = "ಹಿಂದಕ್ಕೆ ತಿರುಗಿ"
            action_hi = "वापस मुड़ें"
        else:
            action_en = "Continue straight"
            action_kn = "ನೇರವಾಗಿ ಮುಂದುವರಿಯಿರಿ"
            action_hi = "सीधे आगे बढ़ें"
        base_en = f"{action_en}{' onto ' + street if street else ''}"
        base_kn = f"{street + ' ಕಡೆಗೆ ' if street else ''}{action_kn}"
        base_hi = f"{street + ' की ओर ' if street else ''}{action_hi}"
    elif m_type == "roundabout":
        exit_num = maneuver.get("exit")
        base_en = f"At the roundabout, take exit {exit_num or 1}{' onto ' + street if street else ''}"
        base_kn = f"ವೃತ್ತದಲ್ಲಿ ಎಕ್ಸಿಟ್ {exit_num or 1} ತೆಗೆದುಕೊಳ್ಳಿ"
        base_hi = f"गोलचक्कर से निकास {exit_num or 1} लें"
    else:
        base_en = f"Continue{' on ' + street if street else ''}"
        base_kn = f"{street + ' ಮೂಲಕ ' if street else ''}ಮುಂದುವರಿಯಿರಿ"
        base_hi = f"{street + ' पर ' if street else ''}आगे बढ़ें"

    if dist > 0:
        text = _localize(
            language,
            f"{base_en} and walk about {dist} meters.",
            f"{base_kn} ಮತ್ತು ಸುಮಾರು {dist} ಮೀಟರ್ ನಡೆಯಿರಿ.",
            f"{base_hi} और लगभग {dist} मीटर चलें।",
        )
    else:
        text = _localize(language, f"{base_en}.", f"{base_kn}.", f"{base_hi}।")

    maneuver_key = f"{m_type}:{modifier}".strip(":")
    return text, maneuver_key


def _has_google_maps_key() -> bool:
    key = get_settings().google_maps_api_key.strip()
    return bool(key) and key != "your-google-maps-api-key"


async def _search_google_places(
    query: str,
    category: PlaceCategory,
    lat: float,
    lng: float,
    radius_meters: int,
) -> Optional[List[NavigationPlace]]:
    """
    Query Google Places API (New) Nearby Search with strict circle locationRestriction
    and distance ranking. Falls back cleanly to Legacy Nearby Search (rankby=distance)
    if Places API (New) is not enabled on the key, and strictly rejects results outside radius.
    """
    api_key = get_settings().google_maps_api_key.strip()
    if not api_key:
        return None

    cleaned_query = query.strip()
    places: List[NavigationPlace] = []

    try:
        async with httpx.AsyncClient(timeout=12.0) as client:
            if not cleaned_query:
                # 1. Google Places API (New) Nearby Search with strict locationRestriction
                new_url = "https://places.googleapis.com/v1/places:searchNearby"
                new_headers = {
                    "Content-Type": "application/json",
                    "X-Goog-Api-Key": api_key,
                    "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.location",
                }
                new_body = {
                    "includedTypes": GOOGLE_NEW_INCLUDED_TYPES.get(
                        category, GOOGLE_NEW_INCLUDED_TYPES["all"]
                    ),
                    "maxResultCount": 15,
                    "rankPreference": "DISTANCE",
                    "locationRestriction": {
                        "circle": {
                            "center": {"latitude": lat, "longitude": lng},
                            "radius": float(radius_meters),
                        }
                    },
                }
                res = await client.post(new_url, headers=new_headers, json=new_body)
                if res.status_code == 200:
                    data = res.json()
                    for item in data.get("places") or []:
                        loc = item.get("location") or {}
                        p_lat = loc.get("latitude")
                        p_lng = loc.get("longitude")
                        if p_lat is None or p_lng is None:
                            continue
                        p_lat_f = float(p_lat)
                        p_lng_f = float(p_lng)
                        dist = haversine_meters(lat, lng, p_lat_f, p_lng_f)
                        if dist > radius_meters:
                            continue
                        disp = item.get("displayName") or {}
                        places.append(
                            NavigationPlace(
                                id=str(item.get("id") or f"gp_{len(places)}"),
                                name=str(disp.get("text") or "Nearby Place"),
                                category=category if category != "all" else "public_place",
                                address=str(item.get("formattedAddress") or "Nearby location"),
                                latitude=p_lat_f,
                                longitude=p_lng_f,
                                distance_meters=dist,
                            )
                        )
                    places.sort(key=lambda p: p.distance_meters)
                    return places[:10]
            else:
                # Google Places API (New) Text Search with strict bounding rectangle restriction
                delta_lat = radius_meters / 111000.0
                cos_lat = max(0.2, abs(math.cos(math.radians(lat))))
                delta_lng = radius_meters / (111000.0 * cos_lat)
                text_url = "https://places.googleapis.com/v1/places:searchText"
                text_headers = {
                    "Content-Type": "application/json",
                    "X-Goog-Api-Key": api_key,
                    "X-Goog-FieldMask": "places.id,places.displayName,places.formattedAddress,places.location",
                }
                text_body = {
                    "textQuery": cleaned_query,
                    "maxResultCount": 15,
                    "rankPreference": "DISTANCE",
                    "locationRestriction": {
                        "rectangle": {
                            "low": {
                                "latitude": max(-89.9, lat - delta_lat),
                                "longitude": max(-179.9, lng - delta_lng),
                            },
                            "high": {
                                "latitude": min(89.9, lat + delta_lat),
                                "longitude": min(179.9, lng + delta_lng),
                            },
                        }
                    },
                }
                res = await client.post(text_url, headers=text_headers, json=text_body)
                if res.status_code == 200:
                    data = res.json()
                    for item in data.get("places") or []:
                        loc = item.get("location") or {}
                        p_lat = loc.get("latitude")
                        p_lng = loc.get("longitude")
                        if p_lat is None or p_lng is None:
                            continue
                        p_lat_f = float(p_lat)
                        p_lng_f = float(p_lng)
                        dist = haversine_meters(lat, lng, p_lat_f, p_lng_f)
                        if dist > radius_meters:
                            continue
                        disp = item.get("displayName") or {}
                        places.append(
                            NavigationPlace(
                                id=str(item.get("id") or f"gp_{len(places)}"),
                                name=str(disp.get("text") or "Nearby Place"),
                                category=category if category != "all" else "public_place",
                                address=str(item.get("formattedAddress") or "Nearby location"),
                                latitude=p_lat_f,
                                longitude=p_lng_f,
                                distance_meters=dist,
                            )
                        )
                    places.sort(key=lambda p: p.distance_meters)
                    return places[:10]

            # 2. Fallback to Classic Google Nearby Search ranked strictly by distance
            legacy_url = "https://maps.googleapis.com/maps/api/place/nearbysearch/json"
            legacy_params: Dict[str, Any] = {
                "location": f"{lat},{lng}",
                "rankby": "distance",
                "key": api_key,
            }
            if cleaned_query:
                legacy_params["keyword"] = cleaned_query
            elif GOOGLE_LEGACY_TYPES.get(category):
                legacy_params["type"] = GOOGLE_LEGACY_TYPES[category]
            else:
                legacy_params["keyword"] = "hospital OR pharmacy OR bus stop OR atm OR restaurant"

            legacy_res = await client.get(legacy_url, params=legacy_params)
            if legacy_res.status_code != 200:
                return None
            legacy_data = legacy_res.json()
            if legacy_data.get("status") not in ("OK", "ZERO_RESULTS"):
                return None
            for item in legacy_data.get("results", []):
                loc = (item.get("geometry") or {}).get("location") or {}
                p_lat = loc.get("lat")
                p_lng = loc.get("lng")
                if p_lat is None or p_lng is None:
                    continue
                p_lat_f = float(p_lat)
                p_lng_f = float(p_lng)
                dist = haversine_meters(lat, lng, p_lat_f, p_lng_f)
                if dist > radius_meters:
                    continue
                places.append(
                    NavigationPlace(
                        id=str(item.get("place_id") or f"gp_{len(places)}"),
                        name=str(item.get("name") or "Place"),
                        category=category if category != "all" else "public_place",
                        address=str(
                            item.get("vicinity")
                            or item.get("formatted_address")
                            or "Nearby location"
                        ),
                        latitude=p_lat_f,
                        longitude=p_lng_f,
                        distance_meters=dist,
                    )
                )
            places.sort(key=lambda p: p.distance_meters)
            return places[:10]
    except Exception:
        return None


async def _search_osm_overpass(
    category: PlaceCategory,
    lat: float,
    lng: float,
    radius_meters: int,
) -> List[NavigationPlace]:
    filter_expr = CATEGORY_OVERPASS_FILTERS.get(
        category, CATEGORY_OVERPASS_FILTERS["public_place"]
    )
    clauses = ";".join(
        f"{part.strip()}(around:{radius_meters},{lat},{lng})"
        for part in filter_expr.split(";")
        if part.strip()
    )
    # Retrieve enough candidates inside radius before computing & sorting exact distance
    ql = f"[out:json][timeout:12];({clauses};);out center 100;"
    url = "https://overpass-api.de/api/interpreter"
    try:
        async with httpx.AsyncClient(
            timeout=14.0, headers={"User-Agent": USER_AGENT}
        ) as client:
            res = await client.post(url, data={"data": ql})
        if res.status_code != 200:
            return []
        elements = res.json().get("elements", [])
        seen = set()
        places: List[NavigationPlace] = []
        for el in elements:
            tags = el.get("tags") or {}
            name = str(tags.get("name") or "").strip()
            if not name:
                if category == "bus_stop":
                    name = str(tags.get("ref") or "Bus Stop")
                elif category == "atm":
                    name = str(tags.get("operator") or tags.get("brand") or "ATM")
                else:
                    continue
            center = el.get("center") or {}
            raw_lat = el.get("lat") if el.get("lat") is not None else center.get("lat")
            raw_lng = el.get("lon") if el.get("lon") is not None else center.get("lon")
            if raw_lat is None or raw_lng is None:
                continue
            p_lat = float(raw_lat)
            p_lng = float(raw_lng)
            dist = haversine_meters(lat, lng, p_lat, p_lng)
            # Enforce strict radius cutoff
            if dist > radius_meters:
                continue
            dedupe_key = (name.lower(), round(p_lat, 4), round(p_lng, 4))
            if dedupe_key in seen:
                continue
            seen.add(dedupe_key)
            addr_parts = [
                str(tags.get("addr:street") or "").strip(),
                str(tags.get("addr:suburb") or "").strip(),
                str(tags.get("addr:city") or "").strip(),
            ]
            address = ", ".join(p for p in addr_parts if p) or str(
                tags.get("amenity") or tags.get("highway") or tags.get("railway") or "Nearby"
            ).replace("_", " ").title()
            places.append(
                NavigationPlace(
                    id=f"osm_{el.get('type', 'n')}_{el.get('id', len(places))}",
                    name=name,
                    category=category if category != "all" else "public_place",
                    address=address,
                    latitude=p_lat,
                    longitude=p_lng,
                    distance_meters=dist,
                )
            )
        places.sort(key=lambda p: p.distance_meters)
        return places[:10]
    except Exception:
        return []


async def _search_osm_nominatim(
    query: str,
    category: PlaceCategory,
    lat: float,
    lng: float,
    radius_meters: int,
) -> List[NavigationPlace]:
    search_term = query.strip() or CATEGORY_KEYWORDS.get(category, "")
    if not search_term:
        return []
    # Tight bounding viewbox around exact radius_meters with bounded=1 so distant places are excluded
    delta_lat = max(0.0045, radius_meters / 111000.0 * 1.1)
    cos_lat = max(0.2, abs(math.cos(math.radians(lat))))
    delta_lng = max(0.0045, radius_meters / (111000.0 * cos_lat) * 1.1)
    viewbox = f"{lng - delta_lng},{lat + delta_lat},{lng + delta_lng},{lat - delta_lat}"
    url = "https://nominatim.openstreetmap.org/search"
    params = {
        "q": search_term,
        "format": "jsonv2",
        "limit": "20",
        "viewbox": viewbox,
        "bounded": "1",
    }
    try:
        async with httpx.AsyncClient(
            timeout=12.0, headers={"User-Agent": USER_AGENT}
        ) as client:
            res = await client.get(url, params=params)
        if res.status_code != 200:
            return []
        items = res.json()
        places: List[NavigationPlace] = []
        for item in items:
            raw_lat = item.get("lat")
            raw_lng = item.get("lon")
            if raw_lat is None or raw_lng is None:
                continue
            p_lat = float(raw_lat)
            p_lng = float(raw_lng)
            dist = haversine_meters(lat, lng, p_lat, p_lng)
            # Never return distant 4-5 km hits inside a strict nearby search
            if dist > radius_meters:
                continue
            display = str(item.get("display_name") or "Place")
            short_name = str(item.get("name") or display.split(",")[0]).strip()
            places.append(
                NavigationPlace(
                    id=f"nom_{item.get('place_id', len(places))}",
                    name=short_name,
                    category=category if category != "all" else "public_place",
                    address=display,
                    latitude=p_lat,
                    longitude=p_lng,
                    distance_meters=dist,
                )
            )
        places.sort(key=lambda p: p.distance_meters)
        return places[:10]
    except Exception:
        return []


async def _run_single_radius_search(
    query: str,
    category: PlaceCategory,
    latitude: float,
    longitude: float,
    radius_meters: int,
) -> Tuple[List[NavigationPlace], str]:
    if _has_google_maps_key():
        google_places = await _search_google_places(
            query=query,
            category=category,
            lat=latitude,
            lng=longitude,
            radius_meters=radius_meters,
        )
        if google_places is not None:
            return google_places, "google-places"

    if not query.strip():
        overpass_places = await _search_osm_overpass(
            category=category,
            lat=latitude,
            lng=longitude,
            radius_meters=radius_meters,
        )
        if overpass_places:
            return overpass_places, "osm-overpass"

    nom_places = await _search_osm_nominatim(
        query=query,
        category=category,
        lat=latitude,
        lng=longitude,
        radius_meters=radius_meters,
    )
    return nom_places, "osm-nominatim"


async def search_destinations(
    query: str,
    category: PlaceCategory,
    latitude: float,
    longitude: float,
    radius_meters: int = 500,
    language: str = "en",
    strict_nearby: bool = True,
) -> NavigationSearchResponse:
    """
    Search nearby destinations strictly around (latitude, longitude):
    Starts at 500 m, expands cleanly to 1,000 m and 2,000 m if empty,
    and never returns distant 4-5 km results silently.
    """
    cleaned_q = query.strip().lower()
    if category == "all" and (cleaned_q in AMBIGUOUS_QUERIES or len(cleaned_q) < 2):
        # Allow explicit category="all" when query is intentionally cleared for nearest-available lookup only if strict_nearby is False,
        # otherwise ask clarification when query is unclear like "nearby" or empty without intent.
        if cleaned_q != "nearest_available":
            return NavigationSearchResponse(
                places=[],
                provider="google-places" if _has_google_maps_key() else "osm-overpass",
                search_radius_meters=500,
                expanded_radius=False,
                needs_clarification=True,
                clarification_message=_localize(
                    language,
                    "Destination name is unclear. Please say a specific place name or category such as nearby hospital, pharmacy, ATM, bus stop, or railway station.",
                    "ಗಮ್ಯಸ್ಥಾನ ಸ್ಪಷ್ಟವಾಗಿಲ್ಲ. ದಯವಿಟ್ಟು ಆಸ್ಪತ್ರೆ, ಫಾರ್ಮಸಿ, ಎಟಿಎಂ, ಬಸ್ ನಿಲ್ದಾಣ ಅಥವಾ ನಿರ್ದಿಷ್ಟ ಸ್ಥಳದ ಹೆಸರನ್ನು ಹೇಳಿ.",
                    "गंतव्य स्पष्ट नहीं है। कृपया अस्पताल, फार्मेसी, एटीएम, बस स्टॉप, रेलवे स्टेशन या किसी स्थान का नाम बोलें।",
                ),
            )

    effective_query = "" if cleaned_q == "nearest_available" else query.strip()

    if strict_nearby:
        start_radius = min(max(radius_meters, 500), MAX_SEARCH_RADIUS_METERS)
        radius_steps = [
            r for r in (500, 1000, 2000, 10000, MAX_SEARCH_RADIUS_METERS) if r >= start_radius
        ] or [MAX_SEARCH_RADIUS_METERS]
    else:
        radius_steps = [min(radius_meters, MAX_SEARCH_RADIUS_METERS)]

    last_provider = "google-places" if _has_google_maps_key() else "osm-nominatim"
    for r in radius_steps:
        capped_r = min(r, MAX_SEARCH_RADIUS_METERS)
        places, provider = await _run_single_radius_search(
            query=effective_query,
            category=category,
            latitude=latitude,
            longitude=longitude,
            radius_meters=capped_r,
        )
        # Strict 50 km maximum radius filter & nearest-first sorting
        filtered_places = [
            p
            for p in places
            if p.distance_meters <= min(capped_r, MAX_SEARCH_RADIUS_METERS)
        ]
        filtered_places.sort(key=lambda p: p.distance_meters)
        last_provider = provider
        if filtered_places:
            return NavigationSearchResponse(
                places=filtered_places,
                provider=provider,  # type: ignore[arg-type]
                search_radius_meters=capped_r,
                expanded_radius=capped_r > radius_steps[0],
            )

    max_checked = min(radius_steps[-1], MAX_SEARCH_RADIUS_METERS)
    return NavigationSearchResponse(
        places=[],
        provider=last_provider,  # type: ignore[arg-type]
        search_radius_meters=max_checked,
        expanded_radius=len(radius_steps) > 1,
        needs_clarification=True,
        clarification_message=_localize(
            language,
            "I couldn't find any matching places within 50 kilometres of your current location.",
            "ನಿಮ್ಮ ಪ್ರಸ್ತುತ ಸ್ಥಳದ 50 ಕಿಲೋಮೀಟರ್ ಒಳಗೆ ಹೊಂದಾಣಿಕೆಯ ಸ್ಥಳಗಳು ಕಂಡುಬಂದಿಲ್ಲ.",
            "आपके वर्तमान स्थान से 50 किलोमीटर के भीतर कोई मिलता-जुलता स्थान नहीं मिला।",
        ),
    )


async def _route_google_walking(
    origin_lat: float,
    origin_lng: float,
    dest_lat: float,
    dest_lng: float,
    dest_name: str,
    language: str,
) -> Optional[NavigationRouteResponse]:
    api_key = get_settings().google_maps_api_key.strip()
    if not api_key:
        return None
    url = "https://maps.googleapis.com/maps/api/directions/json"
    params = {
        "origin": f"{origin_lat},{origin_lng}",
        "destination": f"{dest_lat},{dest_lng}",
        "mode": "walking",
        "language": language,
        "key": api_key,
    }
    try:
        async with httpx.AsyncClient(timeout=14.0) as client:
            res = await client.get(url, params=params)
        if res.status_code != 200:
            return None
        data = res.json()
        if data.get("status") != "OK" or not data.get("routes"):
            return None
        leg = data["routes"][0]["legs"][0]
        steps: List[NavigationRouteStep] = []
        polyline_points: List[List[float]] = []
        for idx, st in enumerate(leg.get("steps", [])):
            s_loc = st.get("start_location") or {}
            e_loc = st.get("end_location") or {}
            s_lat = float(s_loc.get("lat", origin_lat))
            s_lng = float(s_loc.get("lng", origin_lng))
            e_lat = float(e_loc.get("lat", dest_lat))
            e_lng = float(e_loc.get("lng", dest_lng))
            if not polyline_points:
                polyline_points.append([s_lat, s_lng])
            polyline_points.append([e_lat, e_lng])
            steps.append(
                NavigationRouteStep(
                    index=idx,
                    instruction=_strip_html(str(st.get("html_instructions") or "Continue walking.")),
                    maneuver=str(st.get("maneuver") or "continue"),
                    street_name="",
                    distance_meters=int((st.get("distance") or {}).get("value", 0)),
                    duration_seconds=int((st.get("duration") or {}).get("value", 0)),
                    start_lat=s_lat,
                    start_lng=s_lng,
                    end_lat=e_lat,
                    end_lng=e_lng,
                )
            )
        safety, uncertainty = get_navigation_safety_notices(language)
        return NavigationRouteResponse(
            provider="google-directions",
            destination_name=dest_name,
            total_distance_meters=int((leg.get("distance") or {}).get("value", 0)),
            estimated_duration_seconds=int((leg.get("duration") or {}).get("value", 0)),
            steps=steps,
            polyline_points=polyline_points,
            safety_disclaimer=safety,
            gps_uncertainty_note=uncertainty,
        )
    except Exception:
        return None


async def calculate_walking_route(
    origin_lat: float,
    origin_lng: float,
    dest_lat: float,
    dest_lng: float,
    dest_name: str,
    language: str = "en",
) -> NavigationRouteResponse:
    """Calculate a walking route using Google Directions (if keyed) or OSRM foot router."""
    if _has_google_maps_key():
        google_route = await _route_google_walking(
            origin_lat, origin_lng, dest_lat, dest_lng, dest_name, language
        )
        if google_route is not None:
            return google_route

    osrm_endpoints = [
        f"https://routing.openstreetmap.de/routed-foot/route/v1/foot/{origin_lng},{origin_lat};{dest_lng},{dest_lat}",
        f"https://router.project-osrm.org/route/v1/foot/{origin_lng},{origin_lat};{dest_lng},{dest_lat}",
    ]
    params = {"overview": "full", "geometries": "geojson", "steps": "true"}

    last_err = None
    for endpoint in osrm_endpoints:
        try:
            async with httpx.AsyncClient(
                timeout=14.0, headers={"User-Agent": USER_AGENT}
            ) as client:
                res = await client.get(endpoint, params=params)
            if res.status_code != 200:
                continue
            payload = res.json()
            if payload.get("code") != "Ok" or not payload.get("routes"):
                continue

            route = payload["routes"][0]
            geom_coords = (route.get("geometry") or {}).get("coordinates") or []
            polyline_points = [[float(c[1]), float(c[0])] for c in geom_coords]

            steps: List[NavigationRouteStep] = []
            raw_steps = (route.get("legs") or [{}])[0].get("steps") or []
            for idx, st in enumerate(raw_steps):
                st_coords = (st.get("geometry") or {}).get("coordinates") or []
                man_loc = (st.get("maneuver") or {}).get("location") or [origin_lng, origin_lat]
                s_lat = float(st_coords[0][1]) if st_coords else float(man_loc[1])
                s_lng = float(st_coords[0][0]) if st_coords else float(man_loc[0])
                e_lat = float(st_coords[-1][1]) if st_coords else float(dest_lat)
                e_lng = float(st_coords[-1][0]) if st_coords else float(dest_lng)
                instruction, maneuver_key = _format_osrm_instruction(
                    st, language, dest_name
                )
                step_dist = int(round(float(st.get("distance") or 0)))
                # Conservative 1.15 m/s assistive walking pace estimate
                step_dur = max(1, int(round(step_dist / 1.15))) if step_dist > 0 else 0
                steps.append(
                    NavigationRouteStep(
                        index=idx,
                        instruction=instruction,
                        maneuver=maneuver_key,
                        street_name=str(st.get("name") or ""),
                        distance_meters=step_dist,
                        duration_seconds=step_dur,
                        start_lat=s_lat,
                        start_lng=s_lng,
                        end_lat=e_lat,
                        end_lng=e_lng,
                    )
                )

            total_dist = int(round(float(route.get("distance") or haversine_meters(origin_lat, origin_lng, dest_lat, dest_lng))))
            est_duration = max(10, int(round(total_dist / 1.15)))
            safety, uncertainty = get_navigation_safety_notices(language)
            return NavigationRouteResponse(
                provider="osrm-foot",
                destination_name=dest_name,
                total_distance_meters=total_dist,
                estimated_duration_seconds=est_duration,
                steps=steps,
                polyline_points=polyline_points or [[origin_lat, origin_lng], [dest_lat, dest_lng]],
                safety_disclaimer=safety,
                gps_uncertainty_note=uncertainty,
            )
        except Exception as exc:
            last_err = exc
            continue

    raise RuntimeError(
        "Unable to compute walking route right now. Check your internet connection or try again."
    ) from last_err


async def reverse_geocode(
    latitude: float,
    longitude: float,
    language: str = "en",
) -> ReverseGeocodeResponse:
    """Resolve current GPS coordinates to a readable street/area description."""
    if _has_google_maps_key():
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                res = await client.get(
                    "https://maps.googleapis.com/maps/api/geocode/json",
                    params={
                        "latlng": f"{latitude},{longitude}",
                        "language": language,
                        "key": get_settings().google_maps_api_key.strip(),
                    },
                )
            if res.status_code == 200:
                results = res.json().get("results") or []
                if results:
                    formatted = str(results[0].get("formatted_address") or "")
                    area = formatted.split(",")[0].strip() or formatted
                    return ReverseGeocodeResponse(
                        address=formatted,
                        area=area,
                        provider="google-geocoding",
                    )
        except Exception:
            pass

    try:
        async with httpx.AsyncClient(
            timeout=10.0, headers={"User-Agent": USER_AGENT}
        ) as client:
            res = await client.get(
                "https://nominatim.openstreetmap.org/reverse",
                params={"lat": latitude, "lon": longitude, "format": "jsonv2"},
            )
        if res.status_code == 200:
            data = res.json()
            addr = data.get("address") or {}
            road = str(addr.get("road") or addr.get("pedestrian") or "").strip()
            suburb = str(addr.get("suburb") or addr.get("neighbourhood") or addr.get("city") or "").strip()
            area = ", ".join(p for p in (road, suburb) if p) or str(data.get("display_name") or "Current Location")
            return ReverseGeocodeResponse(
                address=str(data.get("display_name") or area),
                area=area,
                provider="osm-nominatim",
            )
    except Exception:
        pass

    return ReverseGeocodeResponse(
        address=f"Latitude {latitude:.5f}, Longitude {longitude:.5f}",
        area=f"{latitude:.4f}, {longitude:.4f}",
        provider="coordinates-fallback",
    )

