package app.kimono.music

import app.kimono.data.QueueSource
import app.kimono.data.Track

/**
 * 音 Music on a car's screen (Android Auto and CarPlay): your liked songs, playlists, what you
 * played lately and your downloads, and a pick plays the list it was picked from through the
 * app's one player. Each car turns these into its own lists.
 */
class CarLibrary(private val player: suspend () -> MusicPlayer?) {
    /** A row on the car's screen: a list to open, or a song to play ([playable]). */
    class Item(val id: String, val title: String, val subtitle: String?, val art: String?, val playable: Boolean)

    /* The songs of each list as last shown, so a pick plays the list it was picked from. */
    private val lists = mutableMapOf<String, List<Track>>()
    private val titles = mutableMapOf<String, String>()

    /** What's under [parentId] ([ROOT] first); empty when signed out or offline with nothing kept. */
    suspend fun children(parentId: String): List<Item> {
        val p = player() ?: return emptyList()
        if (parentId == ROOT) return listOf(
            Item(LIKED, "Liked songs", null, null, false),
            Item(PLAYLISTS, "Playlists", null, null, false),
            Item(RECENT, "Played lately", null, null, false),
            Item(DOWNLOADS, "Downloads", null, null, false),
        )
        if (parentId == PLAYLISTS) return runCatching { p.music.playlists() }.getOrDefault(emptyList()).map {
            titles["$PLAYLIST${it.id}"] = it.name
            Item("$PLAYLIST${it.id}", it.name, if (it.count == 1) "1 song" else "${it.count} songs", it.covers.firstOrNull(), false)
        }
        val tracks = runCatching { tracksOf(p, parentId) }.getOrNull() ?: return emptyList()
        lists[parentId] = tracks
        return tracks.take(500).mapIndexed { i, t -> Item("$parentId#$i", t.title, t.byline, t.cover, true) }
    }

    private suspend fun tracksOf(p: MusicPlayer, listId: String): List<Track>? = when {
        listId == LIKED -> p.music.liked()
        listId == RECENT -> p.music.history().distinctBy { it.key }
        listId == DOWNLOADS -> p.downloads.kept.value.values.sortedByDescending { it.at }.map { it.track }
        listId.startsWith(PLAYLIST) -> p.music.playlist(listId.removePrefix(PLAYLIST)).tracks
        else -> null
    }

    /** Plays the song [id] (as [children] gave it) and the rest of its list after it. */
    suspend fun play(id: String) {
        val p = player() ?: return
        val listId = id.substringBeforeLast('#')
        val at = id.substringAfterLast('#').toIntOrNull() ?: 0
        val tracks = lists[listId] ?: runCatching { tracksOf(p, listId) }.getOrNull()?.also { lists[listId] = it } ?: return
        if (tracks.isEmpty()) return
        val source = if (listId.startsWith(PLAYLIST)) QueueSource("playlist", listId.removePrefix(PLAYLIST), titles[listId].orEmpty()) else null
        p.play(tracks, at.coerceIn(0, tracks.lastIndex), source)
    }

    /** "Play … on Kimono": the best match and songs like it; nothing named picks up where you left off. */
    suspend fun playSearch(query: String) {
        val p = player() ?: return
        if (query.isBlank()) { p.playWhereLeft(); return }
        val found = runCatching { p.music.search(query).tracks }.getOrNull().orEmpty()
        found.firstOrNull()?.let { p.playWithRadio(it) } ?: p.say("Nothing found for “$query”")
    }

    companion object {
        const val ROOT = "root"
        const val LIKED = "liked"
        const val PLAYLISTS = "playlists"
        const val PLAYLIST = "playlist/"
        const val RECENT = "recent"
        const val DOWNLOADS = "downloads"
    }
}
