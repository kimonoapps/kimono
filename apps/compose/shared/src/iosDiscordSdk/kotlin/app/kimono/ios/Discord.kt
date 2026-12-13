@file:OptIn(kotlinx.cinterop.ExperimentalForeignApi::class)

package app.kimono.ios

import app.kimono.discord.sdk.kd_clear
import app.kimono.discord.sdk.kd_connect
import app.kimono.discord.sdk.kd_disconnect
import app.kimono.discord.sdk.kd_refresh
import app.kimono.discord.sdk.kd_run
import app.kimono.discord.sdk.kd_show
import app.kimono.discord.sdk.kd_sign_in
import app.kimono.discord.sdk.kd_start
import app.kimono.music.DiscordPresence
import app.kimono.music.DiscordSdk
import app.kimono.music.DiscordTokens
import app.kimono.music.discordExpiry
import kotlinx.cinterop.StableRef
import kotlinx.cinterop.asStableRef
import kotlinx.cinterop.staticCFunction
import kotlinx.cinterop.toKString

/* Your Discord status on the iPhone: Discord's Social SDK, signed in with Discord (there's no other way on iOS). */
internal fun makeIosDiscord(platform: app.kimono.data.Platform): app.kimono.music.DiscordStatus? =
    DiscordPresence(IosDiscordSdk, platform::readKept, platform::keep)

private typealias TokensDone = (DiscordTokens?, String) -> Unit

/** kimono_discord.h, called on the main thread; its callbacks come back from kd_run, on it too. */
private object IosDiscordSdk : DiscordSdk {
    /** Kimono's application in Discord's developer portal. */
    private const val KIMONO_APP_ID = 1580036008488214531uL
    private var statusRef: StableRef<(Int) -> Unit>? = null

    override val discordApp = false

    override fun start(onStatus: (Int) -> Unit) {
        statusRef?.dispose()
        val ref = StableRef.create(onStatus).also { statusRef = it }
        kd_start(KIMONO_APP_ID, staticCFunction { status, user -> user!!.asStableRef<(Int) -> Unit>().get()(status) }, ref.asCPointer())
    }

    override fun run() = kd_run()

    private val onTokens = staticCFunction { ok: Int, access: kotlinx.cinterop.CPointer<kotlinx.cinterop.ByteVar>?, refresh: kotlinx.cinterop.CPointer<kotlinx.cinterop.ByteVar>?,
                                             expiresIn: Int, error: kotlinx.cinterop.CPointer<kotlinx.cinterop.ByteVar>?, user: kotlinx.cinterop.COpaquePointer? ->
        val ref = user!!.asStableRef<TokensDone>()
        val done = ref.get()
        ref.dispose()
        done(if (ok == 1) DiscordTokens(access!!.toKString(), refresh!!.toKString(), discordExpiry(expiresIn)) else null, error?.toKString().orEmpty())
    }

    override fun signIn(done: TokensDone) = kd_sign_in(onTokens, StableRef.create(done).asCPointer())
    override fun refresh(refreshToken: String, done: TokensDone) = kd_refresh(refreshToken, onTokens, StableRef.create(done).asCPointer())
    override fun connect(accessToken: String) = kd_connect(accessToken)
    override fun disconnect() = kd_disconnect()
    override fun show(type: Int, details: String, state: String?, startMs: Long, endMs: Long, large: String?, largeText: String?, small: String?, smallText: String?) =
        kd_show(type, details, state, startMs, endMs, large, largeText, small, smallText)
    override fun clear() = kd_clear()
}
