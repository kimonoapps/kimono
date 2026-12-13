package app.kimono.android

import android.content.Context
import app.kimono.discordsdk.AndroidDiscordSdk
import app.kimono.music.DiscordPresence

/* 音 Your Discord status through Discord's Social SDK: through the Discord app when it's on the phone, else with a Discord sign-in. 64-bit phones only. */
fun makeDiscord(context: Context, platform: app.kimono.data.Platform): app.kimono.music.DiscordStatus? =
    AndroidDiscordSdk.load(context)?.let { DiscordPresence(it, platform::readKept, platform::keep) }

fun attachDiscord(activity: android.app.Activity) = AndroidDiscordSdk.attach(activity)
