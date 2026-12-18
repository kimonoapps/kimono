package app.kimono.watch.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import app.kimono.watch.LocalWatch
import app.kimono.watch.data.sendDebugReport
import kotlinx.coroutines.launch

/**
 * "Send debug info", in developer mode only: one tap sends what Watch knows about why it won't load
 * to the server's admins. [where] names the screen it was sent from; [path]
 * is the request that screen waits on, reported as the failure when it failed.
 */
@Composable
fun SendDebugInfo(where: String, modifier: Modifier = Modifier, server: String? = null, path: String? = null, copy: String? = null) {
    val watch = LocalWatch.current
    val scope = rememberCoroutineScope()
    /* Only in developer mode (Settings on Kimono): for everyone else it's machinery. */
    var developer by remember { mutableStateOf(false) }
    androidx.compose.runtime.LaunchedEffect(watch.accounts) { developer = watch.api.developer() }
    var state by remember { mutableStateOf(0) } /* 0 ready, 1 sending, 2 sent */
    if (!developer) return
    PaperButton(when (state) { 1 -> "Sending…"; 2 -> "Sent"; else -> "Send debug info" }, null, onClick = {
        if (state != 0) return@PaperButton
        state = 1
        scope.launch {
            /* From the player: what this device decodes and the copy that wouldn't play. */
            val playback = if (!where.startsWith("player")) null else runCatching { watch.api.device() }.getOrNull()?.let { d ->
                app.kimono.watch.data.Playback(
                    player = if (d.client == "ios") "AVPlayer" else "Media3 ExoPlayer",
                    decodes = buildList {
                        add(d.codecs.joinToString(", ") + " up to ${d.maxHeight}p")
                        if (d.tenBit == false) add("no 10-bit")
                        if (d.hi10p == true) add("Hi10P")
                        if (d.hdr.isNotEmpty()) add("HDR " + d.hdr.joinToString(", "))
                        if (d.passthrough.isNotEmpty()) add("passthrough " + d.passthrough.joinToString(", "))
                    }.joinToString(" · "),
                    copy = copy.orEmpty(),
                )
            }
            val ok = sendDebugReport(watch.accounts, watch.about, watch.version, where, server, path, playback)
            state = if (ok) 2 else 0
            if (!ok) watch.toasts.show("Couldn't send. Try again.")
        }
    }, modifier = modifier, tonal = true, height = 36.dp)
}

/** True once [seconds] have passed since this first showed (or [key] last changed): loading that has gone on too long. */
@Composable
fun stuckAfter(seconds: Int, key: Any? = Unit): Boolean {
    var stuck by remember(key) { mutableStateOf(false) }
    androidx.compose.runtime.LaunchedEffect(key) { kotlinx.coroutines.delay(seconds * 1000L); stuck = true }
    return stuck
}
