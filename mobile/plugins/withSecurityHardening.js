const { withAndroidManifest } = require('@expo/config-plugins');

/**
 * Hardens the production AndroidManifest.xml:
 * 1. Sets android:allowBackup="false" so local emergency contacts and session
 *    data are excluded from ADB/cloud backups.
 * 2. Removes unused SYSTEM_ALERT_WINDOW from the main manifest so production
 *    APKs do not request overlay permission (debug manifests remain unaffected).
 */
const withSecurityHardening = (config) => {
  return withAndroidManifest(config, (modConfig) => {
    const manifest = modConfig.modResults.manifest;

    manifest.$ = manifest.$ || {};
    if (!manifest.$['xmlns:tools']) {
      manifest.$['xmlns:tools'] = 'http://schemas.android.com/tools';
    }

    const app = manifest.application?.[0];
    if (app) {
      app.$ = app.$ || {};
      app.$['android:allowBackup'] = 'false';
    }

    manifest['uses-permission'] = manifest['uses-permission'] || [];
    const permissionsToRemove = [
      'android.permission.SYSTEM_ALERT_WINDOW',
      'android.permission.WRITE_CONTACTS',
    ];
    manifest['uses-permission'] = manifest['uses-permission'].filter(
      (p) => !permissionsToRemove.includes(p.$?.['android:name'])
    );
    for (const permName of permissionsToRemove) {
      manifest['uses-permission'].push({
        $: {
          'android:name': permName,
          'tools:node': 'remove',
        },
      });
    }

    return modConfig;
  });
};

module.exports = withSecurityHardening;
