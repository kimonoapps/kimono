package app.kimono.music

import app.kimono.presence.DiscordSdk
import app.kimono.presence.DiscordSession
import app.kimono.presence.DiscordShow
import kotlin.time.Clock

/** "Listening to …" on your Discord profile, through Discord's Social SDK (the :discordPresence module, shared with Kimono Watch). */
class DiscordPresence(sdk: DiscordSdk, read: suspend (String) -> String?, keep: suspend (String, String?) -> Unit) : DiscordStatus {
    private val session = DiscordSession(sdk, read, keep)
    override val on = session.on
    override val signedIn = session.signedIn
    override val busy = session.busy
    override fun turn(on: Boolean) = session.turn(on)
    override fun signIn() = session.signIn()
    override fun signOut() = session.signOut()

    override fun update(title: String?, artist: String?, album: String?, cover: String?, playing: Boolean, positionSec: Double, durationSec: Double) =
        session.show(if (title == null || !playing) null else {
            val start = Clock.System.now().toEpochMilliseconds() - (positionSec * 1000).toLong()
            /* Song and artist only, like Spotify's card: Discord prints the album as a third line, often the song's name again. */
            DiscordShow(2, title, artist, start, if (durationSec > 0) start + (durationSec * 1000).toLong() else 0, cover, null, "music", "Kimono Music")
        })
}
