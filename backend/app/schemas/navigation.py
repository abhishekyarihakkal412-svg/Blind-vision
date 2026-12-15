"""Pydantic schemas for Smart Voice Navigation (search, walking routes, reverse geocode)."""

from typing import List, Literal, Optional

from pydantic import BaseModel, Field

from app.utils.language import SupportedLanguage

PlaceCategory = Literal[
    "all",
    "hospital",
    "clinic",
    "pharmacy",
    "restaurant",
    "hotel",
    "atm",
    "bank",
    "bus_stop",
    "railway_station",
    "shopping_centre",
    "petrol_station",
    "police_station",
    "college",
    "public_place",
]


class NavigationPlace(BaseModel):
    id: str
    name: str
    category: PlaceCategory = "public_place"
    address: str
    latitude: float
    longitude: float
    distance_meters: int = 0
    open_now: Optional[bool] = None


class NavigationSearchRequest(BaseModel):
    query: str = Field(default="", max_length=300)
    category: PlaceCategory = "all"
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)
    radius_meters: int = Field(default=500, ge=100, le=50000)
    strict_nearby: bool = True
    accuracy_meters: Optional[float] = Field(default=None, ge=0)
    language: SupportedLanguage = "en"


class NavigationSearchResponse(BaseModel):
    places: List[NavigationPlace]
    provider: Literal["google-places", "osm-overpass", "osm-nominatim"]
    search_radius_meters: int = 500
    expanded_radius: bool = False
    needs_clarification: bool = False
    clarification_message: Optional[str] = None


class NavigationRouteStep(BaseModel):
    index: int
    instruction: str
    maneuver: str
    street_name: str = ""
    distance_meters: int
    duration_seconds: int
    start_lat: float
    start_lng: float
    end_lat: float
    end_lng: float


class NavigationRouteRequest(BaseModel):
    origin_lat: float = Field(..., ge=-90, le=90)
    origin_lng: float = Field(..., ge=-180, le=180)
    dest_lat: float = Field(..., ge=-90, le=90)
    dest_lng: float = Field(..., ge=-180, le=180)
    dest_name: str = Field(..., min_length=1, max_length=250)
    language: SupportedLanguage = "en"


class NavigationRouteResponse(BaseModel):
    provider: Literal["google-directions", "osrm-foot"]
    destination_name: str
    total_distance_meters: int
    estimated_duration_seconds: int
    steps: List[NavigationRouteStep]
    polyline_points: List[List[float]]
    safety_disclaimer: str
    gps_uncertainty_note: str


class ReverseGeocodeRequest(BaseModel):
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)
    language: SupportedLanguage = "en"


class ReverseGeocodeResponse(BaseModel):
    address: str
    area: str
    provider: Literal["google-geocoding", "osm-nominatim", "coordinates-fallback"]

