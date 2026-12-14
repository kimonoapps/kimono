package app.kimono.watch

import android.app.Activity
import android.content.Context
import app.kimono.discordsdk.AndroidDiscordSdk

/* "Watching …" on Discord through Discord's Social SDK: through the Discord app when it's on the phone, else a Discord sign-in. 64-bit phones only. */
fun makeWatchDiscord(context: Context, keeper: app.kimono.watch.data.Keeper): WatchDiscord? =
    AndroidDiscordSdk.load(context, WATCH_DISCORD_SCHEME)?.let { WatchDiscordPresence(it, keeper::read, keeper::keep) }

/** Discord's sign-in opens from whichever activity is in front. */
fun attachWatchDiscord(activity: Activity) = AndroidDiscordSdk.attach(activity)
