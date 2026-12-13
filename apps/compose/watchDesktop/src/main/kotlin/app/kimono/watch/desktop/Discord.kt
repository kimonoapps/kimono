package app.kimono.watch.desktop

import app.kimono.watch.NowWatching
import app.kimono.watch.WatchDiscord
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonObject
import java.io.File
import java.io.RandomAccessFile
import java.net.StandardProtocolFamily
import java.net.UnixDomainSocketAddress
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.channels.Channels
import java.nio.channels.SocketChannel
import java.util.concurrent.Executors
import java.util.prefs.Preferences

/*
 * "Watching …" on your Discord profile, through the Discord app on this computer: its local
 * socket (a named pipe on Windows) takes an app's activity, so there's nothing to sign in to.
 * Each message is a little-endian op and length, then JSON: a handshake, then SET_ACTIVITY.
 */
class DesktopDiscord : WatchDiscord {
    private val prefs = Preferences.userRoot().node("app/kimono/watch")
    private val _on = MutableStateFlow(prefs.getBoolean(KEY, false))
    override val on: StateFlow<Boolean> = _on
    /* One thread does all the talking, so nothing on screen waits on Discord. */
    private val worker = Executors.newSingleThreadExecutor { Thread(it, "discord").apply { isDaemon = true } }

    private var link: Link? = null
    private var lastSent: String? = null
    private var triedAt = 0L

    override fun turn(on: Boolean) {
        _on.value = on
        prefs.putBoolean(KEY, on)
        if (!on) worker.execute { set(null); close() }
    }

    override fun show(now: NowWatching?) {
        if (!_on.value) return
        worker.execute { set(now?.takeIf { it.playing }) }
    }

    private fun set(now: NowWatching?) {
        val start = now?.let { System.currentTimeMillis() - (it.position * 1000).toLong() }
        /* The same thing at the same moment isn't sent twice; a seek moves the times and is. */
        val key = now?.let { "${it.title}|${it.detail}|${start!! / 5000}" }
        if (key == lastSent) return
        if (now == null && link == null) { lastSent = null; return }
        val activity = now?.let {
            buildJsonObject {
                put("type", 3) // watching
                put("status_display_type", 2)
                put("details", it.title.pad())
                it.detail?.let { d -> put("state", d.pad()) }
                putJsonObject("timestamps") {
                    put("start", start!!)
                    if (it.duration > 0) put("end", start + (it.duration * 1000).toLong())
                }
                /* Watch's logo, an art asset in Kimono's Discord application: a badge on the poster, or the picture without one. */
                val art = it.art?.takeIf { a -> a.startsWith("https://") }
                putJsonObject("assets") {
                    if (art != null) { put("large_image", art); put("large_text", it.title.pad()); put("small_image", "watch"); put("small_text", "Kimono Watch") }
                    else { put("large_image", "watch"); put("large_text", "Kimono Watch") }
                }
            }
        }
        val l = link ?: connect() ?: return
        val sent = runCatching {
            l.write(1, buildJsonObject {
                put("cmd", "SET_ACTIVITY")
                put("nonce", System.nanoTime().toString())
                putJsonObject("args") { put("pid", ProcessHandle.current().pid()); activity?.let { a -> put("activity", a) } }
            })
            l.read()
        }.isSuccess
        if (sent) lastSent = key else close()
    }

    /** Discord's socket, if it's running; tried at most every 20 s. */
    private fun connect(): Link? {
        if (System.currentTimeMillis() - triedAt < 20_000) return null
        triedAt = System.currentTimeMillis()
        val l = candidates().firstNotNullOfOrNull { runCatching { it() }.getOrNull() } ?: return null
        return runCatching {
            l.write(0, buildJsonObject { put("v", 1); put("client_id", DISCORD_APP_ID) })
            l.read() // READY
            l
        }.onFailure { l.close() }.getOrNull()?.also { link = it }
    }

    private fun close() { link?.close(); link = null; lastSent = null }

    private fun candidates(): List<() -> Link> {
        val windows = System.getProperty("os.name").orEmpty().startsWith("Windows")
        if (windows) return (0..9).map { n -> { PipeLink(RandomAccessFile("\\\\.\\pipe\\discord-ipc-$n", "rw")) } }
        val roots = listOfNotNull(System.getenv("XDG_RUNTIME_DIR"), System.getenv("TMPDIR"), System.getenv("TMP"), System.getenv("TEMP"), "/tmp")
        /* Discord from Flatpak or Snap keeps its socket a folder down. */
        val dirs = roots.flatMap { listOf(it, "$it/app/com.discordapp.Discord", "$it/snap.discord", "$it/.flatpak/dev.vencord.Vesktop/xdg-run") }
        return dirs.flatMap { d -> (0..9).map { n -> File(d, "discord-ipc-$n") } }.filter { it.exists() }.map { f ->
            {
                val ch = SocketChannel.open(StandardProtocolFamily.UNIX)
                ch.connect(UnixDomainSocketAddress.of(f.toPath()))
                SocketLink(ch)
            }
        }
    }

    private interface Link {
        fun write(op: Int, body: JsonObject)
        /** One message back, which is only read to keep the line clear. */
        fun read()
        fun close()
    }

    private class SocketLink(private val ch: SocketChannel) : Link {
        private val input = Channels.newInputStream(ch)
        override fun write(op: Int, body: JsonObject) { val b = frame(op, body); while (b.hasRemaining()) ch.write(b) }
        override fun read() = readFrame { n -> input.readNBytes(n) }
        override fun close() { runCatching { ch.close() } }
    }

    private class PipeLink(private val f: RandomAccessFile) : Link {
        override fun write(op: Int, body: JsonObject) = f.write(frame(op, body).array())
        override fun read() = readFrame { n -> ByteArray(n).also { f.readFully(it) } }
        override fun close() { runCatching { f.close() } }
    }

    companion object {
        /* Kimono's application in Discord's developer portal (as app.kimono.discord.Discord.KIMONO_APP_ID on Android). */
        private const val DISCORD_APP_ID = "1580036008488214531"
        private const val KEY = "discord"

        private fun String.pad() = if (length < 2) padEnd(2, ' ') else take(128)

        private fun frame(op: Int, body: JsonObject): ByteBuffer {
            val json = body.toString().toByteArray()
            return ByteBuffer.allocate(8 + json.size).order(ByteOrder.LITTLE_ENDIAN).putInt(op).putInt(json.size).put(json).flip()
        }

        private fun readFrame(bytes: (Int) -> ByteArray) {
            val head = ByteBuffer.wrap(bytes(8)).order(ByteOrder.LITTLE_ENDIAN)
            val op = head.int
            val n = head.int
            require(n in 0..1_000_000)
            bytes(n)
            check(op != 2) // closed
        }
    }
}
