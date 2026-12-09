package app.kimono.watch

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.Process
import com.discord.socialsdk.rpc.IDiscordRpcCallback
import com.discord.socialsdk.rpc.IDiscordRpcConnection
import com.discord.socialsdk.rpc.IDiscordRpcService
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import org.json.JSONObject

/*
 * "Watching …" on your Discord profile, through the Discord app on this phone: it offers apps a
 * service for their activity (its Social SDK), so there's nothing to sign in to. The same link as
 * Music's (apps/compose/androidApp DiscordStatus.kt); Watch is its own app, so it keeps its own copy.
 */
class AndroidWatchDiscord(private val context: Context) : WatchDiscord {
    private val prefs = context.getSharedPreferences("watch-discord", Context.MODE_PRIVATE)
    private val _on = MutableStateFlow(prefs.getBoolean(KEY, false))
    override val on: StateFlow<Boolean> = _on
    private val main = Handler(Looper.getMainLooper())

    /** Whether a Discord app that offers the service is on this device. */
    val installed: Boolean get() = serviceIntent() != null

    override fun turn(on: Boolean) {
        _on.value = on
        prefs.edit().putBoolean(KEY, on).apply()
        if (on) send() else { clear(); disconnect() }
    }

    private var bound = false
    private var ready = false
    private var connection: IDiscordRpcConnection? = null
    private var pending: JSONObject? = null
    private var lastSent: String? = null

    override fun show(now: NowWatching?) {
        main.post {
            if (!_on.value) return@post
            pending = now?.takeIf { it.playing }?.let(::activity)
            send()
        }
    }

    private fun activity(now: NowWatching): JSONObject {
        val start = System.currentTimeMillis() - (now.position * 1000).toLong()
        return JSONObject().apply {
            put("name", "Kimono Watch")
            put("type", 3) // watching
            put("status_display_type", 2) // the title in the member list
            put("details", now.title.pad())
            now.detail?.let { put("state", it.pad()) }
            put("timestamps", JSONObject().apply {
                put("start", start)
                if (now.duration > 0) put("end", start + (now.duration * 1000).toLong())
            })
            /* Posters come from the Kimono server's public image address, which Discord can fetch. */
            now.art?.takeIf { it.startsWith("https://") }?.let { art ->
                put("assets", JSONObject().put("large_image", art).put("large_text", now.title.pad()))
            }
        }
    }

    private fun send() {
        if (!_on.value) return
        val wanted = pending
        if (wanted == null) { clear(); return }
        if (!ready) { connect(); return }
        frame(wanted)
    }

    private fun clear() {
        if (ready && lastSent != null) frame(null)
    }

    private fun frame(activity: JSONObject?) {
        /* The same thing at the same moment isn't sent twice; a seek moves the times and is. */
        val key = activity?.let { "${it.optString("details")}|${it.optString("state")}|${it.optJSONObject("timestamps")?.optLong("start")?.div(5000)}" }
        if (key == lastSent) return
        val args = JSONObject().put("pid", Process.myPid())
        if (activity != null) args.put("activity", activity)
        val sent = runCatching { connection?.sendFrame(JSONObject().put("cmd", "SET_ACTIVITY").put("args", args).toString()) }.isSuccess
        if (sent) lastSent = key
    }

    private fun serviceIntent(): Intent? = PACKAGES.asSequence()
        .map { Intent(ACTION).setPackage(it) }
        .firstOrNull { context.packageManager.resolveService(it, 0) != null }

    private fun connect() {
        if (bound) return
        val intent = serviceIntent() ?: return
        bound = runCatching { context.applicationContext.bindService(intent, link, Context.BIND_AUTO_CREATE) }.getOrDefault(false)
    }

    private fun disconnect() {
        runCatching { connection?.disconnect() }
        if (bound) runCatching { context.applicationContext.unbindService(link) }
        bound = false; ready = false; connection = null; lastSent = null
    }

    private val callback = object : IDiscordRpcCallback.Stub() {
        override fun onFrame(frame: String?) {
            val f = runCatching { JSONObject(frame ?: return) }.getOrNull() ?: return
            if (f.optString("cmd") == "DISPATCH" && f.optString("evt") == "READY") main.post { ready = true; lastSent = null; send() }
        }

        override fun onClose(code: Int, reason: String?) { main.post { disconnect() } }
    }

    private val link = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName?, service: IBinder?) {
            val rpc = IDiscordRpcService.Stub.asInterface(service)
            connection = runCatching { rpc.connect(DISCORD_APP_ID, "1", callback) }.getOrNull()
            if (connection == null) disconnect()
        }

        override fun onServiceDisconnected(name: ComponentName?) { ready = false; connection = null }
    }

    companion object {
        /* Kimono's application in Discord's developer portal (Music's too). */
        const val DISCORD_APP_ID = 1580036008488214531L
        private const val KEY = "on"
        private const val ACTION = "com.discord.socialsdk.rpc.IDiscordRpcService"
        private val PACKAGES = listOf("com.discord", "com.discord.phoenix")

        /* Discord wants two characters at least. */
        private fun String.pad() = if (length < 2) padEnd(2, ' ') else take(128)
    }
}
