import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RADIUS, SPACING } from '@/constants';
import { useAccessibility } from '@/hooks';
import { LocationFix, NavigationPlace, NavigationRoute } from '@/types';
import { AccessibleText } from './AccessibleText';

interface SmartMapViewProps {
  currentLocation: LocationFix | null;
  destination: NavigationPlace | null;
  route: NavigationRoute | null;
}

/**
 * Cross-platform visual map display paired with accessible text/compass details.
 * Renders an interactive OpenStreetMap/Leaflet map frame on Web without crashing Metro,
 * and an accessible high-contrast tactical route overview card on Android/iOS/Expo Go.
 */
export function SmartMapView({
  currentLocation,
  destination,
  route,
}: SmartMapViewProps) {
  const { palette, settings, scaleFont } = useAccessibility();

  const overviewHeading =
    settings.language === 'kn'
      ? 'ನಡಿಗೆ ಮಾರ್ಗದ ಸಾರಾಂಶ'
      : settings.language === 'hi'
        ? 'पैदल मार्ग सारांश'
        : 'Walking Route Overview';

  const centerLat = currentLocation?.latitude ?? destination?.latitude ?? 15.3647;
  const centerLng = currentLocation?.longitude ?? destination?.longitude ?? 75.124;

  const mapSummary = destination
    ? `Map view showing your location and walking route to ${destination.name}. ${route ? `${route.steps.length} route steps plotted.` : ''}`
    : currentLocation
      ? `Map centered near latitude ${centerLat.toFixed(4)}, longitude ${centerLng.toFixed(4)}.`
      : 'Map waiting for GPS location permission.';

  if (Platform.OS === 'web') {
    const polyJson = JSON.stringify(route?.polylinePoints ?? []);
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
      var map = L.map('map').setView([${centerLat}, ${centerLng}], 16);
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© OpenStreetMap'
      }).addTo(map);
      if (${hasFix ? 'true' : 'false'}) {
        L.circleMarker([${centerLat}, ${centerLng}], {
          radius: 8, color: '#38bdf8', fillColor: '#38bdf8', fillOpacity: 0.9
        }).addTo(map).bindPopup('You are here');
      }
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
          {/* react-native-web renders iframe cleanly on web platform */}
          {React.createElement('iframe', {
            title: 'VisionMate Walking Navigation Map',
            srcDoc: html,
            style: {
              width: '100%',
              height: 220,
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
        <Ionicons
          name="map-outline"
          size={scaleFont(28)}
          color={palette.secondary}
        />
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

const styles = StyleSheet.create({
  container: {
    borderRadius: RADIUS.lg,
    overflow: 'hidden',
    marginBottom: SPACING.md,
  },
  webFrameWrap: {
    width: '100%',
    height: 220,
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

