package app.kimono.watch.desktop

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import app.kimono.watch.DlEntry
import app.kimono.watch.DlState
import app.kimono.watch.LocalWatch
import app.kimono.watch.PreviewPlayer
import app.kimono.watch.WatchDownloads
import app.kimono.watch.data.Keeper
import app.kimono.watch.data.WatchApi
import app.kimono.watch.dlKey
import app.kimono.watch.dlParts
import app.kimono.watch.model.PlayAnswer
import app.kimono.watch.ui.Toasts
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.io.File
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.nio.file.Files
import java.nio.file.attribute.PosixFilePermissions
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64
import java.util.Properties
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/** Where the app keeps its things: ~/.local/share/kimono-watch on Linux (XDG), Application Support on a Mac. */
internal val dataDir: File by lazy {
    val home = System.getProperty("user.home")
    val dir = when {
        System.getProperty("os.name").startsWith("Mac") -> File(home, "Library/Application Support/Kimono Watch")
        else -> File(System.getenv("XDG_DATA_HOME")?.takeIf { it.isNotBlank() } ?: "$home/.local/share", "kimono-watch")
    }
    dir.mkdirs()
    runCatching { Files.setPosixFilePermissions(dir.toPath(), PosixFilePermissions.fromString("rwx------")) }
    dir
}

private fun private(file: File) = runCatching { Files.setPosixFilePermissions(file.toPath(), PosixFilePermissions.fromString("rw-------")) }

/**
 * Kept values (the sign-in), encrypted with a key of their own in a file only
 * this user can read, beside them in the app's folder: as safe as the
 * desktop's own files, with no keyring to depend on.
 */
internal class FileKeeper : Keeper {
    private val file = File(dataDir, "kept.properties")
    private val keyFile = File(dataDir, "kept.key")
    private val random = SecureRandom()
    private val lock = Any()

    private val key: SecretKeySpec by lazy {
        val bytes = keyFile.takeIf { it.exists() }?.readBytes()?.takeIf { it.size == 32 } ?: ByteArray(32).also {
            random.nextBytes(it); keyFile.writeBytes(it); private(keyFile)
        }
        SecretKeySpec(bytes, "AES")
    }

    private fun load() = Properties().apply { if (file.exists()) file.inputStream().use { load(it) } }

    override suspend fun read(key: String): String? = withContext(Dispatchers.IO) {
        val stored = synchronized(lock) { load().getProperty(key) } ?: return@withContext null
        runCatching {
            val bytes = Base64.getDecoder().decode(stored)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, this@FileKeeper.key, GCMParameterSpec(128, bytes, 0, 12))
            String(cipher.doFinal(bytes, 12, bytes.size - 12))
        }.getOrNull()
    }

    override suspend fun keep(key: String, value: String?) = withContext(Dispatchers.IO) {
        synchronized(lock) {
            val all = load()
            if (value == null) all.remove(key) else {
                val iv = ByteArray(12).also { random.nextBytes(it) }
                val cipher = Cipher.getInstance("AES/GCM/NoPadding")
                cipher.init(Cipher.ENCRYPT_MODE, this@FileKeeper.key, GCMParameterSpec(128, iv))
                all.setProperty(key, Base64.getEncoder().encodeToString(iv + cipher.doFinal(value.toByteArray())))
            }
            val tmp = File(dataDir, "kept.properties.tmp")
            tmp.outputStream().use { all.store(it, null) }
            private(tmp)
            tmp.renameTo(file)
        }
        Unit
    }

    override fun randomBytes(count: Int) = ByteArray(count).also { random.nextBytes(it) }
    override fun sha256(bytes: ByteArray): ByteArray = MessageDigest.getInstance("SHA-256").digest(bytes)
}

/** This install's own id, kept for good: the server keeps a quality per device. */
internal val deviceId: String by lazy {
    val file = File(dataDir, "device")
    file.takeIf { it.exists() }?.readText()?.trim()?.takeIf { it.isNotBlank() }
        ?: ("desktop-" + java.util.UUID.randomUUID().toString().take(12)).also { file.writeText(it) }
}

@Serializable
private data class Kept(val answer: PlayAnswer, val name: String, val art: String? = null)

/**
 * Downloads for watching offline, as on the phones: /play asked for the
 * download quality, the file fetched into the app's folder with its play
 * answer kept beside it, so skip intro and the tracks work with no
 * connection. A desktop is always on its own network: Wi-Fi only is moot.
 */
internal class DesktopDownloads(private val api: WatchApi, private val toasts: Toasts) : WatchDownloads {
    private val dir = File(dataDir, "downloads").apply { mkdirs() }
    private val json = Json { ignoreUnknownKeys = true }
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val http = HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NORMAL).build()
    private val jobs = mutableMapOf<String, Job>()
    private val _states = MutableStateFlow<Map<String, DlState>>(emptyMap())
    override val states: StateFlow<Map<String, DlState>> = _states
    override val wifiOnly: StateFlow<Boolean> = MutableStateFlow(false)
    var prefs: app.kimono.watch.ui.PrefsStore? = null

    private fun name(key: String) = Base64.getUrlEncoder().withoutPadding().encodeToString(key.toByteArray())
    private fun media(key: String) = File(dir, name(key) + ".media")
    private fun info(key: String) = File(dir, name(key) + ".json")
    private fun kept(key: String): Kept? = info(key).takeIf { it.exists() }?.let { runCatching { json.decodeFromString(Kept.serializer(), it.readText()) }.getOrNull() }

    init {
        _states.value = dir.listFiles { f -> f.name.endsWith(".json") }.orEmpty().mapNotNull { f ->
            val key = runCatching { String(Base64.getUrlDecoder().decode(f.name.removeSuffix(".json"))) }.getOrNull() ?: return@mapNotNull null
            /* A download cut off when the app closed starts over next time it's asked for. */
            if (media(key).exists()) key to DlState(1f, true) else { f.delete(); null }
        }.toMap()
    }

    override fun setWifiOnly(on: Boolean) {}

    override fun start(titleId: String, season: Int, episode: Int, name: String, art: String?) {
        val key = dlKey(titleId, season, episode)
        if (_states.value[key] != null) return
        _states.value = _states.value + (key to DlState(0f, false))
        jobs[key] = scope.launch {
            runCatching {
                val answer = api.play(titleId, season, episode, quality = app.kimono.watch.downloadQualityOf(prefs?.state?.value))
                val part = File(dir, name(key) + ".part")
                val response = http.send(HttpRequest.newBuilder(URI(answer.url)).header("User-Agent", "KimonoWatch").build(), HttpResponse.BodyHandlers.ofInputStream())
                check(response.statusCode() in 200..299) { "HTTP ${response.statusCode()}" }
                val total = response.headers().firstValueAsLong("content-length").orElse(answer.version?.bytes ?: 0L)
                var got = 0L
                var shown = 0L
                response.body().use { input ->
                    part.outputStream().use { out ->
                        val buf = ByteArray(1 shl 16)
                        while (isActive) {
                            val n = input.read(buf)
                            if (n < 0) break
                            out.write(buf, 0, n)
                            got += n
                            if (total > 0 && got - shown > total / 200) { shown = got; _states.value = _states.value + (key to DlState((got.toFloat() / total).coerceAtMost(0.99f), false)) }
                        }
                    }
                }
                check(isActive) { "cancelled" }
                info(key).writeText(json.encodeToString(Kept.serializer(), Kept(answer, name, art)))
                part.renameTo(media(key))
                _states.value = _states.value + (key to DlState(1f, true))
            }.onFailure {
                File(dir, name(key) + ".part").delete()
                if (jobs[key]?.isCancelled != true) {
                    _states.value = _states.value - key
                    toasts.show("That didn't download. Try again.")
                }
            }
            jobs.remove(key)
        }
    }

    override fun entries(): List<DlEntry> = _states.value.keys.mapNotNull { key ->
        val (titleId, season, episode) = dlParts(key) ?: return@mapNotNull null
        val k = kept(key)
        DlEntry(titleId, season, episode, k?.name ?: titleId, k?.art, media(key).takeIf { it.exists() }?.length() ?: k?.answer?.version?.bytes)
    }

    override fun remove(titleId: String, season: Int, episode: Int) {
        val key = dlKey(titleId, season, episode)
        jobs.remove(key)?.cancel()
        media(key).delete(); info(key).delete(); File(dir, name(key) + ".part").delete()
        _states.value = _states.value - key
    }

    override fun offline(titleId: String, season: Int, episode: Int): PlayAnswer? {
        val key = dlKey(titleId, season, episode)
        val file = media(key).takeIf { it.exists() } ?: return null
        return kept(key)?.answer?.copy(url = file.absolutePath)
    }

    override fun usedBytes(): Long = dir.listFiles().orEmpty().sumOf { it.length() }

    override fun removeAll() {
        jobs.values.forEach { it.cancel() }; jobs.clear()
        dir.listFiles().orEmpty().forEach { it.delete() }
        _states.value = emptyMap()
    }
}

private val answers = mutableMapOf<String, PlayAnswer>()

/**
 * The hero's muted preview, as on the phones and TV: the title itself a
 * little way in, over its still once frames arrive, a minute of it on a loop.
 * It holds still while the player is up.
 */
internal class DesktopPreview(private val api: WatchApi, private val playerUp: () -> Boolean) : PreviewPlayer {
    @Composable
    override fun Show(titleId: String, season: Int, episode: Int, muted: Boolean, active: Boolean, onPlaying: (Boolean) -> Unit, modifier: Modifier) {
        if (!MpvPlayer.available) return
        if (LocalWatch.current.prefs.state.collectAsState().value?.previews == false) return
        val shown = active && !playerUp()
        var playing by remember(titleId) { mutableStateOf(false) }
        var placed by remember(titleId) { mutableStateOf(false) }
        val player = remember(titleId) { runCatching { MpvPlayer(preview = true) }.getOrNull() } ?: return
        DisposableEffect(player) {
            player.events = object : MpvEvents {
                override fun firstFrame() { playing = true; if (placed) onPlaying(true) }
                override fun error(network: Boolean) { playing = false; onPlaying(false) }
            }
            onDispose { player.dispose(); onPlaying(false) }
        }
        LaunchedEffect(player, muted) { player.set("mute", if (muted) "yes" else "no") }
        LaunchedEffect(player, shown) { player.set("pause", if (shown) "no" else "yes") }
        LaunchedEffect(player) {
            delay(2600)
            val answer = answers[titleId] ?: runCatching { api.play(titleId, season, episode) }.getOrNull()?.also { answers[titleId] = it } ?: return@LaunchedEffect
            player.load(answer.url, 0.0, false)
            var waited = 0
            while (player.duration <= 0 && waited < 300) { delay(100); waited++ }
            /* A clip this short is a source's error card, not the title: leave the still. */
            if (player.duration < 300) return@LaunchedEffect
            val from = player.duration * 0.17
            player.command("seek", from.toString(), "absolute")
            if (shown) player.set("pause", "no")
            delay(400)
            placed = true
            if (playing) onPlaying(true)
            while (true) {
                delay(1000)
                if (player.position > from + 64) player.command("seek", from.toString(), "absolute")
            }
        }
        if (playing && placed && shown) MpvPicture(player, modifier)
    }
}
