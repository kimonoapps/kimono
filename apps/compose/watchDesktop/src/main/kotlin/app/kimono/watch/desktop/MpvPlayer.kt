package app.kimono.watch.desktop

import com.sun.jna.Memory
import com.sun.jna.Pointer
import com.sun.jna.ptr.PointerByReference
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import org.jetbrains.skia.Bitmap
import org.jetbrains.skia.ColorAlphaType
import org.jetbrains.skia.ColorType
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asComposeImageBitmap
import org.jetbrains.skia.ImageInfo
import java.util.concurrent.Semaphore
import java.util.concurrent.TimeUnit
import javax.swing.SwingUtilities

/** One mpv track, as the track list has it. */
internal data class MpvTrack(val id: String, val type: String, val lang: String?, val title: String?, val selected: Boolean, val forced: Boolean, val channels: Int)

/** What mpv says as it happens, on the UI thread. */
internal interface MpvEvents {
    fun firstFrame() {}
    fun error(network: Boolean) {}
    fun tracks() {}
    fun aspect(ratio: Float) {}
    fun playing(on: Boolean) {}
}

/**
 * libmpv drawing into memory (its software render API) for Compose to paint:
 * no native window to stack under Skia, so the picture sits in the layout
 * like any image and the player's chrome draws over it. mpv decodes on the
 * GPU where it can (hwdec auto-copy), draws subtitles with libass and plays
 * through PipeWire or Pulse; frames are drawn at the size they're shown,
 * up to 1080p, and Skia scales the rest.
 */
internal class MpvPlayer(private val preview: Boolean) {
    private val mpv = Mpv.lib ?: error("libmpv isn't installed")
    private val handle: Pointer = mpv.mpv_create() ?: error("mpv didn't start")
    private var render: Pointer? = null
    @Volatile private var alive = true
    @Volatile var events: MpvEvents? = null

    private val _frame = MutableStateFlow<ImageBitmap?>(null)
    val frame: StateFlow<ImageBitmap?> = _frame

    /* Read on the event thread ten times a second; the screens read these. */
    @Volatile var position = 0.0; private set
    @Volatile var duration = 0.0; private set
    @Volatile var buffered = 0.0; private set
    @Volatile var paused = true; private set
    @Volatile var idle = true; private set
    @Volatile var cacheWait = false; private set
    @Volatile var ended = false; private set
    @Volatile var startFill = 0f; private set
    @Volatile private var framed = false
    private var trackCount = -1
    private var wasPlaying = false

    /* The size the picture is shown at, in pixels: frames are drawn to it. */
    @Volatile private var width = 0
    @Volatile private var height = 0
    private val wake = Semaphore(0)
    @Volatile private var redraw = false
    /* Kept here, or JNA's callback is collected and mpv calls into nothing. */
    private val onUpdate = Mpv.Update { wake.release() }
    private val eventThread = Thread(::eventLoop, "mpv-events").apply { isDaemon = true }
    private val renderThread = Thread(::renderLoop, "mpv-render").apply { isDaemon = true }

    init {
        val options = listOf(
            "vo" to "libmpv", "hwdec" to "auto-copy", "video-rotate" to "no",
            "keep-open" to "yes", "idle" to "yes", "force-seekable" to "yes",
            "user-agent" to "KimonoWatch", "network-timeout" to "60",
            "cache" to "yes", "cache-pause-wait" to "2.5",
            "demuxer-max-bytes" to (if (preview) "40MiB" else "300MiB"), "demuxer-max-back-bytes" to (if (preview) "8MiB" else "200MiB"),
            "demuxer-readahead-secs" to (if (preview) "20" else "120"),
            "input-default-bindings" to "no", "input-vo-keyboard" to "no", "osc" to "no", "osd-level" to "0", "terminal" to "no",
            "audio-client-name" to "Kimono Watch",
            /* Plain subtitles as the phones draw them; styled ASS stays as made. */
            "sub-auto" to "no", "sub-font-size" to "44", "sub-color" to "#FFF4E9E1", "sub-border-style" to "outline-and-shadow",
            "sub-border-color" to "#99110C0A", "sub-border-size" to "1", "sub-shadow-color" to "#E6000000", "sub-shadow-offset" to "2.5", "sub-margin-y" to "26",
            "sub-ass-override" to "no", "embeddedfonts" to "yes",
        ) + if (preview) listOf("mute" to "yes", "sid" to "no", "vd-lavc-skiploopfilter" to "nonref") else emptyList()
        options.forEach { (k, v) -> mpv.mpv_set_option_string(handle, k, v) }
        check(mpv.mpv_initialize(handle) >= 0) { "mpv didn't start" }
        val params = Memory(16L * 2).apply { clear() }
        val sw = Memory(3).apply { setString(0, "sw", "ASCII") }
        params.setInt(0, Mpv.RENDER_API_TYPE); params.setPointer(8, sw)
        val out = PointerByReference()
        check(mpv.mpv_render_context_create(out, handle, params) >= 0) { "mpv's software renderer didn't start" }
        render = out.value
        mpv.mpv_render_context_set_update_callback(out.value, onUpdate, null)
        eventThread.start()
        renderThread.start()
    }

    private fun ui(block: MpvEvents.() -> Unit) { val e = events ?: return; SwingUtilities.invokeLater { e.block() } }

    fun get(name: String): String? {
        if (!alive) return null
        val p = mpv.mpv_get_property_string(handle, name) ?: return null
        return try { p.getString(0, "UTF-8") } finally { mpv.mpv_free(p) }
    }
    private fun num(name: String) = get(name)?.toDoubleOrNull() ?: 0.0
    private fun flag(name: String) = get(name) == "yes"
    fun set(name: String, value: String) { if (alive) mpv.mpv_set_property_string(handle, name, value) }
    fun command(vararg args: String) { if (alive) mpv.mpv_command_async(handle, 0, arrayOf(*args, null)) }

    fun load(url: String, startAt: Double, play: Boolean) {
        framed = false; ended = false; trackCount = -1
        set("start", if (startAt > 0) startAt.toString() else "none")
        set("pause", if (play) "no" else "yes")
        command("loadfile", url, "replace")
    }

    /** The size the picture is shown at; frames are drawn to it (capped at 1080p). */
    fun resize(w: Int, h: Int) {
        if (w <= 0 || h <= 0) return
        val scale = minOf(1.0, 1920.0 / w, 1080.0 / h)
        /* A row of 16 pixels is 64 bytes: mpv's renderer wants its rows aligned. */
        val nw = ((w * scale).toInt() / 16 * 16).coerceAtLeast(16)
        val nh = (h * scale).toInt().coerceAtLeast(16)
        if (nw == width && nh == height) return
        width = nw; height = nh
        redraw = true; wake.release()
    }

    private fun eventLoop() {
        var lastRead = 0L
        while (alive) {
            val ev = mpv.mpv_wait_event(handle, 0.1)
            when (ev.getInt(0)) {
                Mpv.EVENT_SHUTDOWN -> return
                Mpv.EVENT_FILE_LOADED -> { set("start", "none"); ui { tracks() } }
                Mpv.EVENT_VIDEO_RECONFIG -> get("video-params/aspect")?.toFloatOrNull()?.takeIf { it > 0 }?.let { r -> ui { aspect(r) } }
                Mpv.EVENT_END_FILE -> {
                    val data = ev.getPointer(16)
                    /* 4: stopped by an error. Opening failed (-13) is the stream not answering; the rest is the file. */
                    if (data != null && data.getInt(0) == 4) { val err = data.getInt(4); ui { error(network = err == -13 || err == -16) } }
                }
            }
            val now = System.currentTimeMillis()
            if (now - lastRead >= 100) { lastRead = now; read() }
        }
    }

    private fun read() {
        position = num("time-pos")
        duration = num("duration")
        buffered = maxOf(position, num("demuxer-cache-time"))
        paused = flag("pause")
        idle = flag("core-idle")
        cacheWait = flag("paused-for-cache") || flag("seeking")
        ended = flag("eof-reached")
        startFill = if (framed) 1f else (num("demuxer-cache-duration") / 2.5).coerceIn(0.0, 1.0).toFloat()
        val playing = !paused && !idle
        if (playing != wasPlaying) { wasPlaying = playing; ui { playing(playing) } }
        val count = get("track-list/count")?.toIntOrNull() ?: 0
        if (count != trackCount) { trackCount = count; if (count > 0) ui { tracks() } }
    }

    private fun renderLoop() {
        val size = Memory(8)
        val format = Memory(5).apply { setString(0, "bgr0", "ASCII") }
        val stride = Memory(8)
        val params = Memory(16L * 5)
        /* Three in turn: one shown, one maybe still being painted, one drawn into. */
        var bitmaps = emptyList<Bitmap>()
        var next = 0
        while (alive) {
            wake.tryAcquire(250, TimeUnit.MILLISECONDS)
            if (!alive) break
            val rctx = render ?: break
            val flags = mpv.mpv_render_context_update(rctx)
            val force = redraw.also { redraw = false }
            if (flags and Mpv.RENDER_UPDATE_FRAME == 0L && !force) continue
            val w = width; val h = height
            if (w <= 0 || h <= 0) continue
            if (bitmaps.firstOrNull()?.let { it.width != w || it.height != h } != false) {
                bitmaps = List(3) { Bitmap().apply { allocPixels(ImageInfo(w, h, ColorType.BGRA_8888, ColorAlphaType.OPAQUE)) } }
            }
            val bitmap = bitmaps[next]
            next = (next + 1) % bitmaps.size
            val pixels = bitmap.peekPixels() ?: continue
            size.setInt(0, w); size.setInt(4, h)
            stride.setLong(0, pixels.rowBytes.toLong())
            params.clear()
            params.setInt(0, Mpv.RENDER_SW_SIZE); params.setPointer(8, size)
            params.setInt(16, Mpv.RENDER_SW_FORMAT); params.setPointer(24, format)
            params.setInt(32, Mpv.RENDER_SW_STRIDE); params.setPointer(40, stride)
            params.setInt(48, Mpv.RENDER_SW_POINTER); params.setPointer(56, Pointer(pixels.addr))
            if (mpv.mpv_render_context_render(rctx, params) < 0) continue
            bitmap.notifyPixelsChanged()
            _frame.value = bitmap.asComposeImageBitmap()
            if (!framed && duration > 0 && !force) { framed = true; ui { firstFrame() } }
        }
    }

    fun tracks(): List<MpvTrack> {
        val count = get("track-list/count")?.toIntOrNull() ?: return emptyList()
        return (0 until count).mapNotNull { i ->
            val p = "track-list/$i/"
            val id = get(p + "id") ?: return@mapNotNull null
            MpvTrack(id, get(p + "type") ?: return@mapNotNull null, get(p + "lang"), get(p + "title"), get(p + "selected") == "yes", get(p + "forced") == "yes",
                get(p + "demux-channel-count")?.toIntOrNull() ?: 0)
        }
    }

    fun dispose() {
        if (!alive) return
        alive = false
        events = null
        wake.release()
        mpv.mpv_wakeup(handle)
        /* The threads are let go first: mpv may not be freed under them. */
        Thread({
            eventThread.join(2000); renderThread.join(2000)
            render?.let { mpv.mpv_render_context_set_update_callback(it, null, null); mpv.mpv_render_context_free(it) }
            render = null
            mpv.mpv_terminate_destroy(handle)
        }, "mpv-close").apply { isDaemon = true }.start()
    }

    companion object {
        val available: Boolean get() = Mpv.lib != null
    }
}
