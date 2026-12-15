package app.kimono.presence

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/**
 * Discord as the account has it: whether this Kimono offers it at all, linked or not, as whom (name and
 * picture), and which apps' "right now" the status shows ([on] is any of them).
 */
@Serializable
data class DiscordLink(
    val available: Boolean = true, val linked: Boolean = false, val name: String? = null, val avatar: String? = null,
    val on: Boolean = false, val music: Boolean = false, val watch: Boolean = false, val books: Boolean = false,
) {
    /** Whether the status shows [app] ("music", "watch" or "books"). */
    fun shows(app: String) = when (app) { "music" -> music; "watch" -> watch; "books" -> books; else -> false }
}

/**
 * Your Discord status, which belongs to your Kimono account rather than to this device: Discord is
 * linked once (here, on another device or on the web) and the server sets "Listening to" and
 * "Watching" from whatever plays, anywhere. This only shows the link and changes it.
 *
 * [call] reaches the Kimono server (method, path, JSON body or null) and returns its answer;
 * [openUrl] opens Discord's sign-in in the browser.
 */
class AccountDiscord(
    private val call: suspend (method: String, path: String, body: String?) -> String,
    private val openUrl: (String) -> Unit,
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private val json = Json { ignoreUnknownKeys = true }
    private val _link = MutableStateFlow<DiscordLink?>(null)
    /** Null until the server has answered. */
    val link: StateFlow<DiscordLink?> = _link
    private val _busy = MutableStateFlow(false)
    /** Discord's sign-in is open in the browser. */
    val busy: StateFlow<Boolean> = _busy
    private var waiting: Job? = null

    init { refresh() }

    fun refresh() {
        scope.launch { ask("GET", PATH, null) }
    }

    /** On or off; with nothing linked yet, turning it on links Discord first. */
    fun turn(on: Boolean) {
        if (on && _link.value?.linked != true) { link(); return }
        _link.value = _link.value?.copy(on = on)
        scope.launch { ask("PUT", PATH, """{"on":$on}""") }
    }

    /** Whether the status shows [app] ("music", "watch" or "books"). */
    fun show(app: String, on: Boolean) {
        val now = _link.value ?: return
        _link.value = when (app) { "music" -> now.copy(music = on); "watch" -> now.copy(watch = on); "books" -> now.copy(books = on); else -> now }
        scope.launch { if (ask("PUT", PATH, """{"$app":$on}""") == null) _link.value = now }
    }

    /** Opens Discord's sign-in, then waits (up to ten minutes) for the account to say it's linked. */
    fun link() {
        if (_busy.value) return
        _busy.value = true
        waiting?.cancel()
        waiting = scope.launch {
            try {
                val url = runCatching { json.decodeFromString<Url>(call("POST", "$PATH/link", null)).url }.getOrNull() ?: return@launch
                openUrl(url)
                repeat(200) {
                    delay(3000)
                    if (ask("GET", PATH, null)?.linked == true) return@launch
                }
            } finally { _busy.value = false }
        }
    }

    fun unlink() {
        waiting?.cancel()
        _link.value = DiscordLink(linked = false)
        scope.launch { ask("DELETE", PATH, null) }
    }

    private suspend fun ask(method: String, path: String, body: String?): DiscordLink? =
        runCatching { json.decodeFromString<DiscordLink>(call(method, path, body)) }.getOrNull()?.also { _link.value = it }

    @Serializable private data class Url(val url: String)

    private companion object { const val PATH = "/api/v1/discord" }
}
