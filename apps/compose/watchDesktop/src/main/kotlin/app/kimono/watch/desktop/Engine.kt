package app.kimono.watch.desktop

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import app.kimono.watch.EngineListener
import app.kimono.watch.PlaybackEngine
import app.kimono.watch.Thumbnails
import app.kimono.watch.TrackOption
import app.kimono.watch.model.TrackHints
import kotlinx.coroutines.flow.MutableStateFlow
import java.util.Locale

private val signsWords = listOf("signs", "songs", "forced", "s&s")

/**
 * The shared player's decoder on a desktop: libmpv, as on iPhone, so MKV,
 * HEVC, 10-bit and styled ASS play as they are. mpv letterboxes the picture
 * itself ([fitsItself]) and draws subtitles into it, so [Captions] only
 * tells it how far up to sit while the controls show.
 */
internal class DesktopEngine(val player: MpvPlayer) : PlaybackEngine {
    private var subtitlesOff = false
    private var volume = 1f

    override val position get() = player.position
    override val duration get() = player.duration
    override val buffered get() = player.buffered
    override val playing get() = !player.paused && !player.idle
    override val playWhenReady get() = !player.paused
    override val buffering get() = player.cacheWait
    override val ended get() = player.ended
    override val startFill get() = player.startFill

    override fun load(url: String, key: String, startAt: Double, play: Boolean) = player.load(url, startAt, play)
    override fun play() = player.set("pause", "no")
    override fun pause() = player.set("pause", "yes")
    override fun seekTo(seconds: Double) = player.command("seek", seconds.toString(), "absolute")
    override fun setSpeed(speed: Float) = player.set("speed", speed.toString())
    override fun setVolume(volume: Float) { this.volume = volume; player.set("volume", (volume * 100).toInt().toString()) }

    override fun subtitleLook(size: String, background: String) {
        player.set("sub-font-size", when (size) { "small" -> "36"; "large" -> "54"; else -> "44" })
        player.set("sub-color", "#FFF4E9E1")
        when (background) {
            "box" -> { player.set("sub-border-style", "background-box"); player.set("sub-back-color", "#B8110C0A"); player.set("sub-border-size", "6"); player.set("sub-shadow-offset", "0") }
            "none" -> { player.set("sub-border-style", "outline-and-shadow"); player.set("sub-border-color", "#FF110C0A"); player.set("sub-border-size", "2.5"); player.set("sub-shadow-offset", "0") }
            else -> { player.set("sub-border-style", "outline-and-shadow"); player.set("sub-border-color", "#99110C0A"); player.set("sub-border-size", "1"); player.set("sub-shadow-color", "#E6000000"); player.set("sub-shadow-offset", "2.5") }
        }
    }

    override fun applyHints(hints: TrackHints) {
        val all = player.tracks()
        hints.audio?.let { want ->
            all.firstOrNull { it.type == "audio" && matches(it.lang, want.tags + want.language) }?.let { player.set("aid", it.id) }
        }
        val subs = hints.subtitles
        if (subs == null) { subtitlesOff = true; player.set("sid", "no"); return }
        subtitlesOff = false
        val words = subs.signsTitles.ifEmpty { signsWords }
        val text = all.filter { it.type == "sub" }
        val name = languageName(subs.language)?.lowercase()
        /* In the language by tag, else untagged tracks titled with it ("English", "Eng [Full]"). */
        val inLanguage = text.filter { matches(it.lang, subs.tags + subs.language) }.ifEmpty {
            text.filter { t ->
                language2(t.lang) == null && t.title?.lowercase()?.let { l -> (name != null && name in l) || subs.tags.any { g -> g.length == 3 && Regex("\\b$g\\b").containsMatchIn(l) } } == true
            }
        }
        fun isSigns(t: MpvTrack) = t.forced || (t.title?.lowercase()?.let { l -> words.any { it in l } } == true)
        val pick = if (subs.kind == "signs") inLanguage.firstOrNull(::isSigns) else inLanguage.firstOrNull { !isSigns(it) } ?: inLanguage.firstOrNull()
        if (pick != null) player.set("sid", pick.id)
        else if (subs.kind == "signs") { subtitlesOff = true; player.set("sid", "no") }
    }

    /** mpv decodes in software what the GPU can't: nothing is beyond it. */
    override fun videoBeyondDecoders() = false

    override fun audioOptions(): List<TrackOption> = player.tracks().filter { it.type == "audio" }.mapIndexed { i, t ->
        TrackOption(t.id, audioLabel(t, i), language2(t.lang), false, t.selected)
    }

    override fun subtitleOptions(): List<TrackOption> {
        val subs = player.tracks().filter { it.type == "sub" }
        val off = TrackOption(null, "Off", null, false, subtitlesOff || subs.none { it.selected })
        return listOf(off) + subs.map { t ->
            val signs = t.forced || t.title?.lowercase()?.let { l -> signsWords.any { it in l } } == true
            TrackOption(t.id, textLabel(t, signs), language2(t.lang), signs, t.selected && !off.selected)
        }
    }

    override fun selectAudio(option: TrackOption) = player.set("aid", option.handle as? String ?: "no")
    override fun selectSubtitles(option: TrackOption) {
        val id = option.handle as? String
        subtitlesOff = id == null
        player.set("sid", id ?: "no")
    }

    override fun listen(listener: EngineListener): () -> Unit {
        player.events = object : MpvEvents {
            override fun firstFrame() = listener.firstFrame()
            override fun error(network: Boolean) = listener.error(decoder = !network, network = network)
            override fun tracks() = listener.tracks()
            override fun aspect(ratio: Float) = listener.aspect(ratio)
            override fun playing(on: Boolean) = listener.playing(on)
        }
        return { player.events = null }
    }

    /** No storyboard from the API yet: the episode's still stands in, as on iPhone. */
    override fun thumbnails(url: String): Thumbnails = object : Thumbnails {
        override val frame = MutableStateFlow<Pair<Int, androidx.compose.ui.graphics.ImageBitmap>?>(null)
        override fun want(seconds: Double) {}
        override fun close() {}
    }

    override val fitsItself get() = true

    @Composable
    override fun Picture(modifier: Modifier) = MpvPicture(player, modifier)

    @Composable
    override fun Captions(modifier: Modifier) {
        Box(modifier.onGloballyPositioned { c ->
            val outer = c.parentLayoutCoordinates?.size?.height ?: return@onGloballyPositioned
            if (outer > 0) {
                val fraction = ((outer - c.size.height).toDouble() / outer).coerceIn(0.0, 0.5)
                player.set("sub-margin-y", (26 + fraction * 720).toInt().toString())
            }
        })
    }

    companion object {
        /* ISO 639-2 codes, both the terminology and the bibliographic ones ("fre", "ger"), to two letters. */
        private val threeToTwo: Map<String, String> by lazy {
            Locale.getISOLanguages().associateBy { runCatching { Locale.of(it).isO3Language }.getOrDefault("") } + mapOf(
                "fre" to "fr", "ger" to "de", "chi" to "zh", "dut" to "nl", "cze" to "cs", "gre" to "el", "per" to "fa", "rum" to "ro",
                "slo" to "sk", "alb" to "sq", "arm" to "hy", "baq" to "eu", "bur" to "my", "geo" to "ka", "ice" to "is", "mac" to "mk",
                "mao" to "mi", "may" to "ms", "tib" to "bo", "wel" to "cy",
            )
        }

        /** "jpn", "ja", "ja-JP" → "ja". */
        fun language2(code: String?): String? {
            val c = code?.trim()?.lowercase()?.takeIf { it.isNotBlank() && it != "und" } ?: return null
            val base = c.substringBefore('-').substringBefore('_')
            return when (base.length) { 2 -> base; 3 -> threeToTwo[base] ?: base.take(2); else -> null }
        }

        fun matches(language: String?, tags: List<String>): Boolean {
            val l = language?.lowercase() ?: return false
            val two = language2(l)
            return tags.any { t -> t.equals(l, true) || t.equals(l.substringBefore('-'), true) || (two != null && language2(t) == two) }
        }

        private fun languageName(code: String?): String? {
            val two = language2(code) ?: return null
            return Locale.of(two).getDisplayLanguage(Locale.ENGLISH).takeIf { it.isNotBlank() && it != two }?.replaceFirstChar { it.uppercase() }
        }

        private fun audioLabel(t: MpvTrack, i: Int): String {
            val name = languageName(t.lang) ?: t.title ?: "Track ${i + 1}"
            val ch = when (t.channels) { 8 -> " 7.1"; 6 -> " 5.1"; else -> "" }
            val atmos = if (t.title?.contains("atmos", true) == true) " Atmos" else ""
            val extra = t.title?.takeIf { it.isNotBlank() && languageName(t.lang) != null && !it.contains(name, true) && it.length < 28 }?.let { " – $it" } ?: ""
            return "$name$ch$atmos$extra"
        }

        private fun textLabel(t: MpvTrack, signs: Boolean): String {
            val name = languageName(t.lang) ?: t.title ?: "Subtitles"
            val title = t.title
            return when {
                signs -> "$name – Signs & Songs"
                title?.contains("sdh", true) == true -> "$name (CC)"
                title != null && languageName(t.lang) != null && !title.contains(name, true) && title.length < 28 -> "$name – $title"
                else -> name
            }
        }
    }
}

/** mpv's latest frame, drawn over the whole area it's given (mpv letterboxes it itself). */
@Composable
internal fun MpvPicture(player: MpvPlayer, modifier: Modifier) {
    val frame by player.frame.collectAsState()
    Canvas(modifier.onSizeChanged { player.resize(it.width, it.height) }) {
        val image = frame ?: return@Canvas
        drawImage(image, srcOffset = IntOffset.Zero, srcSize = IntSize(image.width, image.height),
            dstSize = IntSize(size.width.toInt(), size.height.toInt()), filterQuality = FilterQuality.Medium)
    }
}
