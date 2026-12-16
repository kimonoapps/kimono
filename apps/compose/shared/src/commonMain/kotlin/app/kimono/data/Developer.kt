package app.kimono.data

import kotlinx.coroutines.flow.MutableStateFlow

/**
 * Developer mode, as the account has it (lib/developer.ts on the Portal): one switch in Settings for the
 * technical side of every app. Off, Kimono AI shows its thought process as Claude does; on, each tool call
 * in full too. Set whenever the profile is read, and at once when Settings flips it.
 */
object DeveloperMode {
    val on = MutableStateFlow(false)
    const val PATH = "/api/v1/me/developer"
}
