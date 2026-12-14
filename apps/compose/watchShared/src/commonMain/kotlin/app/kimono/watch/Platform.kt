@file:OptIn(kotlin.time.ExperimentalTime::class)

package app.kimono.watch

import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ImageBitmap
import app.kimono.watch.data.Accounts
import app.kimono.watch.data.WatchApi
import app.kimono.watch.model.PlayAnswer
import app.kimono.watch.model.TrackHints
import app.kimono.watch.ui.Toasts
import kotlinx.coroutines.flow.StateFlow
import kotlin.time.Clock

/*
 * What the shared screens need from the device they run on. Android fills
 * it with ExoPlayer and Media3 downloads; the iPhone and desktop apps fill it
 * with libmpv the same way.
 */

/** How far a download has got: 0–1, or done. */
data class DlState(val progress: Float, val done: Boolean, val failed: Boolean = false)

fun dlKey(titleId: String, season: Int, episode: Int) = "$titleId:$season:$episode"

/** One download as the Downloads page lists it: [bytes] is the file's size (about, until it's done). */
data class DlEntry(val titleId: String, val season: Int, val episode: Int, val name: String, val art: String?, val bytes: Long?)

/** A key back into its title, season and episode (a title id may itself hold a colon). */
fun dlParts(key: String): Triple<String, Int, Int>? {
    val e = key.substringAfterLast(':').toIntOrNull() ?: return null
    val rest = key.substringBeforeLast(':')
    val s = rest.substringAfterLast(':').toIntOrNull() ?: return null
    return Triple(rest.substringBeforeLast(':'), s, e)
}

fun bytesText(bytes: Long): String = when {
    bytes >= 1L shl 30 -> "${(bytes * 10 / (1L shl 30)) / 10.0} GB"
    bytes >= 1L shl 20 -> "${bytes / (1L shl 20)} MB"
    bytes > 0 -> "Under 1 MB"
    else -> "None"
}

/** About how big an episode's download is when its copy isn't known yet: by runtime, at the download quality's usual rate. */
fun bytesGuess(minutes: Int?, higher: Boolean): Long = ((minutes ?: 24) * 60L) * (if (higher) 6_000_000L else 2_500_000L) / 8

/** Downloads for watching offline. */
interface WatchDownloads {
    val states: StateFlow<Map<String, DlState>>
    fun start(titleId: String, season: Int, episode: Int, name: String, art: String? = null)
    /** Everything downloaded or on its way, for the Downloads page. */
    fun entries(): List<DlEntry>
    fun remove(titleId: String, season: Int, episode: Int)
    /** The play answer kept with a finished download, for playing it with no connection. */
    fun offline(titleId: String, season: Int, episode: Int): PlayAnswer?
    /** Downloads wait for Wi-Fi (kept on this device, not with the person). */
    val wifiOnly: StateFlow<Boolean>
    fun setWifiOnly(on: Boolean)
    /** Bytes the downloads take on this device. */
    fun usedBytes(): Long
    fun removeAll()
}

/** The quality a download asks /play for: "standard" keeps it small; "higher" takes this device's own. */
fun downloadQualityOf(prefs: app.kimono.watch.model.Prefs?): String? = if (prefs?.downloadQuality == "higher") null else "720"

/** A track as the audio & subtitles sheet lists it; [handle] is the player's own reference. */
class TrackOption(val handle: Any?, val label: String, val language: String?, val signs: Boolean, val selected: Boolean)

/** What the player tells its screen as it happens. */
interface EngineListener {
    fun firstFrame() {}
    /** [decoder]: this device can't decode what it was given; [network]: the stream stopped answering. */
    fun error(decoder: Boolean, network: Boolean) {}
    fun tracks() {}
    fun aspect(ratio: Float) {}
    fun playing(on: Boolean) {}
    /** The person paused (or played): not a buffering stall. */
    fun userPaused(paused: Boolean) {}
}

/** Frames for the scrubber, ten seconds apart. */
interface Thumbnails {
    /** The latest frame found, with the ten-second slot it belongs to. */
    val frame: StateFlow<Pair<Int, ImageBitmap>?>
    fun want(seconds: Double)
    /** The scrub is over: frames still to come are dropped, so the seek has the source to itself. */
    fun idle() {}
    fun close()
}

/** The decoder behind the player's controls. Seconds throughout. */
interface PlaybackEngine {
    val position: Double
    /** 0 while unknown. */
    val duration: Double
    val buffered: Double
    val playing: Boolean
    val playWhenReady: Boolean
    val buffering: Boolean
    val ended: Boolean
    /** How full the buffer is for starting, 0–1: the last stage of the start-of-playback ring. */
    val startFill: Float
    /** [play]: start by itself (not in a party, where the timeline says when). */
    fun load(url: String, key: String, startAt: Double, play: Boolean)
    fun play()
    fun pause()
    fun seekTo(seconds: Double)
    fun setSpeed(speed: Float)
    /** The player's own loudness, 0–1, under the device's volume. */
    fun setVolume(volume: Float) {}
    /** The phone's own media volume, 0–1, or null where it can't be read (the slider then sets [setVolume]). */
    fun deviceVolume(): Float? = null
    fun setDeviceVolume(volume: Float) {}
    /** The screen's brightness, 0–1, or null where the player can't set it; set for as long as the player is open. */
    fun brightness(): Float? = null
    fun setBrightness(level: Float) {}
    /** Leaving the player: the screen goes back to the brightness it had. */
    fun restoreBrightness() {}
    /** Switches on the audio and subtitles the server asked for. */
    fun applyHints(hints: TrackHints)
    /** How text subtitles look: [size] "small" | "medium" | "large", [background] "none" | "shadow" | "box". Styled ASS keeps its own. */
    fun subtitleLook(size: String, background: String) {}
    /** Whether the video picked is something no decoder here really handles (10-bit H.264, software AV1). */
    fun videoBeyondDecoders(): Boolean
    fun audioOptions(): List<TrackOption>
    fun subtitleOptions(): List<TrackOption>
    fun selectAudio(option: TrackOption)
    fun selectSubtitles(option: TrackOption)
    /** Returns a function that stops listening. */
    fun listen(listener: EngineListener): () -> Unit
    fun thumbnails(url: String): Thumbnails
    /** The picture itself, fitted by the screen around it. */
    @Composable fun Picture(modifier: Modifier)
    /** The picture keeps its own shape inside whatever it's given (mpv): it gets the whole area, so it isn't resized once it's started. */
    val fitsItself: Boolean get() = false
    /** Subtitles, drawn over the picture (libass for styled ones). */
    @Composable fun Captions(modifier: Modifier)
}

/** What's on, for a Discord status: [detail] is the episode ("S1 E3 · Pilot"), seconds throughout. */
data class NowWatching(val title: String, val detail: String?, val art: String?, val position: Double, val duration: Double, val playing: Boolean)

/** "Watching …" on the person's Discord profile, through the Discord app or a Discord sign-in. Off until they turn it on. */
interface WatchDiscord {
    val on: StateFlow<Boolean>
    /** Signed in with Discord; null where there's no sign-in (the Discord app carries it). */
    val signedIn: StateFlow<Boolean?> get() = NO_SIGN_IN
    /** Discord's sign-in is open. */
    val busy: StateFlow<Boolean> get() = NOT_BUSY
    fun turn(on: Boolean)
    fun signOut() {}
    /** What's on now, or null when nothing is (the player closed). Called often: the same thing isn't sent twice. */
    fun show(now: NowWatching?)
}

private val NO_SIGN_IN = kotlinx.coroutines.flow.MutableStateFlow<Boolean?>(null)
private val NOT_BUSY = kotlinx.coroutines.flow.MutableStateFlow(false)

/**
 * Where Discord's sign-in comes back to Watch: a scheme of its own, as Kimono uses Discord's
 * default with the same Discord app, so a sign-in started in one never opens the other. Discord's
 * developer portal lists kimono-watch-discord:/authorize/callback among the app's redirects.
 */
const val WATCH_DISCORD_SCHEME = "kimono-watch-discord"

/** [WatchDiscord] through Discord's Social SDK (the :discordPresence module, shared with Kimono's Music): a Discord sign-in, iPhone included. */
class WatchDiscordPresence(sdk: app.kimono.presence.DiscordSdk, read: suspend (String) -> String?, keep: suspend (String, String?) -> Unit) : WatchDiscord {
    private val session = app.kimono.presence.DiscordSession(sdk, read, keep)
    override val on = session.on
    override val signedIn = session.signedIn
    override val busy = session.busy
    override fun turn(on: Boolean) = session.turn(on)
    override fun signOut() = session.signOut()

    override fun show(now: NowWatching?) = session.show(if (now == null || !now.playing) null else {
        val start = Clock.System.now().toEpochMilliseconds() - (now.position * 1000).toLong()
        /* Posters come from the Kimono server's public image address, which Discord can fetch. */
        app.kimono.presence.DiscordShow(3, now.title, now.detail, start, if (now.duration > 0) start + (now.duration * 1000).toLong() else 0,
            now.art, now.title, "watch", "Kimono Watch")
    })
}

/** A muted preview of a title, for the hero and the title page. */
fun interface PreviewPlayer {
    @Composable fun Show(titleId: String, season: Int, episode: Int, muted: Boolean, active: Boolean, onPlaying: (Boolean) -> Unit, modifier: Modifier)
}

/** Everything the screens use, one per app. */
class WatchServices(
    val accounts: Accounts,
    val api: WatchApi,
    val toasts: Toasts,
    val downloads: WatchDownloads,
    tv: Boolean,
    val preview: PreviewPlayer,
    /** This install's id, as the server keeps quality per device. */
    val deviceId: String,
    /** Whether this is a phone that can be on mobile data (it gets its own quality). */
    val cellular: Boolean,
    /** Opens a link outside the app (Kimono account). */
    val openUrl: (String) -> Unit,
    /** This build's version, for Settings → About. */
    val version: String = "",
    /** The device asks for less motion (Android's animation scale at 0, iOS's Reduce Motion). */
    val reducedMotion: () -> Boolean = { false },
    /** A QR code's modules, row by row (true is dark), or null where the device can't make one. */
    val qr: (String) -> List<BooleanArray>? = { null },
    /** Discord status, where the device can reach a Discord app. */
    val discord: WatchDiscord? = null,
) {
    private val tvMode = androidx.compose.runtime.mutableStateOf(tv)
    /** The TV's 10-foot screens, driven by focus: always on a TV; on a desktop while a controller drives it. */
    val tv: Boolean get() = tvMode.value
    fun setTv(on: Boolean) { tvMode.value = on }

    /** The person's preferences, read once signed in and kept as they change them. */
    val prefs = app.kimono.watch.ui.PrefsStore(api)
}

val LocalWatch = staticCompositionLocalOf<WatchServices> { error("No WatchServices provided") }

internal fun nowMs(): Long = Clock.System.now().toEpochMilliseconds()
