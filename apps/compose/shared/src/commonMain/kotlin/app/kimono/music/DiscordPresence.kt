package app.kimono.music

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlin.time.Clock

/** Discord's Social SDK on this phone (apps/compose/discordSdk): the few calls [DiscordPresence] makes. */
interface DiscordSdk {
    /** The Discord app is on this phone, so a status can go through it without signing in (Android). */
    val discordApp: Boolean
    fun start(onStatus: (Int) -> Unit)
    /** Runs the SDK's waiting callbacks, on this thread. */
    fun run()
    fun signIn(done: (DiscordTokens?, String) -> Unit)
    fun refresh(refreshToken: String, done: (DiscordTokens?, String) -> Unit)
    fun connect(accessToken: String)
    fun disconnect()
    fun show(type: Int, details: String, state: String?, startMs: Long, endMs: Long, large: String?, largeText: String?, small: String?, smallText: String?)
    fun clear()
}

@Serializable
data class DiscordTokens(val access: String, val refresh: String, val expires: Long)

/**
 * "Listening to …" on your Discord profile through Discord's Social SDK. Signed in with Discord it
 * works anywhere, iPhone included; on Android with the Discord app it needs no sign-in at all.
 * The tokens are kept on this phone and renewed a day before they run out.
 */
class DiscordPresence(
    private val sdk: DiscordSdk,
    private val read: suspend (String) -> String?,
    private val keep: suspend (String, String?) -> Unit,
) : DiscordStatus {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private val _on = MutableStateFlow(false)
    override val on: StateFlow<Boolean> = _on
    private val _signedIn = MutableStateFlow<Boolean?>(null)
    override val signedIn: StateFlow<Boolean?> = _signedIn
    private val _busy = MutableStateFlow(false)
    override val busy: StateFlow<Boolean> = _busy

    private var tokens: DiscordTokens? = null
    private var ready = false
    private var started = false
    private var pump: Job? = null
    private var wanted: Show? = null
    private var sent: String? = null

    private data class Show(val type: Int, val details: String, val state: String?, val start: Long, val end: Long, val large: String?, val largeText: String?, val small: String, val smallText: String)

    init {
        scope.launch {
            _on.value = read(ON) == "1"
            tokens = read(TOKENS)?.let { runCatching { Json.decodeFromString<DiscordTokens>(it) }.getOrNull() }
            _signedIn.value = tokens != null
            if (_on.value) begin()
        }
    }

    /** The Discord app can't carry it here, and nobody's signed in. */
    private val needsSignIn get() = !sdk.discordApp && tokens == null

    override fun turn(on: Boolean) {
        scope.launch {
            if (on && needsSignIn) { signIn(); return@launch }
            _on.value = on
            keep(ON, if (on) "1" else null)
            if (on) begin() else { sdk.clear(); sent = null }
        }
    }

    override fun signIn() {
        if (_busy.value) return
        _busy.value = true
        begin()
        sdk.signIn { got, _ ->
            _busy.value = false
            if (got == null) return@signIn
            scope.launch {
                save(got)
                _on.value = true
                keep(ON, "1")
                sdk.connect(got.access)
            }
        }
    }

    override fun signOut() {
        scope.launch {
            sdk.clear()
            sdk.disconnect()
            save(null)
            ready = false
            sent = null
            if (!sdk.discordApp) { _on.value = false; keep(ON, null) }
        }
    }

    override fun update(title: String?, artist: String?, album: String?, cover: String?, playing: Boolean, positionSec: Double, durationSec: Double) =
        show(if (title == null || !playing) null else {
            val start = Clock.System.now().toEpochMilliseconds() - (positionSec * 1000).toLong()
            /* Song and artist only, like Spotify's card: Discord prints the album as a third line, often the song's name again. */
            Show(2, title, artist, start, if (durationSec > 0) start + (durationSec * 1000).toLong() else 0, cover, null, "music", "Kimono Music")
        })

    private fun show(next: Show?) {
        scope.launch {
            wanted = next
            if (_on.value) send()
        }
    }

    private fun begin() {
        if (!started) {
            started = true
            sdk.start { status ->
                val was = ready
                ready = status == READY
                if (ready && !was) { sent = null; send() }
            }
        }
        if (pump?.isActive != true) pump = scope.launch { while (isActive) { sdk.run(); delay(100) } }
        val t = tokens ?: return
        if (ready) return
        if (t.expires - Clock.System.now().toEpochMilliseconds() < DAY_MS) {
            sdk.refresh(t.refresh) { got, _ ->
                scope.launch {
                    /* A refresh token Discord no longer takes means signing in again. */
                    save(got)
                    got?.let { sdk.connect(it.access) }
                }
            }
        } else sdk.connect(t.access)
    }

    private fun send() {
        if (!ready && !sdk.discordApp) return
        val w = wanted
        val key = w?.let { "${it.details}|${it.state}|${it.start / 5000}" }
        if (key == sent) return
        if (w == null) sdk.clear() else sdk.show(w.type, w.details, w.state, w.start, w.end, w.large, w.largeText, w.small, w.smallText)
        sent = key
    }

    private suspend fun save(t: DiscordTokens?) {
        tokens = t
        _signedIn.value = t != null
        keep(TOKENS, t?.let { Json.encodeToString(DiscordTokens.serializer(), it) })
    }

    private companion object {
        const val ON = "discord.on"
        const val TOKENS = "discord.tokens"
        const val READY = 3
        const val DAY_MS = 24 * 60 * 60 * 1000L
    }
}

/** Seconds from now as an epoch-millisecond expiry, for [DiscordTokens]. */
fun discordExpiry(expiresInSec: Int): Long = Clock.System.now().toEpochMilliseconds() + expiresInSec * 1000L
