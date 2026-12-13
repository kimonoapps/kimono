package app.kimono.android

import android.content.Context
import app.kimono.discord.Discord
import app.kimono.discord.DiscordActivity
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

/* 音 "Listening to …" on your Discord profile (the link itself is the :discord module's, shared with Watch). A pause clears it. */
class AndroidDiscordStatus(context: Context) : app.kimono.music.DiscordStatus {
    private val prefs = context.getSharedPreferences("kimono.music", Context.MODE_PRIVATE)
    private val _on = MutableStateFlow(prefs.getBoolean(KEY, false))
    override val on: StateFlow<Boolean> = _on
    private val discord = Discord(context)
    val installed: Boolean get() = discord.installed

    override fun turn(on: Boolean) {
        _on.value = on
        prefs.edit().putBoolean(KEY, on).apply()
        if (!on) discord.stop()
    }

    /** What's playing now, from the player: null or not playing clears the status. */
    override fun update(title: String?, artist: String?, album: String?, cover: String?, playing: Boolean, positionSec: Double, durationSec: Double) {
        if (!_on.value) return
        if (title == null || !playing) { discord.show(null); return }
        val start = System.currentTimeMillis() - (positionSec * 1000).toLong()
        /* Music's covers are public addresses (Deezer's), so Discord can show them as they are. */
        discord.show(DiscordActivity("Kimono Music", type = 2, details = title, state = artist, start = start,
            end = if (durationSec > 0) start + (durationSec * 1000).toLong() else null, image = cover, imageText = album, badge = "music", badgeText = "Kimono Music"))
    }

    private companion object { const val KEY = "discord" }
}

/** This build has no Discord SDK: the status only goes through the Discord app, where it's on the phone. */
fun makeDiscord(context: Context, platform: app.kimono.data.Platform): app.kimono.music.DiscordStatus? = AndroidDiscordStatus(context).takeIf { it.installed }

fun attachDiscord(activity: android.app.Activity) {}
