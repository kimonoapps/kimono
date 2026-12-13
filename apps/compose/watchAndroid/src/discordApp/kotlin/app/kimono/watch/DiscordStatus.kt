package app.kimono.watch

import android.content.Context
import app.kimono.discord.Discord
import app.kimono.discord.DiscordActivity
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/* "Watching …" on your Discord profile (the link itself is the :discord module's, shared with Music). A pause clears it. */
class AndroidWatchDiscord(context: Context) : WatchDiscord {
    private val prefs = context.getSharedPreferences("watch-discord", Context.MODE_PRIVATE)
    private val _on = MutableStateFlow(prefs.getBoolean(KEY, false))
    override val on: StateFlow<Boolean> = _on
    private val discord = Discord(context)
    val installed: Boolean get() = discord.installed

    override fun turn(on: Boolean) {
        _on.value = on
        prefs.edit().putBoolean(KEY, on).apply()
        if (!on) discord.stop()
    }

    override fun show(now: NowWatching?) {
        if (!_on.value) return
        if (now == null || !now.playing) { discord.show(null); return }
        val start = System.currentTimeMillis() - (now.position * 1000).toLong()
        /* Posters come from the Kimono server's public image address, which Discord can fetch. */
        discord.show(DiscordActivity("Kimono Watch", type = 3, details = now.title, state = now.detail, start = start,
            end = if (now.duration > 0) start + (now.duration * 1000).toLong() else null, image = now.art, imageText = now.title, badge = "watch", badgeText = "Kimono Watch"))
    }

    private companion object { const val KEY = "on" }
}

/** Discord status where the Discord app is on this phone (a build without Discord's Social SDK). */
fun makeWatchDiscord(context: Context, keeper: app.kimono.watch.data.Keeper): WatchDiscord? = AndroidWatchDiscord(context).takeIf { it.installed }

fun attachWatchDiscord(activity: android.app.Activity) {}
