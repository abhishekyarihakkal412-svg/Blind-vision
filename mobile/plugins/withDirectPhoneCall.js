const fs = require('fs');
const path = require('path');
const {
  withAndroidManifest,
  withDangerousMod,
  withMainApplication,
} = require('@expo/config-plugins');

function getPackagePath(projectRoot, pkgName) {
  return path.join(
    projectRoot,
    'android',
    'app',
    'src',
    'main',
    'java',
    ...pkgName.split('.')
  );
}

function buildDirectCallModuleKt(pkgName) {
  return `package ${pkgName}

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class DirectCallModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "DirectCall"

    @ReactMethod
    fun isSupported(promise: Promise) {
        val pm = reactContext.packageManager
        val hasTelephony = pm.hasSystemFeature(PackageManager.FEATURE_TELEPHONY)
        val probe = Intent(Intent.ACTION_CALL, Uri.parse("tel:1234567890"))
        val canResolve = probe.resolveActivity(pm) != null
        promise.resolve(hasTelephony || canResolve)
    }

    @ReactMethod
    fun hasCallPermission(promise: Promise) {
        val granted = ContextCompat.checkSelfPermission(
            reactContext,
            Manifest.permission.CALL_PHONE
        ) == PackageManager.PERMISSION_GRANTED
        promise.resolve(granted)
    }

    @ReactMethod
    fun placeDirectCall(phoneNumber: String, promise: Promise) {
        val granted = ContextCompat.checkSelfPermission(
            reactContext,
            Manifest.permission.CALL_PHONE
        ) == PackageManager.PERMISSION_GRANTED

        if (!granted) {
            promise.reject(
                "PERMISSION_DENIED",
                "CALL_PHONE permission is required to place direct voice calls."
            )
            return
        }

        val trimmed = phoneNumber.trim()
        val hasPlus = trimmed.startsWith("+")
        val digits = trimmed.replace(Regex("[^0-9]"), "")
        val sanitized = if (digits.isEmpty()) "" else if (hasPlus) "+\$digits" else digits

        if (sanitized.isEmpty()) {
            promise.reject("INVALID_NUMBER", "No valid phone number was provided.")
            return
        }

        try {
            val intent = Intent(Intent.ACTION_CALL, Uri.parse("tel:\$sanitized")).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            if (intent.resolveActivity(reactContext.packageManager) == null) {
                promise.reject(
                    "TELEPHONY_UNAVAILABLE",
                    "No phone calling application is available on this device."
                )
                return
            }
            reactContext.startActivity(intent)
            val result = Arguments.createMap().apply {
                putBoolean("ok", true)
                putString("method", "ACTION_CALL")
            }
            promise.resolve(result)
        } catch (se: SecurityException) {
            promise.reject("PERMISSION_DENIED", se.message ?: "Phone call permission rejected by OS.")
        } catch (ex: Exception) {
            promise.reject("CALL_FAILED", ex.message ?: "Unable to place phone call.")
        }
    }
}
`;
}

function buildDirectCallPackageKt(pkgName) {
  return `package ${pkgName}

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class DirectCallPackage : ReactPackage {
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> {
        return listOf(DirectCallModule(reactContext))
    }

    override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> {
        return emptyList()
    }
}
`;
}

const withDirectPhoneCall = (config) => {
  const pkgName = config.android?.package || 'com.visionmate.app';

  config = withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const root = modConfig.modRequest.projectRoot;
      const pkgDir = getPackagePath(root, pkgName);
      fs.mkdirSync(pkgDir, { recursive: true });

      fs.writeFileSync(
        path.join(pkgDir, 'DirectCallModule.kt'),
        buildDirectCallModuleKt(pkgName),
        'utf8'
      );
      fs.writeFileSync(
        path.join(pkgDir, 'DirectCallPackage.kt'),
        buildDirectCallPackageKt(pkgName),
        'utf8'
      );

      return modConfig;
    },
  ]);

  config = withAndroidManifest(config, (modConfig) => {
    const manifest = modConfig.modResults.manifest;
    manifest['uses-permission'] = manifest['uses-permission'] || [];
    const hasCallPerm = manifest['uses-permission'].some(
      (p) => p.$?.['android:name'] === 'android.permission.CALL_PHONE'
    );
    if (!hasCallPerm) {
      manifest['uses-permission'].push({
        $: { 'android:name': 'android.permission.CALL_PHONE' },
      });
    }

    manifest['uses-feature'] = manifest['uses-feature'] || [];
    const hasTelephonyFeature = manifest['uses-feature'].some(
      (f) => f.$?.['android:name'] === 'android.hardware.telephony'
    );
    if (!hasTelephonyFeature) {
      manifest['uses-feature'].push({
        $: {
          'android:name': 'android.hardware.telephony',
          'android:required': 'false',
        },
      });
    }
    return modConfig;
  });

  config = withMainApplication(config, (modConfig) => {
    let contents = modConfig.modResults.contents;
    if (!contents.includes('DirectCallPackage()')) {
      contents = contents.replace(
        'PackageList(this).packages.apply {',
        'PackageList(this).packages.apply {\n              add(DirectCallPackage())'
      );
      modConfig.modResults.contents = contents;
    }
    return modConfig;
  });

  return config;
};

module.exports = withDirectPhoneCall;
