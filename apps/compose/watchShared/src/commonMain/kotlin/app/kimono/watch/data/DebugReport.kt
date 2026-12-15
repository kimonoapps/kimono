@file:OptIn(kotlin.time.ExperimentalTime::class)

package app.kimono.watch.data

import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.contentType
import io.ktor.http.isSuccess
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonObject
import kotlin.time.Clock

/** This build and the device it runs on, for a debug report. */
data class DeviceAbout(val platform: String = "", val os: String = "", val model: String = "", val build: String = "")

/**
 * What Watch has been doing lately, kept in memory for a debug report: each
 * request's method, path and status, and the last one that failed. Paths go
 * without their query and nothing from a header is kept, so no token or
 * cookie ever lands here.
 */
object WatchLog {
    class Failure(val path: String, val status: Int, val error: String)

    private val lines = MutableStateFlow<List<String>>(emptyList())
    private val last = MutableStateFlow<Failure?>(null)
    private val byPath = MutableStateFlow<Map<String, Failure>>(emptyMap())

    val failure: Failure? get() = last.value
    /** The last failure of [path] (without its query), if it failed lately. */
    fun failureOf(path: String): Failure? = byPath.value[path]
    fun recent(): List<String> = lines.value

    fun line(text: String) {
        val at = Clock.System.now().toString()
        lines.update { (it + "$at $text").takeLast(150) }
    }

    fun answered(method: String, path: String, status: Int) = line("$method ${bare(path)} → $status")

    fun failed(method: String, path: String, status: Int, error: String) {
        val f = Failure(bare(path), status, error)
        last.value = f
        byPath.update { it + (f.path to f) }
        line("$method ${bare(path)} ✗ ${if (status > 0) "$status " else ""}$error")
    }

    fun failed(method: String, path: String, e: Throwable) = failed(method, path, 0, describe(e))

    /* Addresses in an error lose their query: what was searched for stays on the phone. */
    fun describe(e: Throwable): String = "${e::class.simpleName ?: "Error"}: ${e.message.orEmpty().replace(Regex("\\?[^\\s,\\]]*"), "")}".take(300)

    private fun bare(path: String) = path.substringBefore('?')
}

/**
 * Sends what's in [WatchLog] with this device's details to the Kimono at
 * [server] (or whoever is signed in's), for its admins. Signed in if a token
 * is at hand, otherwise without. Answers whether it arrived.
 */
/** For a stream that won't play: the player, what this device decodes, and the copy it was given. */
data class Playback(val player: String, val decodes: String, val copy: String)

suspend fun sendDebugReport(accounts: Accounts, about: DeviceAbout, version: String, where: String, server: String? = null, path: String? = null, playback: Playback? = null): Boolean {
    val base = (server ?: accounts.server ?: accounts.profiles.value?.firstOrNull { it.key == accounts.lastKey }?.server ?: accounts.profiles.value?.firstOrNull()?.server)?.trimEnd('/')
        ?: return false
    /* Can the server be reached at all, without signing in. */
    var note = ""
    val reachable = withTimeoutOrNull(8_000) {
        runCatching { accounts.http.get("$base/api/v1/watch/status").status.value.also { note = "status $it" } }
            .onFailure { note = WatchLog.describe(it) }.isSuccess
    } ?: false.also { note = "no answer in 8 s" }
    /* The request the screen itself waits on, when it failed; otherwise the latest that did. */
    val failure = path?.let { WatchLog.failureOf(it) } ?: WatchLog.failure
    val body = buildJsonObject {
        putJsonObject("app") { put("version", version); put("build", about.build) }
        putJsonObject("device") { put("platform", about.platform); put("os", about.os); put("model", about.model) }
        putJsonObject("server") { put("url", base); put("reachable", reachable); put("note", note) }
        if (failure != null) putJsonObject("failure") { put("path", failure.path); put("status", failure.status); put("error", failure.error) }
        if (playback != null) putJsonObject("playback") { put("player", playback.player); put("decodes", playback.decodes); put("copy", playback.copy) }
        put("where", where)
        put("log", JsonArray(WatchLog.recent().map { JsonPrimitive(it) }))
    }
    val bearer = withTimeoutOrNull(8_000) { runCatching { accounts.bearerIfAny() }.getOrNull() }
    return withTimeoutOrNull(15_000) {
        runCatching {
            accounts.http.post("$base/api/v1/watch/report") {
                header(HttpHeaders.Accept, "application/json")
                if (bearer != null) header(HttpHeaders.Authorization, "Bearer $bearer")
                contentType(ContentType.Application.Json)
                setBody(body.toString())
            }.status.isSuccess()
        }.getOrDefault(false)
    } ?: false
}
