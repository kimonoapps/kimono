package app.kimono.music

import app.kimono.data.KimonoProblem
import app.kimono.data.Music
import app.kimono.data.OFFLINE
import app.kimono.data.Platform
import app.kimono.data.Track
import io.ktor.client.request.header
import io.ktor.client.statement.bodyAsChannel
import io.ktor.http.isSuccess
import io.ktor.http.encodeURLQueryComponent
import io.ktor.utils.io.readAvailable
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.io.buffered
import kotlinx.io.files.Path
import kotlinx.io.files.SystemFileSystem
import kotlinx.io.readString
import kotlinx.io.writeString
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/** Where one song stands on this phone. */
sealed interface SongKeep {
    data object Kept : SongKeep
    data class Getting(val progress: Float) : SongKeep
    data object Waiting : SongKeep
    data class Failed(val why: String) : SongKeep
}

/** The server asking a bulk download to wait its turn with YouTube, [seconds] long. */
private class Paced(val seconds: Long) : Exception("Waiting its turn")

/**
 * 蔵 Songs kept on the phone, to play with no connection. A download is the
 * server's own file as it is (AAC, about 1 MB a minute): nothing is converted
 * here, so it costs no more than streaming it once. One at a time, carrying on
 * from where a cut-short one stopped (the stream answers byte ranges). What's
 * still to come is kept too, so a download asked for survives the app closing;
 * one that fails waits to be tried again, and is, once the connection's back.
 *
 * A long list isn't asked of YouTube in one go: the server paces what it
 * hasn't got yet (a song every several seconds, resting when YouTube pushes
 * back) and says how long to wait. Meanwhile the songs the server already has
 * come first, since they cost YouTube nothing.
 */
class MusicDownloads(private val music: Music, private val platform: Platform, private val scope: CoroutineScope) {
    @Serializable data class Kept(val track: Track, val file: String, val size: Long, val at: Long)
    @Serializable private data class Index(val songs: List<Kept> = emptyList(), val waiting: List<Track> = emptyList(), val smart: List<String> = emptyList())
    data class Failed(val track: Track, val why: String)

    private val json = Json { ignoreUnknownKeys = true }
    private val folder by lazy { Path(platform.keepDir(), "music") }
    private val indexFile by lazy { Path(folder, "downloads.json") }
    private val lock = Mutex()

    private val _kept = MutableStateFlow<Map<String, Kept>>(emptyMap())
    /** Every song on the phone, by key. */
    val kept: StateFlow<Map<String, Kept>> = _kept
    private val _waiting = MutableStateFlow<List<Track>>(emptyList())
    /** Songs still to come, in the order they'll arrive (the one arriving first). */
    val waiting: StateFlow<List<Track>> = _waiting
    private val _now = MutableStateFlow<Pair<String, Float>?>(null)
    /** The song arriving now, and how far (0 to 1). */
    val now: StateFlow<Pair<String, Float>?> = _now
    private val _resumes = MutableStateFlow<Long?>(null)
    /** When the waiting songs carry on, while the server has them wait its turn (epoch ms; null when they're coming). */
    val resumes: StateFlow<Long?> = _resumes
    private val _failed = MutableStateFlow<Map<String, Failed>>(emptyMap())
    /** Songs that didn't arrive, and why. */
    val failed: StateFlow<Map<String, Failed>> = _failed
    private var worker: Job? = null
    private var loaded = false
    /** Handed to the phone's own background downloads (iPhone, while the app's away): the app's own worker waits. Until the first look, there may be some out there. */
    private var handed = platform.songCourier != null

    /*
     * 聴 Smart downloads, when you switch them on: your most played songs kept
     * on the phone ([smartCount] of them), and when you haven't played that
     * many, songs like them unless [suggest] is off. Looked at again once a
     * day: what's dropped off the list goes, what's new comes. A song you
     * downloaded yourself is never taken off by it.
     */
    private val _smart = MutableStateFlow(false)
    val smart: StateFlow<Boolean> = _smart
    private val _smartCount = MutableStateFlow(SMART_COUNTS[2])
    val smartCount: StateFlow<Int> = _smartCount
    private val _suggest = MutableStateFlow(true)
    /** Whether songs like yours fill the rest when you haven't played [smartCount]. */
    val suggest: StateFlow<Boolean> = _suggest
    private val _smartKeys = MutableStateFlow<Set<String>>(emptySet())
    /** The songs here (or coming) only because of Smart downloads. */
    val smartKeys: StateFlow<Set<String>> = _smartKeys
    private var smartJob: Job? = null
    fun setSmart(on: Boolean) {
        _smart.value = on
        scope.launch { platform.keep(SMART, if (on) "on" else null) }
        if (on) syncSmart(force = true) else dropSmart(_smartKeys.value)
    }
    fun setSmartCount(count: Int) {
        if (count == _smartCount.value) return
        _smartCount.value = count
        scope.launch { platform.keep(SMART_COUNT, count.toString()) }
        syncSmart(force = true)
    }
    fun setSuggest(on: Boolean) {
        if (on == _suggest.value) return
        _suggest.value = on
        scope.launch { platform.keep(SMART_SUGGEST, if (on) null else "off") }
        syncSmart(force = true)
    }

    init {
        scope.launch(Dispatchers.Default) {
            runCatching {
                if (SystemFileSystem.exists(indexFile)) {
                    val index = json.decodeFromString<Index>(SystemFileSystem.source(indexFile).buffered().use { it.readString() })
                    _kept.value = index.songs.filter { SystemFileSystem.exists(Path(it.file)) }.associateBy { it.track.key }
                    val still = index.waiting.filter { !_kept.value.containsKey(it.key) }
                    _waiting.value = (still + _waiting.value).distinctBy { it.key }
                    _smartKeys.value = index.smart.toSet()
                }
            }
            _smart.value = runCatching { platform.readKept(SMART) == "on" }.getOrDefault(false)
            _smartCount.value = runCatching { platform.readKept(SMART_COUNT)?.toIntOrNull() }.getOrNull()?.takeIf { it in SMART_COUNTS } ?: _smartCount.value
            _suggest.value = runCatching { platform.readKept(SMART_SUGGEST) != "off" }.getOrDefault(true)
            /* Smart downloads used to keep each song played: those copies go. */
            runCatching {
                val old = Path(folder, "played")
                if (SystemFileSystem.exists(old)) { for (f in SystemFileSystem.list(old)) SystemFileSystem.delete(f, mustExist = false); SystemFileSystem.delete(old, mustExist = false) }
                SystemFileSystem.delete(Path(folder, "played.json"), mustExist = false)
            }
            loaded = true
            /* iPhone: what's still to come goes to its background downloads when the app leaves, and comes back with it. */
            platform.songCourier?.let { courier -> scope.launch { courier.away.collect { away -> if (away) handOver(courier) else takeBack(courier) } } }
            /* Android: a notification keeps the app running while songs come, the phone locked. */
            scope.launch {
                combine(_waiting, _now) { w, n -> w to n }.collect { (w, n) ->
                    val arriving = n?.let { (k, _) -> w.firstOrNull { it.key == k } }
                    platform.musicDownloading(w.size, (arriving ?: w.firstOrNull())?.title, n?.second)
                    delay(1_000)
                }
            }
            if (_waiting.value.isNotEmpty()) run()
            if (_smart.value) syncSmart(force = false)
        }
    }

    /** The song's file here, when it's been downloaded. */
    fun fileOf(key: String): String? = _kept.value[key]?.file
    /** Whether [key] plays from the phone. */
    fun here(key: String) = fileOf(key) != null
    fun has(key: String) = _kept.value.containsKey(key)
    /** Whether every one of [tracks] is here. */
    fun hasAll(tracks: List<Track>) = tracks.isNotEmpty() && tracks.all { has(it.key) }
    val bytes get() = _kept.value.values.sumOf { it.size }

    /** Where [key] stands: here, arriving, waiting its turn, failed, or null (not asked for). */
    fun stateOf(key: String): SongKeep? = when {
        has(key) -> SongKeep.Kept
        _now.value?.first == key -> SongKeep.Getting(_now.value!!.second)
        _waiting.value.any { it.key == key } -> SongKeep.Waiting
        else -> _failed.value[key]?.let { SongKeep.Failed(it.why) }
    }

    /** Downloads [tracks] as asked for: ahead of Smart downloads' songs still to come, and kept whatever Smart downloads does. */
    fun download(tracks: List<Track>) {
        val asked = tracks.map { it.key }.toSet()
        val claimed = _smartKeys.value.intersect(asked)
        if (claimed.isNotEmpty()) {
            _smartKeys.value = _smartKeys.value - claimed
            /* Waiting for Smart downloads: it comes ahead now, as yours. */
            val (mine, rest) = _waiting.value.partition { it.key in claimed }
            _waiting.value = ahead(mine, rest)
        }
        val fresh = tracks.filter { !has(it.key) && _waiting.value.none { w -> w.key == it.key } }.distinctBy { it.key }
        if (fresh.isEmpty()) { if (claimed.isNotEmpty()) persist(); return }
        _failed.value = _failed.value - fresh.map { it.key }.toSet()
        _waiting.value = ahead(fresh, _waiting.value)
        persist()
        run()
    }

    /** [fresh] after the asked-for songs waiting, before Smart downloads' ones. */
    private fun ahead(fresh: List<Track>, waiting: List<Track>): List<Track> {
        val (topWaiting, asked) = waiting.partition { it.key in _smartKeys.value }
        return asked + fresh + topWaiting
    }

    /** Asks the server for your most played again, and brings the phone in line (once a day unless [force]). */
    fun syncSmart(force: Boolean) {
        if (!_smart.value) return
        /* A change of how many (or of suggestions) starts over; the daily look waits for one under way. */
        if (smartJob?.isActive == true) { if (!force) return; smartJob?.cancel() }
        smartJob = scope.launch(Dispatchers.Default) {
            val at = runCatching { platform.readKept(SMART_AT)?.toLongOrNull() }.getOrNull() ?: 0L
            if (!force && nowMillis() - at < 20 * 3600_000L) return@launch
            val mix = runCatching { music.offline(_smartCount.value, _suggest.value) }.getOrNull() ?: return@launch
            if (!_smart.value) return@launch
            /* Room on the phone: about 4 MB a song, always leaving some free. */
            val list = (mix.played + mix.like).distinctBy { it.key }
            val here = list.count { has(it.key) }
            val room = platform.freeBytes()?.let { ((it - LEAVE_FREE) / 4_000_000L).coerceAtLeast(0).toInt() + here } ?: list.size
            val wanted = list.take(room)
            val wantedKeys = wanted.map { it.key }.toSet()
            val stale = _smartKeys.value - wantedKeys
            if (stale.isNotEmpty()) dropSmart(stale)
            /* Songs you asked for yourself stay yours; the rest of the list is Smart downloads'. */
            val mine = (_kept.value.keys + _waiting.value.map { it.key } + _failed.value.keys) - _smartKeys.value
            _smartKeys.value = wantedKeys - mine
            val fresh = wanted.filter { it.key in _smartKeys.value && !has(it.key) && _waiting.value.none { w -> w.key == it.key } }
            _failed.value = _failed.value - fresh.map { it.key }.toSet()
            _waiting.value = _waiting.value + fresh
            persist()
            run()
            platform.keep(SMART_AT, nowMillis().toString())
        }
    }


    /** Stops [tracks] arriving: the waiting ones, and the one on its way. */
    fun cancel(tracks: List<Track>) {
        val keys = tracks.map { it.key }.toSet()
        _waiting.value = _waiting.value.filter { it.key !in keys }
        _failed.value = _failed.value - keys
        if (_now.value?.first in keys) { worker?.cancel(); worker = null; _now.value = null; run() }
        persist()
    }

    /** Tries the failed ones again (all of them, or [keys]). */
    fun retry(keys: Collection<String> = _failed.value.keys) {
        val again = _failed.value.filterKeys { it in keys }.values.map { it.track }
        if (again.isEmpty()) return
        _failed.value = _failed.value - keys.toSet()
        _waiting.value = (_waiting.value + again).distinctBy { it.key }
        persist()
        run()
    }

    fun remove(tracks: List<Track>) {
        val keys = tracks.map { it.key }.toSet()
        _smartKeys.value = _smartKeys.value - keys
        cancel(tracks)
        scope.launch(Dispatchers.Default) {
            lock.withLock {
                for (k in keys) _kept.value[k]?.let { runCatching { SystemFileSystem.delete(Path(it.file)) } }
                _kept.value = _kept.value - keys
                save()
            }
        }
    }

    /** Smart downloads' songs off the phone, apart from any you asked for yourself. */
    private fun dropSmart(keys: Set<String>) {
        if (keys.isEmpty()) return
        _smartKeys.value = _smartKeys.value - keys
        _waiting.value = _waiting.value.filter { it.key !in keys }
        _failed.value = _failed.value - keys
        if (_now.value?.first in keys) { worker?.cancel(); worker = null; _now.value = null; run() }
        scope.launch(Dispatchers.Default) {
            lock.withLock {
                for (k in keys) _kept.value[k]?.let { runCatching { SystemFileSystem.delete(Path(it.file)) } }
                _kept.value = _kept.value - keys
                save()
            }
        }
    }

    /** Every song off the phone, and nothing more to come (Smart downloads switched off too). */
    fun removeAll() {
        if (_smart.value) setSmart(false)
        remove(_kept.value.values.map { it.track } + _waiting.value + _failed.value.values.map { it.track })
    }

    /** The app's leaving: what's still to come goes to the phone's background downloads. */
    private suspend fun handOver(courier: SongCourier) {
        if (handed) return
        val songs = lock.withLock { _waiting.value.toList() }
        if (songs.isEmpty()) return
        handed = true
        worker?.cancel(); worker = null
        _now.value = null; _resumes.value = null
        courier.take(songs.map { CourierSong(it.key, streamPath(it.key), targetOf(it.key).toString()) })
    }

    /** The app's back: the songs that came while it was away are here, the rest carry on here. */
    private suspend fun takeBack(courier: SongCourier) {
        val results = runCatching { courier.giveBack() }.getOrDefault(emptyList())
        lock.withLock {
            val byKey = _waiting.value.associateBy { it.key }
            val done = mutableSetOf<String>()
            for (r in results) {
                val track = byKey[r.key]
                val file = targetOf(r.key)
                when {
                    r.size != null && track != null -> {
                        _kept.value = _kept.value + (r.key to Kept(track, file.toString(), r.size, nowMillis()))
                        runCatching { SystemFileSystem.delete(partOf(r.key), mustExist = false) }
                        done += r.key
                    }
                    r.size != null && !has(r.key) -> runCatching { SystemFileSystem.delete(file, mustExist = false) }
                    r.failed != null && track != null -> { _failed.value = _failed.value + (r.key to Failed(track, r.failed)); done += r.key }
                }
            }
            _waiting.value = _waiting.value.filter { it.key !in done }
            save()
        }
        handed = false
        run()
    }

    private fun run() {
        if (handed || worker?.isActive == true || !loaded) return
        worker = scope.launch {
            while (true) {
                val next = _waiting.value.firstOrNull() ?: break
                _now.value = next.key to 0f
                val got = try {
                    Result.success(withContext(Dispatchers.Default) { fetchWithRetries(next) })
                } catch (c: CancellationException) { throw c } catch (p: Paced) { rest(p.seconds); continue } catch (e: Throwable) { Result.failure(e) }
                lock.withLock {
                    _now.value = null
                    _waiting.value = _waiting.value.filter { it.key != next.key }
                    got.onSuccess { _kept.value = _kept.value + (next.key to it) }
                    got.onFailure { e ->
                        val why = if (e is KimonoProblem && e.message == OFFLINE) "No connection" else e.message ?: "Didn't download"
                        _failed.value = _failed.value + (next.key to Failed(next, why))
                    }
                    save()
                }
                /* No connection: the rest would fail the same way. Hold them as failed, to try again when it's back. */
                if (got.exceptionOrNull()?.let { it is KimonoProblem && it.message == OFFLINE } == true) {
                    lock.withLock {
                        _failed.value = _failed.value + _waiting.value.associate { it.key to Failed(it, "No connection") }
                        _waiting.value = emptyList()
                        save()
                    }
                }
            }
        }
    }

    /** The server says wait: the songs it already has go first, else the wait. */
    private suspend fun rest(seconds: Long) {
        _now.value = null
        val here = runCatching { music.onServer(_waiting.value.take(500).map { it.key }) }.getOrDefault(emptySet())
        if (here.isNotEmpty()) {
            lock.withLock {
                val all = _waiting.value
                _waiting.value = all.filter { it.key in here } + all.filter { it.key !in here }
                save()
            }
            return
        }
        _resumes.value = nowMillis() + seconds * 1000
        try { delay(seconds.coerceIn(1, 3 * 3600) * 1000) } finally { _resumes.value = null }
    }

    private suspend fun fetchWithRetries(track: Track): Kept {
        var tries = 0
        while (true) {
            try { return fetch(track) } catch (p: KimonoProblem) {
                if (p.message != OFFLINE || ++tries >= 4) throw p
                delay(1_500L shl tries)
            }
        }
    }

    private suspend fun fetch(track: Track): Kept {
        SystemFileSystem.createDirectories(folder)
        val target = targetOf(track.key)
        val partial = partOf(track.key)
        val have = SystemFileSystem.metadataOrNull(partial)?.size ?: 0L
        var total = 0L
        try {
            music.session.respond(streamPath(track.key), configure = {
                if (have > 0) header("Range", "bytes=$have-")
            }, long = true) { response ->
                if (response.status.value == 503) response.headers["retry-after"]?.toLongOrNull()?.let { throw Paced(it) }
                val append = response.status.value == 206
                if (!append && !response.status.isSuccess()) throw music.session.problemOf(response, "That song couldn't be downloaded.")
                val length = response.headers["content-length"]?.toLongOrNull() ?: 0L
                var received = if (append) have else 0L
                total = received + length
                val channel = response.bodyAsChannel()
                val buffer = ByteArray(64 * 1024)
                SystemFileSystem.sink(partial, append = append).buffered().use { sink ->
                    while (true) {
                        val read = channel.readAvailable(buffer)
                        if (read < 0) break
                        if (read == 0) { if (channel.isClosedForRead) break else continue }
                        sink.write(buffer, 0, read)
                        received += read
                        if (total > 0) _now.value = track.key to (received.toFloat() / total).coerceIn(0f, 1f)
                    }
                }
                if (length > 0 && received < total) throw KimonoProblem(OFFLINE)
                total = received
            }
        } catch (p: KimonoProblem) { throw p } catch (p: Paced) { throw p } catch (c: CancellationException) { throw c } catch (_: Exception) { throw KimonoProblem(OFFLINE) }
        SystemFileSystem.atomicMove(partial, target)
        return Kept(track, target.toString(), total, nowMillis())
    }

    private fun nameOf(key: String) = key.replace(Regex("[^A-Za-z0-9]"), "_") + ".m4a"
    private fun targetOf(key: String) = Path(folder, nameOf(key))
    private fun partOf(key: String) = Path(folder, ".${nameOf(key)}.part")
    private fun streamPath(key: String) = "/api/v1/music/stream?key=${key.encodeURLQueryComponent()}&for=keep"

    private fun persist() { scope.launch(Dispatchers.Default) { lock.withLock { save() } } }

    private fun save() {
        runCatching {
            SystemFileSystem.createDirectories(folder)
            val index = Index(_kept.value.values.sortedByDescending { k -> k.at }, _waiting.value + _failed.value.values.map { it.track }, _smartKeys.value.toList())
            SystemFileSystem.sink(indexFile).buffered().use { it.writeString(json.encodeToString(Index.serializer(), index)) }
        }
    }
}

private const val SMART = "music-smart-downloads"
private const val SMART_AT = "music-smart-downloads-at"
private const val SMART_COUNT = "music-smart-downloads-count"
private const val SMART_SUGGEST = "music-smart-downloads-suggest"
/** How many of your most played Smart downloads can keep. */
val SMART_COUNTS = listOf(100, 250, 500, 1000)
/** What's always left free on the phone for everything else. */
private const val LEAVE_FREE = 2_000_000_000L
private fun nowMillis() = kotlin.time.Clock.System.now().toEpochMilliseconds()

/** "120 MB", "1.2 GB". */
fun megabytes(bytes: Long): String = when {
    bytes >= 1_000_000_000 -> "${(bytes / 100_000_000) / 10.0} GB"
    bytes >= 1_000_000 -> "${bytes / 1_000_000} MB"
    else -> "${bytes / 1000} KB"
}

/**
 * The phone's own background downloads (iPhone's), for songs to keep coming
 * while the app is away: the app hands over what's still to come when it
 * leaves, and takes back how each went when it's back.
 */
interface SongCourier {
    /** Whether the app is away (in the background). */
    val away: StateFlow<Boolean>
    /** Downloads [songs] one at a time from Music's [path] (the server's, signed in) into [file]. */
    fun take(songs: List<CourierSong>)
    /** Stops, and says how each song went; forgets them. */
    suspend fun giveBack(): List<CourierResult>
}
class CourierSong(val key: String, val path: String, val file: String)
/** [size] when it arrived, [failed] when it won't; neither when it's still to come. */
class CourierResult(val key: String, val size: Long?, val failed: String?)
