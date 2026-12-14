package app.kimono.discordsdk

import android.app.Activity
import android.content.Context
import android.content.Intent
import app.kimono.presence.DiscordSdk
import app.kimono.presence.DiscordTokens
import app.kimono.presence.discordExpiry
import com.discord.socialsdk.DiscordSocialSdkInit

/** kimono_discord_jni.c: Discord's Social SDK through Kimono's small C layer over it. */
internal object Native {
    fun interface Status { fun onStatus(status: Int) }
    fun interface Tokens { fun onTokens(ok: Boolean, access: String, refresh: String, expiresIn: Int, error: String) }

    @JvmStatic external fun start(app: Long, scheme: String?, listener: Status)
    @JvmStatic external fun run()
    @JvmStatic external fun signIn(listener: Tokens)
    @JvmStatic external fun refresh(token: String, listener: Tokens)
    @JvmStatic external fun connect(token: String)
    @JvmStatic external fun disconnect()
    @JvmStatic external fun show(type: Int, details: String, state: String?, start: Long, end: Long, large: String?, largeText: String?, small: String?, smallText: String?)
    @JvmStatic external fun clear()
}

/** Discord's Social SDK on this phone; null from [load] on a phone it doesn't come for (32-bit). */
class AndroidDiscordSdk private constructor(private val context: Context, private val scheme: String?) : DiscordSdk {
    override val discordApp: Boolean
        get() = PACKAGES.any { context.packageManager.resolveService(Intent(RPC).setPackage(it), 0) != null }

    override fun start(onStatus: (Int) -> Unit) = Native.start(KIMONO_APP_ID, scheme, Native.Status(onStatus))
    override fun run() = Native.run()
    override fun signIn(done: (DiscordTokens?, String) -> Unit) = Native.signIn(tokens(done))
    override fun refresh(refreshToken: String, done: (DiscordTokens?, String) -> Unit) = Native.refresh(refreshToken, tokens(done))
    override fun connect(accessToken: String) = Native.connect(accessToken)
    override fun disconnect() = Native.disconnect()
    override fun show(type: Int, details: String, state: String?, startMs: Long, endMs: Long, large: String?, largeText: String?, small: String?, smallText: String?) =
        Native.show(type, details, state, startMs, endMs, large, largeText, small, smallText)
    override fun clear() = Native.clear()

    private fun tokens(done: (DiscordTokens?, String) -> Unit) = Native.Tokens { ok, access, refresh, expiresIn, error ->
        done(if (ok) DiscordTokens(access, refresh, discordExpiry(expiresIn)) else null, error)
    }

    companion object {
        /** Kimono's application in Discord's developer portal. */
        const val KIMONO_APP_ID = 1580036008488214531L
        private const val RPC = "com.discord.socialsdk.rpc.IDiscordRpcService"
        private val PACKAGES = listOf("com.discord", "com.discord.phoenix")

        /**
         * [scheme] is where Discord's sign-in comes back to, the app's discordScheme manifest
         * placeholder; null for Discord's own discord-<app id>.
         */
        fun load(context: Context, scheme: String? = null): AndroidDiscordSdk? = runCatching {
            System.loadLibrary("discord_partner_sdk")
            System.loadLibrary("kimono_discord")
            /* Its first touch hands the SDK this app's context. */
            DiscordSocialSdkInit.getApplicationContext()
            AndroidDiscordSdk(context.applicationContext, scheme)
        }.getOrNull()

        /** The activity Discord's sign-in opens from; set it as each one comes to the front. */
        fun attach(activity: Activity) {
            runCatching { DiscordSocialSdkInit.setEngineActivity(activity) }
        }
    }
}
