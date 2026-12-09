package app.kimono.android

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
 * 音 "Listening to Kimono Music" on your Discord profile, through the Discord app on this phone:
 * it offers apps a service for their activity (its Social SDK), so there's nothing to sign in to.
 * How to talk to it is from antisocialcord-kt (MIT), which Navic uses; this is the little of it
 * Music needs. The song is sent when it changes, plays or pauses; a pause clears it.
 */
class AndroidDiscordStatus(private val context: Context) : app.kimono.music.DiscordStatus {
    private val prefs = context.getSharedPreferences("kimono.music", Context.MODE_PRIVATE)
    private val _on = MutableStateFlow(prefs.getBoolean(KEY, false))
    override val on: StateFlow<Boolean> = _on
    private val main = Handler(Looper.getMainLooper())

    /** Whether a Discord app that offers the service is on the phone. */
    val installed: Boolean get() = serviceIntent() != null

    override fun turn(on: Boolean) {
        _on.value = on
        prefs.edit().putBoolean(KEY, on).apply()
        if (on) send() else { clear(); disconnect() }
    }

    private var bound = false
    private var ready = false
    private var connection: IDiscordRpcConnection? = null
    /* The last song shown, sent again once the link is ready. */
    private var pending: JSONObject? = null
    private var lastSent: String? = null

    /** What's playing now, from the player: null or not playing clears the status. */
    fun update(title: String?, artist: String?, album: String?, cover: String?, playing: Boolean, positionSec: Double, durationSec: Double) {
        if (!_on.value) return
        pending = if (title != null && playing) activity(title, artist, album, cover, positionSec, durationSec) else null
        send()
    }

    private fun activity(title: String, artist: String?, album: String?, cover: String?, positionSec: Double, durationSec: Double): JSONObject {
        val start = System.currentTimeMillis() - (positionSec * 1000).toLong()
        return JSONObject().apply {
            put("name", "Kimono Music")
            put("type", 2) // listening
            put("status_display_type", 2) // the song's name in the member list
            put("details", title.pad())
            artist?.takeIf { it.isNotBlank() }?.let { put("state", it.pad()) }
            put("timestamps", JSONObject().apply {
                put("start", start)
                if (durationSec > 0) put("end", start + (durationSec * 1000).toLong())
            })
            /* Music's covers are public addresses (Deezer's), so Discord can show them as they are. */
            if (cover != null || album != null) put("assets", JSONObject().apply {
                cover?.takeIf { it.startsWith("https://") }?.let { put("large_image", it) }
                album?.takeIf { it.isNotBlank() }?.let { put("large_text", it.pad()) }
            })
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
        /* The same song at the same moment isn't sent twice; a seek moves the times and is. */
        val key = activity?.let { "${it.optString("details")}|${it.optJSONObject("timestamps")?.optLong("start")?.div(2000)}" }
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
        if (bound || DISCORD_APP_ID == 0L) return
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
        /* Kimono Music's application in Discord's developer portal: its name and icon are what Discord shows. */
        const val DISCORD_APP_ID = 1580036008488214531L
        private const val KEY = "discord"
        private const val ACTION = "com.discord.socialsdk.rpc.IDiscordRpcService"
        private val PACKAGES = listOf("com.discord", "com.discord.phoenix")

        /* Discord wants two characters at least. */
        private fun String.pad() = if (length < 2) padEnd(2, ' ') else take(128)
    }
}
