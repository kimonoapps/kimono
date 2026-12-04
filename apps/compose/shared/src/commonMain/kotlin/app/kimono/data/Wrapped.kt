package app.kimono.data

import kotlinx.datetime.offsetAt
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/*
 * 包 Kimono Wrapped: the year in Kimono, for a few weeks at the turn of the year.
 * The Portal counts it and writes the words (lib/wrapped.ts); the phone draws the slides.
 */

@Serializable data class WrappedItem(
    val title: String, val subtitle: String? = null, val image: String? = null, val count: String? = null,
    val value: Double? = null, val hit: Boolean = false,
)

@Serializable data class WrappedSlide(
    val kind: String, val color: String, val kicker: String, val big: String? = null, val unit: String? = null,
    val line: String, val items: List<WrappedItem> = emptyList(), val image: String? = null,
    val from: Double? = null, val grid: List<Int> = emptyList(), val question: String? = null,
    val choices: List<WrappedItem> = emptyList(),
)

@Serializable data class WrappedRecap(val label: String, val value: String)

@Serializable data class WrappedYear(
    val available: Boolean = false, val year: Int = 0, val until: String = "", val title: String = "",
    val slides: List<WrappedSlide> = emptyList(), val recap: List<WrappedRecap> = emptyList(), val share: String = "",
)

private val json = Json { ignoreUnknownKeys = true }

class Wrapped(private val session: Session) {
    /** This year's recap, or null outside its weeks (or on a Kimono from before it). */
    suspend fun year(): WrappedYear? = runCatching {
        val tz = kotlinx.datetime.TimeZone.currentSystemDefault().offsetAt(kotlin.time.Clock.System.now()).totalSeconds / 60
        json.decodeFromString<WrappedYear>(session.call("/api/v1/wrapped?tz=$tz"))
    }.getOrNull()?.takeIf { it.available && it.slides.isNotEmpty() }
}
