package app.kimono.discord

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
import org.json.JSONObject

/** A status as Discord shows it. Times are epoch milliseconds; [image] must be a public https address. */
data class DiscordActivity(
    val name: String,
    /** 2 listening, 3 watching. */
    val type: Int,
    val details: String,
    val state: String? = null,
    val start: Long? = null,
    val end: Long? = null,
    val image: String? = null,
    val imageText: String? = null,
    /** The app's own logo, an art asset's key in Kimono's Discord application ("music", "watch"): a badge on [image], or the picture itself without one. */
    val badge: String? = null,
    val badgeText: String? = null,
)

/*
 * Your Discord profile's status, through the Discord app on this device: it offers apps a service
 * for their activity (its Social SDK), so there's nothing to sign in to. How to talk to it is from
 * antisocialcord-kt (MIT), which Navic uses; this is the little of it Kimono needs.
 * Everything runs on the main thread; [show] may be called from anywhere, as often as you like.
 */
class Discord(private val context: Context, private val appId: Long = KIMONO_APP_ID) {
    private val main = Handler(Looper.getMainLooper())

    /** Whether a Discord app that offers the service is on this device. */
    val installed: Boolean get() = serviceIntent() != null

    private var bound = false
    private var ready = false
    private var connection: IDiscordRpcConnection? = null
    private var pending: DiscordActivity? = null
    private var lastSent: String? = null

    /** The status to show, or null to clear it. The same one isn't sent twice; a seek moves its times and is. */
    fun show(activity: DiscordActivity?) = main.post { pending = activity; send() }.let { }

    /** Clears the status and lets go of Discord (the person turned it off). */
    fun stop() = main.post { pending = null; clear(); disconnect() }.let { }

    private fun send() {
        val wanted = pending
        if (wanted == null) { clear(); return }
        if (!ready) { connect(); return }
        frame(wanted)
    }

    private fun clear() {
        if (ready && lastSent != null) frame(null)
    }

    private fun frame(activity: DiscordActivity?) {
        val key = activity?.let { "${it.details}|${it.state}|${it.start?.div(5000)}" }
        if (key == lastSent) return
        val args = JSONObject().put("pid", Process.myPid())
        if (activity != null) args.put("activity", json(activity))
        val sent = runCatching { connection?.sendFrame(JSONObject().put("cmd", "SET_ACTIVITY").put("args", args).toString()) }.isSuccess
        if (sent) lastSent = key
    }

    private fun json(a: DiscordActivity) = JSONObject().apply {
        put("name", a.name)
        put("type", a.type)
        put("status_display_type", 2) // the details in the member list, not the app's name
        put("details", a.details.pad())
        a.state?.takeIf { it.isNotBlank() }?.let { put("state", it.pad()) }
        if (a.start != null) put("timestamps", JSONObject().apply { put("start", a.start); a.end?.let { put("end", it) } })
        val img = a.image?.takeIf { it.startsWith("https://") }
        val assets = JSONObject()
        if (img != null) {
            assets.put("large_image", img)
            a.imageText?.takeIf { it.isNotBlank() }?.let { assets.put("large_text", it.pad()) }
            a.badge?.let { assets.put("small_image", it); a.badgeText?.let { t -> assets.put("small_text", t.pad()) } }
        } else if (a.badge != null) {
            assets.put("large_image", a.badge)
            a.badgeText?.let { assets.put("large_text", it.pad()) }
        }
        if (assets.length() > 0) put("assets", assets)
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
            connection = runCatching { rpc.connect(appId, "1", callback) }.getOrNull()
            if (connection == null) disconnect()
        }

        override fun onServiceDisconnected(name: ComponentName?) { ready = false; connection = null }
    }

    companion object {
        /** Kimono's application in Discord's developer portal: its name and icon are what Discord shows. */
        const val KIMONO_APP_ID = 1580036008488214531L
        private const val ACTION = "com.discord.socialsdk.rpc.IDiscordRpcService"
        private val PACKAGES = listOf("com.discord", "com.discord.phoenix")

        /* Discord wants two characters at least. */
        private fun String.pad() = if (length < 2) padEnd(2, ' ') else take(128)
    }
}
