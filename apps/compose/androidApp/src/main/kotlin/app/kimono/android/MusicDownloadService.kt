package app.kimono.android

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager

/**
 * 蔵 Keeps Music's downloads coming with the phone locked: while songs are on
 * their way, a quiet notification says how many are left, and Android keeps
 * the app running for them. Gone once the last one's here.
 */
class MusicDownloadService : Service() {
    private var wake: PowerManager.WakeLock? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (left <= 0) { stopSelf(); return START_NOT_STICKY }
        val n = notification(this)
        if (Build.VERSION.SDK_INT >= 29) startForeground(ID, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC) else startForeground(ID, n)
        if (wake == null) wake = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "kimono:music-downloads").apply { setReferenceCounted(false) }
        wake?.acquire(3 * 3600_000L)
        return START_NOT_STICKY
    }

    /** Android 15 lets a download service run six hours a day: past that, the rest wait for the app. */
    override fun onTimeout(startId: Int, fgsType: Int) { stopSelf() }

    override fun onDestroy() {
        wake?.let { if (it.isHeld) it.release() }
        wake = null
        running = false
        super.onDestroy()
    }

    companion object {
        private const val CHANNEL = "music-downloads"
        private const val ID = 7042
        private var running = false
        private var left = 0
        private var title: String? = null
        private var progress: Float? = null

        /** Music's downloads now: [left] still to come (0 when done), the one arriving and how far. */
        fun update(context: Context, left: Int, title: String?, progress: Float?) {
            this.left = left; this.title = title; this.progress = progress
            val manager = context.getSystemService(NotificationManager::class.java)
            if (left <= 0) {
                if (running) { running = false; context.stopService(Intent(context, MusicDownloadService::class.java)) }
                return
            }
            if (manager.getNotificationChannel(CHANNEL) == null) manager.createNotificationChannel(NotificationChannel(CHANNEL, "Music downloads", NotificationManager.IMPORTANCE_LOW).apply { setShowBadge(false) })
            if (!running) {
                /* Android only lets this start with the app in front; otherwise the songs wait for it as before. */
                running = runCatching { context.startForegroundService(Intent(context, MusicDownloadService::class.java)) }.isSuccess
            } else runCatching { manager.notify(ID, notification(context)) }
        }

        private fun notification(context: Context): Notification {
            val open = context.packageManager.getLaunchIntentForPackage(context.packageName)?.let {
                PendingIntent.getActivity(context, 1, it, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            }
            val p = progress
            return Notification.Builder(context, CHANNEL)
                .setSmallIcon(android.R.drawable.stat_sys_download)
                .setContentTitle(if (left == 1) "Downloading 1 song" else "Downloading $left songs")
                .setContentText(title ?: "")
                .setProgress(100, ((p ?: 0f) * 100).toInt(), p == null)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setContentIntent(open)
                .build()
        }
    }
}
