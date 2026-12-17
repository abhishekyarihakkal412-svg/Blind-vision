import React, { useEffect, useMemo, useState } from 'react';
import { Image, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { MIN_TOUCH_TARGET, RADIUS, SPACING } from '@/constants';
import { useAccessibility } from '@/hooks';
import { LocationFix, NavigationPlace, NavigationRoute } from '@/types';
import { AccessibleText } from './AccessibleText';

interface SmartMapViewProps {
  currentLocation: LocationFix | null;
  destination: NavigationPlace | null;
  route: NavigationRoute | null;
  nearbyPlaces?: NavigationPlace[];
  onRecenterLocation?: () => void;
}

const TILE_SIZE = 256;
const MAP_HEIGHT = 240;

function clampLat(lat: number): number {
  return Math.max(-85.05112878, Math.min(85.05112878, lat));
}

function latLngToWorldPixel(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const siny = Math.sin((clampLat(lat) * Math.PI) / 180);
  const clampedSiny = Math.min(Math.max(siny, -0.9999), 0.9999);
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const x = ((lng + 180) / 360) * scale;
  const y = (0.5 - Math.log((1 + clampedSiny) / (1 - clampedSiny)) / (4 * Math.PI)) * scale;
  return { x, y };
}

/**
 * Cross-platform visual map display paired with accessible text/compass details
 * and TalkBack-accessible Zoom In, Zoom Out, and My Location controls.
 * - On Web: renders an interactive OpenStreetMap/Leaflet iframe.
 * - On Android/iOS: renders real OpenStreetMap raster tiles with live GPS, nearby place,
 *   destination, and route markers without requiring native Google Maps rebuilds.
 */
export function SmartMapView({
  currentLocation,
  destination,
  route,
  nearbyPlaces = [],
  onRecenterLocation,
}: SmartMapViewProps) {
  const { palette, settings, scaleFont, announce, triggerHaptic } = useAccessibility();
  const [zoom, setZoom] = useState(16);
  const [containerWidth, setContainerWidth] = useState(340);
  const [focusMode, setFocusMode] = useState<'user' | 'destination'>('user');
  const [tileErrorCount, setTileErrorCount] = useState(0);

  useEffect(() => {
    if (destination) {
      setFocusMode('destination');
    } else if (currentLocation) {
      setFocusMode('user');
    }
  }, [currentLocation, destination]);

  const overviewHeading =
    settings.language === 'kn'
      ? 'ನಡಿಗೆ ಮಾರ್ಗದ ಸಾರಾಂಶ'
      : settings.language === 'hi'
        ? 'पैदल मार्ग सारांश'
        : 'Smart Navigation Map';

  const hasCoordinate = Boolean(currentLocation || destination);
  const centerLat =
    focusMode === 'destination' && destination
      ? destination.latitude
      : currentLocation?.latitude ?? destination?.latitude ?? 0;
  const centerLng =
    focusMode === 'destination' && destination
      ? destination.longitude
      : currentLocation?.longitude ?? destination?.longitude ?? 0;

  const mapSummary = destination
    ? `Map showing your location and walking route to ${destination.name} at zoom level ${zoom}. ${route ? `${route.steps.length} route steps plotted.` : ''}`
    : currentLocation
      ? `Map centered on your GPS location (${currentLocation.latitude.toFixed(4)}, ${currentLocation.longitude.toFixed(4)}) at zoom level ${zoom}. ${nearbyPlaces.length > 0 ? `${nearbyPlaces.length} nearby places marked.` : ''}`
      : 'Waiting for valid GPS location fix to display the map.';

  const handleZoomIn = () => {
    triggerHaptic('light');
    setZoom((prev) => {
      const next = Math.min(18, prev + 1);
      announce(`Zoomed in to level ${next}.`, { speak: false });
      return next;
    });
  };

  const handleZoomOut = () => {
    triggerHaptic('light');
    setZoom((prev) => {
      const next = Math.max(12, prev - 1);
      announce(`Zoomed out to level ${next}.`, { speak: false });
      return next;
    });
  };

  const handleRecenter = () => {
    triggerHaptic('light');
    setFocusMode('user');
    setZoom(16);
    onRecenterLocation?.();
    if (currentLocation) {
      announce('Centered map on your current GPS location.', { speak: false });
    } else {
      announce('Requesting your current GPS location.', { speak: false });
    }
  };

  const nativeMapData = useMemo(() => {
    if (!hasCoordinate || Platform.OS === 'web') return null;

    const maxTile = Math.pow(2, zoom);
    const centerWorld = latLngToWorldPixel(centerLat, centerLng, zoom);
    const viewLeft = centerWorld.x - containerWidth / 2;
    const viewTop = centerWorld.y - MAP_HEIGHT / 2;

    const minTileX = Math.floor(viewLeft / TILE_SIZE);
    const maxTileX = Math.floor((viewLeft + containerWidth) / TILE_SIZE);
    const minTileY = Math.floor(viewTop / TILE_SIZE);
    const maxTileY = Math.floor((viewTop + MAP_HEIGHT) / TILE_SIZE);

    const tiles: { key: string; url: string; left: number; top: number }[] = [];
    for (let tx = minTileX; tx <= maxTileX; tx += 1) {
      for (let ty = minTileY; ty <= maxTileY; ty += 1) {
        if (ty < 0 || ty >= maxTile) continue;
        const wrappedX = ((tx % maxTile) + maxTile) % maxTile;
        tiles.push({
          key: `${zoom}_${wrappedX}_${ty}`,
          url: `https://tile.openstreetmap.org/${zoom}/${wrappedX}/${ty}.png`,
          left: tx * TILE_SIZE - viewLeft,
          top: ty * TILE_SIZE - viewTop,
        });
      }
    }

    const project = (lat: number, lng: number) => {
      const wp = latLngToWorldPixel(lat, lng, zoom);
      return {
        x: wp.x - viewLeft,
        y: wp.y - viewTop,
      };
    };

    const userPos = currentLocation
      ? project(currentLocation.latitude, currentLocation.longitude)
      : null;
    const destPos = destination
      ? project(destination.latitude, destination.longitude)
      : null;
    const nearbyPins = nearbyPlaces.slice(0, 8).map((place, idx) => ({
      id: place.id,
      name: place.name,
      index: idx + 1,
      pos: project(place.latitude, place.longitude),
    }));
    const routeSegments: { key: string; cx: number; cy: number; length: number; angleDeg: number }[] = [];
    const pts = route?.polylinePoints ?? [];
    for (let i = 0; i < pts.length - 1; i += 1) {
      const a = project(pts[i][0], pts[i][1]);
      const b = project(pts[i + 1][0], pts[i + 1][1]);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const length = Math.hypot(dx, dy);
      if (length >= 1) {
        routeSegments.push({
          key: `seg_${i}`,
          cx: (a.x + b.x) / 2,
          cy: (a.y + b.y) / 2,
          length,
          angleDeg: (Math.atan2(dy, dx) * 180) / Math.PI,
        });
      }
    }

    return { tiles, userPos, destPos, nearbyPins, routeSegments };
  }, [
    centerLat,
    centerLng,
    containerWidth,
    currentLocation,
    destination,
    hasCoordinate,
    nearbyPlaces,
    route?.polylinePoints,
    zoom,
  ]);

  if (!hasCoordinate) {
    return (
      <View
        accessible
        accessibilityLabel={mapSummary}
        style={[
          styles.container,
          styles.nativeCard,
          {
            backgroundColor: palette.surfaceElevated,
            borderColor: palette.border,
            borderWidth: palette.highContrast ? 2 : 1.25,
          },
        ]}
      >
        <View style={styles.nativeRow}>
          <Ionicons name="map-outline" size={scaleFont(28)} color={palette.secondary} />
          <View style={styles.nativeInfo}>
            <AccessibleText variant="label" bold>
              {overviewHeading}
            </AccessibleText>
            <AccessibleText variant="caption" tone="secondary">
              {mapSummary}
            </AccessibleText>
          </View>
        </View>
      </View>
    );
  }

  if (Platform.OS === 'web') {
    const polyJson = JSON.stringify(route?.polylinePoints ?? []);
    const nearbyJson = JSON.stringify(
      nearbyPlaces.slice(0, 10).map((p) => ({
        lat: p.latitude,
        lng: p.longitude,
        name: p.name,
      }))
    );
    const destJson = JSON.stringify(
      destination
        ? {
            lat: destination.latitude,
            lng: destination.longitude,
            name: destination.name,
          }
        : null
    );
    const hasFix = Boolean(currentLocation);
    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <style>
    html, body, #map { margin: 0; padding: 0; width: 100%; height: 100%; background: #0f172a; }
  </style>
</head>
<body>
  <div id="map"></div>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script>
    if (typeof L !== 'undefined') {
      var map = L.map('map').setView([${centerLat}, ${centerLng}], ${zoom});
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© OpenStreetMap'
      }).addTo(map);
      if (${hasFix ? 'true' : 'false'}) {
        L.circleMarker([${currentLocation?.latitude ?? centerLat}, ${currentLocation?.longitude ?? centerLng}], {
          radius: 8, color: '#38bdf8', fillColor: '#38bdf8', fillOpacity: 0.9
        }).addTo(map).bindPopup('You are here');
      }
      var nearby = ${nearbyJson};
      nearby.forEach(function(n) {
        L.circleMarker([n.lat, n.lng], {
          radius: 6, color: '#f59e0b', fillColor: '#fbbf24', fillOpacity: 0.85
        }).addTo(map).bindPopup(n.name);
      });
      var dest = ${destJson};
      if (dest) {
        L.marker([dest.lat, dest.lng]).addTo(map).bindPopup(dest.name);
      }
      var pts = ${polyJson};
      if (pts && pts.length > 1) {
        var line = L.polyline(pts, { color: '#22d3ee', weight: 5 }).addTo(map);
        map.fitBounds(line.getBounds(), { padding: [24, 24] });
      }
    } else {
      document.getElementById('map').innerHTML = '<div style="color:#94a3b8;font-family:sans-serif;padding:16px;text-align:center;">Map preview offline — spoken GPS walking directions remain active below.</div>';
    }
  </script>
</body>
</html>`;

    return (
      <View
        accessible
        accessibilityLabel={mapSummary}
        style={[
          styles.container,
          {
            backgroundColor: palette.surface,
            borderColor: palette.border,
            borderWidth: palette.highContrast ? 2 : 1.25,
          },
        ]}
      >
        <View style={styles.webFrameWrap}>
          {React.createElement('iframe', {
            title: 'VisionMate Walking Navigation Map',
            srcDoc: html,
            style: {
              width: '100%',
              height: MAP_HEIGHT,
              border: '0px',
              borderRadius: 12,
            },
          })}
        </View>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: palette.surfaceElevated,
          borderColor: palette.border,
          borderWidth: palette.highContrast ? 2 : 1.25,
        },
      ]}
    >
      <View
        accessible
        accessibilityLabel={mapSummary}
        onLayout={(e) => setContainerWidth(Math.max(240, e.nativeEvent.layout.width))}
        style={styles.nativeMapCanvas}
      >
        {nativeMapData?.tiles.map((tile) => (
          <Image
            key={tile.key}
            source={{
              uri: tile.url,
              headers: {
                'User-Agent': 'VisionMate/1.0 (+https://github.com/abhishekyarihakkal412-svg/Blind-vision)',
              },
            }}
            onError={() => setTileErrorCount((c) => c + 1)}
            style={[
              styles.tileImage,
              { left: tile.left, top: tile.top, width: TILE_SIZE, height: TILE_SIZE },
            ]}
          />
        ))}

        {nativeMapData?.routeSegments.map((seg) => (
          <View
            key={seg.key}
            style={[
              styles.routeSegment,
              {
                left: seg.cx - seg.length / 2,
                top: seg.cy - 2.5,
                width: seg.length,
                transform: [{ rotate: `${seg.angleDeg}deg` }],
              },
            ]}
          />
        ))}

        {tileErrorCount > 3 ? (
          <View style={styles.offlineTileBadge}>
            <AccessibleText variant="caption" style={{ color: '#F8FAFC' }}>
              Map tiles unavailable offline — GPS markers & spoken directions active
            </AccessibleText>
          </View>
        ) : null}

        {nativeMapData?.nearbyPins.map((pin) => (
          <View
            key={pin.id}
            accessibilityLabel={`Nearby place ${pin.index}: ${pin.name}`}
            style={[
              styles.nearbyMarker,
              { left: pin.pos.x - 11, top: pin.pos.y - 11 },
            ]}
          >
            <AccessibleText variant="caption" bold style={styles.markerText}>
              {pin.index}
            </AccessibleText>
          </View>
        ))}

        {nativeMapData?.userPos ? (
          <View
            accessibilityLabel="Your current GPS location"
            style={[
              styles.userMarker,
              {
                left: nativeMapData.userPos.x - 10,
                top: nativeMapData.userPos.y - 10,
              },
            ]}
          />
        ) : null}

        {nativeMapData?.destPos ? (
          <View
            accessibilityLabel={`Destination marker: ${destination?.name ?? 'Selected destination'}`}
            style={[
              styles.destMarker,
              {
                left: nativeMapData.destPos.x - 12,
                top: nativeMapData.destPos.y - 24,
              },
            ]}
          >
            <Ionicons name="location" size={24} color="#EF4444" />
          </View>
        ) : null}
      </View>

      {/* Accessible Map Controls */}
      <View
        style={[
          styles.controlsBar,
          { backgroundColor: palette.surface, borderTopColor: palette.border },
        ]}
      >
        <Pressable
          onPress={handleZoomIn}
          accessibilityRole="button"
          accessibilityLabel="Zoom in map"
          accessibilityHint="Increases map zoom level"
          style={[styles.controlBtn, { borderColor: palette.border }]}
        >
          <Ionicons name="add" size={scaleFont(20)} color={palette.textPrimary} />
          <AccessibleText variant="caption" bold>
            Zoom In
          </AccessibleText>
        </Pressable>

        <Pressable
          onPress={handleZoomOut}
          accessibilityRole="button"
          accessibilityLabel="Zoom out map"
          accessibilityHint="Decreases map zoom level"
          style={[styles.controlBtn, { borderColor: palette.border }]}
        >
          <Ionicons name="remove" size={scaleFont(20)} color={palette.textPrimary} />
          <AccessibleText variant="caption" bold>
            Zoom Out
          </AccessibleText>
        </Pressable>

        <Pressable
          onPress={handleRecenter}
          accessibilityRole="button"
          accessibilityLabel="Center map on my location"
          accessibilityHint="Centers the map on your current GPS coordinates"
          style={[styles.controlBtn, { borderColor: palette.primary }]}
        >
          <Ionicons name="locate-outline" size={scaleFont(20)} color={palette.primary} />
          <AccessibleText variant="caption" bold tone="accent">
            My Location
          </AccessibleText>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
    marginBottom: SPACING.md,
  },
  webFrameWrap: {
    width: '100%',
    height: MAP_HEIGHT,
  },
  nativeMapCanvas: {
    width: '100%',
    height: MAP_HEIGHT,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
    position: 'relative',
  },
  tileImage: {
    position: 'absolute',
  },
  routeSegment: {
    position: 'absolute',
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#22D3EE',
  },
  offlineTileBadge: {
    position: 'absolute',
    bottom: 6,
    left: 8,
    right: 8,
    backgroundColor: 'rgba(15, 23, 42, 0.85)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  userMarker: {
    position: 'absolute',
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#38BDF8',
    borderWidth: 3,
    borderColor: '#FFFFFF',
  },
  nearbyMarker: {
    position: 'absolute',
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#F59E0B',
    borderWidth: 1.5,
    borderColor: '#111827',
    alignItems: 'center',
    justifyContent: 'center',
  },
  markerText: {
    color: '#111827',
    fontSize: 11,
  },
  destMarker: {
    position: 'absolute',
  },
  controlsBar: {
    flexDirection: 'row',
    gap: SPACING.xs,
    padding: SPACING.sm,
    borderTopWidth: 1,
  },
  controlBtn: {
    flex: 1,
    minHeight: MIN_TOUCH_TARGET - 4,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingHorizontal: SPACING.xs,
  },
  nativeCard: {
    padding: SPACING.md,
  },
  nativeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  nativeInfo: {
    flex: 1,
    gap: 2,
  },
});
