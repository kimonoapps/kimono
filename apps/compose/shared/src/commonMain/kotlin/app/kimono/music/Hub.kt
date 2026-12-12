package app.kimono.music

import app.kimono.data.Music
import app.kimono.data.Platform
import app.kimono.data.Session
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob

/**
 * 音 The one Music player of the app, as long as it runs: the screens show it, and the car
 * (Android Auto) plays through it with the app's screens closed. A new sign-in brings a new one.
 */
object MusicHub {
    private var made: Pair<Session, MusicPlayer>? = null

    fun playerFor(session: Session, platform: Platform): MusicPlayer {
        made?.let { (s, p) -> if (s === session) return p else p.stop() }
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
        val music = Music(session)
        val player = MusicPlayer(music, platform, MusicDownloads(music, platform, scope), scope)
        made = session to player
        return player
    }

    /** The player, if the app has made one yet. */
    val player: MusicPlayer? get() = made?.second
}
