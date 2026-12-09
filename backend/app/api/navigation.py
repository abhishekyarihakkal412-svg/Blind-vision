"""Smart Voice Navigation endpoints (destination search, walking routes, reverse geocode)."""

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status

from app.api.deps import get_optional_user
from app.schemas.navigation import (
    NavigationRouteRequest,
    NavigationRouteResponse,
    NavigationSearchRequest,
    NavigationSearchResponse,
    ReverseGeocodeRequest,
    ReverseGeocodeResponse,
)
from app.services.navigation_service import (
    calculate_walking_route,
    reverse_geocode,
    search_destinations,
)

router = APIRouter(prefix="/api/navigation", tags=["Smart Navigation"])


@router.post("/search", response_model=NavigationSearchResponse)
async def navigation_search(
    payload: NavigationSearchRequest,
    _: Optional[dict] = Depends(get_optional_user),
) -> NavigationSearchResponse:
    """Search nearby public places or free-text destinations sorted by distance."""
    return await search_destinations(
        query=payload.query,
        category=payload.category,
        latitude=payload.latitude,
        longitude=payload.longitude,
        radius_meters=payload.radius_meters,
        strict_nearby=payload.strict_nearby,
        language=payload.language,
    )


@router.post("/route", response_model=NavigationRouteResponse)
async def navigation_route(
    payload: NavigationRouteRequest,
    _: Optional[dict] = Depends(get_optional_user),
) -> NavigationRouteResponse:
    """Calculate a walking route with step-by-step instructions and safety notices."""
    try:
        return await calculate_walking_route(
            origin_lat=payload.origin_lat,
            origin_lng=payload.origin_lng,
            dest_lat=payload.dest_lat,
            dest_lng=payload.dest_lng,
            dest_name=payload.dest_name,
            language=payload.language,
        )
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        )


@router.post("/reverse", response_model=ReverseGeocodeResponse)
async def navigation_reverse_geocode(
    payload: ReverseGeocodeRequest,
    _: Optional[dict] = Depends(get_optional_user),
) -> ReverseGeocodeResponse:
    """Translate GPS coordinates into a spoken street and neighborhood label."""
    return await reverse_geocode(
        latitude=payload.latitude,
        longitude=payload.longitude,
        language=payload.language,
    )

