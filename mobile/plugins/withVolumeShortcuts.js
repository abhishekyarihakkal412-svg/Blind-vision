const fs = require('fs');
const path = require('path');
const {
  withAndroidManifest,
  withDangerousMod,
  withMainActivity,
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

function unlinkIfExists(filePath) {
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath);
  }
}

function buildVolumeShortcutsModuleKt(pkgName) {
  return `package ${pkgName}

import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.modules.core.DeviceEventManagerModule

class VolumeShortcutsModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "VolumeShortcuts"

    @ReactMethod
    fun setConfig(config: ReadableMap) {
        val aiVisionActive = if (config.hasKey("aiVisionActive")) config.getBoolean("aiVisionActive") else false
        val volumeUpCapture = if (config.hasKey("volumeUpCaptureEnabled")) config.getBoolean("volumeUpCaptureEnabled") else true
        val volumeDownRepeat = if (config.hasKey("volumeDownRepeatEnabled")) config.getBoolean("volumeDownRepeatEnabled") else true

        sAiVisionActive = aiVisionActive
        sVolumeUpCaptureEnabled = volumeUpCapture
        sVolumeDownRepeatEnabled = volumeDownRepeat
    }

    @ReactMethod
    fun isSupported(promise: Promise) {
        promise.resolve(true)
    }

    @ReactMethod
    fun addListener(eventName: String) {
        // Required for React Native NativeEventEmitter compatibility
    }

    @ReactMethod
    fun removeListeners(count: Int) {
        // Required for React Native NativeEventEmitter compatibility
    }

    init {
        sInstance = this
    }

    companion object {
        private const val DEBOUNCE_MS = 900L

        @Volatile
        private var sInstance: VolumeShortcutsModule? = null

        @Volatile
        var sAiVisionActive: Boolean = false

        @Volatile
        var sVolumeUpCaptureEnabled: Boolean = true

        @Volatile
        var sVolumeDownRepeatEnabled: Boolean = true

        @Volatile
        private var sLastVolumeUpAt: Long = 0L

        @Volatile
        private var sLastVolumeDownAt: Long = 0L

        fun shouldInterceptVolumeUp(): Boolean {
            return sAiVisionActive && sVolumeUpCaptureEnabled
        }

        fun shouldInterceptVolumeDown(): Boolean {
            return sAiVisionActive && sVolumeDownRepeatEnabled
        }

        fun emitVolumeUpCapture(): Boolean {
            val now = System.currentTimeMillis()
            if (now - sLastVolumeUpAt < DEBOUNCE_MS) return true
            sLastVolumeUpAt = now
            emitEvent("VolumeUpCapture")
            return true
        }

        fun emitVolumeDownRepeat(): Boolean {
            val now = System.currentTimeMillis()
            if (now - sLastVolumeDownAt < DEBOUNCE_MS) return true
            sLastVolumeDownAt = now
            emitEvent("VolumeDownRepeat")
            return true
        }

        private fun emitEvent(eventName: String) {
            val ctx = sInstance?.reactContext ?: return
            if (!ctx.hasActiveReactInstance()) return
            val payload = Arguments.createMap().apply {
                putDouble("timestamp", System.currentTimeMillis().toDouble())
            }
            ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit(eventName, payload)
        }
    }
}
`;
}

function buildVolumeShortcutsPackageKt(pkgName) {
  return `package ${pkgName}

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class VolumeShortcutsPackage : ReactPackage {
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> {
        return listOf(VolumeShortcutsModule(reactContext))
    }

    override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> {
        return emptyList()
    }
}
`;
}

const withVolumeShortcuts = (config) => {
  const pkgName = config.android?.package || 'com.visionmate.app';

  // 1. Write foreground VolumeShortcutsModule/Package and clean up any prior AccessibilityService artifacts
  config = withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const root = modConfig.modRequest.projectRoot;
      const pkgDir = getPackagePath(root, pkgName);
      fs.mkdirSync(pkgDir, { recursive: true });

      fs.writeFileSync(
        path.join(pkgDir, 'VolumeShortcutsModule.kt'),
        buildVolumeShortcutsModuleKt(pkgName),
        'utf8'
      );
      fs.writeFileSync(
        path.join(pkgDir, 'VolumeShortcutsPackage.kt'),
        buildVolumeShortcutsPackageKt(pkgName),
        'utf8'
      );

      // Ensure background AccessibilityService Kotlin file & XML/string resources are not present
      unlinkIfExists(path.join(pkgDir, 'VolumeShortcutAccessibilityService.kt'));
      unlinkIfExists(
        path.join(root, 'android', 'app', 'src', 'main', 'res', 'xml', 'volume_shortcut_service.xml')
      );
      unlinkIfExists(
        path.join(
          root,
          'android',
          'app',
          'src',
          'main',
          'res',
          'values',
          'volume_shortcut_strings.xml'
        )
      );

      return modConfig;
    },
  ]);

  // 2. Ensure VolumeShortcutAccessibilityService is NOT registered in AndroidManifest.xml
  config = withAndroidManifest(config, (modConfig) => {
    const app = modConfig.modResults.manifest.application?.[0];
    if (!app || !Array.isArray(app.service)) return modConfig;
    app.service = app.service.filter(
      (s) => s.$?.['android:name'] !== '.VolumeShortcutAccessibilityService'
    );
    return modConfig;
  });

  // 3. Register VolumeShortcutsPackage in MainApplication.kt
  config = withMainApplication(config, (modConfig) => {
    let contents = modConfig.modResults.contents;
    if (!contents.includes('VolumeShortcutsPackage()')) {
      contents = contents.replace(
        'PackageList(this).packages.apply {',
        'PackageList(this).packages.apply {\n              add(VolumeShortcutsPackage())'
      );
      modConfig.modResults.contents = contents;
    }
    return modConfig;
  });

  // 4. Hook foreground onKeyDown in MainActivity.kt for Volume Up capture & Volume Down repeat
  config = withMainActivity(config, (modConfig) => {
    let contents = modConfig.modResults.contents;
    if (!contents.includes('import android.view.KeyEvent')) {
      contents = contents.replace(
        'import android.os.Bundle',
        'import android.os.Bundle\nimport android.view.KeyEvent'
      );
    }
    if (!contents.includes('VolumeShortcutsModule.shouldInterceptVolumeUp')) {
      const keyHook = `
  override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
    if (event != null && event.repeatCount == 0) {
      if (keyCode == KeyEvent.KEYCODE_VOLUME_UP && VolumeShortcutsModule.shouldInterceptVolumeUp()) {
        return VolumeShortcutsModule.emitVolumeUpCapture()
      }
      if (keyCode == KeyEvent.KEYCODE_VOLUME_DOWN && VolumeShortcutsModule.shouldInterceptVolumeDown()) {
        return VolumeShortcutsModule.emitVolumeDownRepeat()
      }
    }
    return super.onKeyDown(keyCode, event)
  }
`;
      const lastBrace = contents.lastIndexOf('}');
      if (lastBrace !== -1) {
        contents = `${contents.slice(0, lastBrace)}${keyHook}\n}`;
      }
      modConfig.modResults.contents = contents;
    }
    return modConfig;
  });

  return config;
};

module.exports = withVolumeShortcuts;
