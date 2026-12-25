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

function buildDirectSmsModuleKt(pkgName) {
  return `package ${pkgName}

import android.Manifest
import android.app.Activity
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.telephony.SmsManager
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

class DirectSmsModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "DirectSms"

    @ReactMethod
    fun isSupported(promise: Promise) {
        val hasTelephony = reactContext.packageManager.hasSystemFeature(PackageManager.FEATURE_TELEPHONY)
        promise.resolve(hasTelephony)
    }

    @ReactMethod
    fun hasSmsPermission(promise: Promise) {
        val granted = ContextCompat.checkSelfPermission(
            reactContext,
            Manifest.permission.SEND_SMS
        ) == PackageManager.PERMISSION_GRANTED
        promise.resolve(granted)
    }

    @ReactMethod
    fun sendDirectSms(phoneNumbers: ReadableArray, message: String, promise: Promise) {
        val granted = ContextCompat.checkSelfPermission(
            reactContext,
            Manifest.permission.SEND_SMS
        ) == PackageManager.PERMISSION_GRANTED

        if (!granted) {
            promise.reject(
                "PERMISSION_DENIED",
                "SEND_SMS permission is required to send automatic emergency SMS alerts."
            )
            return
        }

        val recipients = mutableListOf<String>()
        for (i in 0 until phoneNumbers.size()) {
            val raw = phoneNumbers.getString(i)?.trim() ?: ""
            if (raw.isNotEmpty()) {
                recipients.add(raw)
            }
        }

        if (recipients.isEmpty() || message.trim().isEmpty()) {
            promise.reject("INVALID_ARGS", "At least one recipient and a non-empty message are required.")
            return
        }

        val smsManager = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            reactContext.getSystemService(SmsManager::class.java)
        } else {
            @Suppress("DEPRECATION")
            SmsManager.getDefault()
        }

        if (smsManager == null) {
            promise.reject("SMS_UNAVAILABLE", "SMS manager is unavailable on this device.")
            return
        }

        val action = "${pkgName}.VISIONMATE_SMS_SENT_\${System.currentTimeMillis()}"
        val total = recipients.size
        val completed = AtomicInteger(0)
        val sentCount = AtomicInteger(0)
        val failedCount = AtomicInteger(0)
        val settled = AtomicBoolean(false)
        val mainHandler = Handler(Looper.getMainLooper())

        lateinit var receiver: BroadcastReceiver

        fun finishIfReady(timedOut: Boolean = false) {
            if (!settled.compareAndSet(false, true)) return
            try {
                reactContext.unregisterReceiver(receiver)
            } catch (_: Exception) {}

            val sent = sentCount.get()
            val failed = failedCount.get()
            val status = when {
                sent > 0 && failed == 0 && !timedOut -> "sent"
                sent > 0 -> "partial"
                else -> "failed"
            }

            val result = Arguments.createMap().apply {
                putInt("sentCount", sent)
                putInt("failedCount", failed)
                putInt("total", total)
                putString("status", status)
            }
            promise.resolve(result)
        }

        receiver = object : BroadcastReceiver() {
            override fun onReceive(context: Context?, intent: Intent?) {
                if (resultCode == Activity.RESULT_OK) {
                    sentCount.incrementAndGet()
                } else {
                    failedCount.incrementAndGet()
                }
                if (completed.incrementAndGet() >= total) {
                    mainHandler.removeCallbacksAndMessages(null)
                    finishIfReady(false)
                }
            }
        }

        try {
            val filter = IntentFilter(action)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                reactContext.registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED)
            } else {
                @Suppress("UnspecifiedRegisterReceiverFlag")
                reactContext.registerReceiver(receiver, filter)
            }

            mainHandler.postDelayed({
                finishIfReady(true)
            }, 15000L)

            val parts = smsManager.divideMessage(message)
            val piFlags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE

            for ((idx, number) in recipients.withIndex()) {
                val sentIntent = PendingIntent.getBroadcast(
                    reactContext,
                    (System.currentTimeMillis().toInt() + idx),
                    Intent(action).setPackage(reactContext.packageName),
                    piFlags
                )

                if (parts.size > 1) {
                    val sentIntents = ArrayList<PendingIntent?>()
                    for (pIdx in 0 until parts.size) {
                        sentIntents.add(if (pIdx == 0) sentIntent else null)
                    }
                    smsManager.sendMultipartTextMessage(number, null, parts, sentIntents, null)
                } else {
                    smsManager.sendTextMessage(number, null, message, sentIntent, null)
                }
            }
        } catch (se: SecurityException) {
            settled.set(true)
            try { reactContext.unregisterReceiver(receiver) } catch (_: Exception) {}
            promise.reject("PERMISSION_DENIED", se.message ?: "SMS permission rejected by OS.")
        } catch (ex: Exception) {
            settled.set(true)
            try { reactContext.unregisterReceiver(receiver) } catch (_: Exception) {}
            promise.reject("SMS_FAILED", ex.message ?: "Failed to send emergency SMS.")
        }
    }
}
`;
}

function buildDirectSmsPackageKt(pkgName) {
  return `package ${pkgName}

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class DirectSmsPackage : ReactPackage {
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> {
        return listOf(DirectSmsModule(reactContext))
    }

    override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> {
        return emptyList()
    }
}
`;
}

const withEmergencySms = (config) => {
  const pkgName = config.android?.package || 'com.visionmate.app';

  config = withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const root = modConfig.modRequest.projectRoot;
      const pkgDir = getPackagePath(root, pkgName);
      fs.mkdirSync(pkgDir, { recursive: true });

      fs.writeFileSync(
        path.join(pkgDir, 'DirectSmsModule.kt'),
        buildDirectSmsModuleKt(pkgName),
        'utf8'
      );
      fs.writeFileSync(
        path.join(pkgDir, 'DirectSmsPackage.kt'),
        buildDirectSmsPackageKt(pkgName),
        'utf8'
      );

      return modConfig;
    },
  ]);

  config = withAndroidManifest(config, (modConfig) => {
    const manifest = modConfig.modResults.manifest;
    manifest['uses-permission'] = manifest['uses-permission'] || [];
    const hasSmsPerm = manifest['uses-permission'].some(
      (p) => p.$?.['android:name'] === 'android.permission.SEND_SMS'
    );
    if (!hasSmsPerm) {
      manifest['uses-permission'].push({
        $: { 'android:name': 'android.permission.SEND_SMS' },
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
    if (!contents.includes('DirectSmsPackage()')) {
      contents = contents.replace(
        'PackageList(this).packages.apply {',
        'PackageList(this).packages.apply {\n              add(DirectSmsPackage())'
      );
      modConfig.modResults.contents = contents;
    }
    return modConfig;
  });

  return config;
};

module.exports = withEmergencySms;
