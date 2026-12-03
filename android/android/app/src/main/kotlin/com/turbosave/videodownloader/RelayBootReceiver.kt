package com.turbosave.videodownloader

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

/** Android 14+ restores the persisted transfer job itself. */
class RelayBootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED || Build.VERSION.SDK_INT >= 34) return
        if (context.getSharedPreferences("download_relay_v1", Context.MODE_PRIVATE).getInt("route_count", 0) == 0) return
        try {
            val service = Intent(context, DownloadRelayService::class.java)
            if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(service) else context.startService(service)
        } catch (_: Exception) { /* Opening the app retries restoration. */ }
    }
}
