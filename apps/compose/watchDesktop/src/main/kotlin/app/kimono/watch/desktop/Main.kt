package app.kimono.watch.desktop

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.foundation.layout.size
import androidx.compose.ui.Alignment
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.Modifier
import androidx.compose.ui.awt.ComposeWindow
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.isAltPressed
import androidx.compose.ui.input.key.type
import androidx.compose.ui.res.loadImageBitmap
import androidx.compose.ui.graphics.painter.BitmapPainter
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Window
import androidx.compose.ui.window.WindowPlacement
import androidx.compose.ui.window.application
import androidx.compose.ui.window.rememberWindowState
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import app.kimono.watch.LocalWatch
import app.kimono.watch.PlayerLauncher
import app.kimono.watch.WatchRoot
import app.kimono.watch.WatchServices
import app.kimono.watch.data.Accounts
import app.kimono.watch.data.WatchApi
import app.kimono.watch.ink.InkLoader
import app.kimono.watch.model.Device
import app.kimono.watch.model.WatchProblem
import app.kimono.watch.player.PlayerScreen
import app.kimono.watch.theme.Night
import app.kimono.watch.theme.WatchTheme
import app.kimono.watch.tv.WatchTvShell
import app.kimono.watch.ui.PlayerViewModel
import app.kimono.watch.ui.TogetherViewModel
import app.kimono.watch.ui.Toasts
import io.ktor.client.HttpClient
import io.ktor.client.engine.okhttp.OkHttp
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import java.awt.AWTEvent
import java.awt.Desktop
import java.awt.GraphicsEnvironment
import java.awt.KeyboardFocusManager
import java.awt.Toolkit
import java.awt.event.KeyEvent
import java.awt.event.MouseEvent
import java.net.URI

/*
 * Kimono Watch on a desktop: the shared app in a window. With the mouse and
 * keyboard it's the wide phone layout (as on an iPad); the moment a
 * controller is used it becomes the TV app, full screen, driven by focus
 * exactly as on Android TV. Clicking the mouse again brings the window back.
 */

/** What to play: a title (from where Resume points, or an episode), a new party on it, or a party to join. */
internal data class PlayerStart(val titleId: String?, val season: Int?, val episode: Int?, val together: Boolean = false, val at: Double = 0.0, val party: String? = null)

/** What this desktop plays: mpv decodes everything in software the GPU can't, at the screen's height. */
private fun device(): Device {
    val height = runCatching { GraphicsEnvironment.getLocalGraphicsEnvironment().screenDevices.maxOf { it.displayMode.height } }.getOrDefault(1080)
    /* The server's big-screen rules suit a desktop (up to 4K, any codec): it asks as a TV does. */
    return Device(client = "android-tv", maxHeight = height.coerceIn(720, 2160), codecs = listOf("h264", "hevc", "av1"), hi10p = true)
}

private object App {
    val toasts = Toasts()
    val accounts = Accounts(FileKeeper(), HttpClient(OkHttp) { engine { config { readTimeout(40, java.util.concurrent.TimeUnit.SECONDS) } } })
    private val screen by lazy { device() }
    val api = WatchApi(accounts, { screen }) { deviceId }
    val downloads = DesktopDownloads(api, toasts)
    val session = mutableStateOf<PlayerSession?>(null)
    val services = WatchServices(accounts, api, toasts, downloads, tv = false, preview = DesktopPreview(api) { session.value != null }, deviceId = deviceId,
        cellular = false, openUrl = { url -> runCatching { Desktop.getDesktop().browse(URI(url)) }.onFailure { runCatching { ProcessBuilder("xdg-open", url).start() } } },
        version = System.getProperty("kimono.version").orEmpty(),
        qr = { text ->
            runCatching {
                val matrix = com.google.zxing.qrcode.QRCodeWriter().encode(text, com.google.zxing.BarcodeFormat.QR_CODE, 0, 0, mapOf(com.google.zxing.EncodeHintType.MARGIN to 0))
                List(matrix.height) { y -> BooleanArray(matrix.width) { x -> matrix.get(x, y) } }
            }.getOrNull()
        }, discord = DesktopDiscord()).also { downloads.prefs = it.prefs }

    fun open(start: PlayerStart) {
        session.value?.close()
        if (!MpvPlayer.available) { toasts.show("Install mpv to play here."); return }
        session.value = runCatching { PlayerSession(services, start) }.getOrElse { toasts.show("The player didn't start."); null }
    }

    val launcher = object : PlayerLauncher {
        override fun play(titleId: String, season: Int?, episode: Int?) = open(PlayerStart(titleId, season, episode))
        override fun together(titleId: String, season: Int?, episode: Int?, at: Double) = open(PlayerStart(titleId, season, episode, together = true, at = at))
        override fun join(partyId: String) = open(PlayerStart(null, null, null, party = partyId))
    }
}

/** kimono-watch://connect?server=… (the Portal's "Get the app"), given on the command line by the desktop's link handler. */
private fun connectServer(args: Array<String>): String? {
    val uri = args.firstOrNull { it.startsWith("kimono-watch://") }?.let { runCatching { URI(it) }.getOrNull() } ?: return null
    if (uri.host != "connect") return null
    val server = uri.rawQuery?.split('&')?.firstOrNull { it.startsWith("server=") }?.substringAfter('=')?.let { java.net.URLDecoder.decode(it, "UTF-8") }?.trim()?.trimEnd('/') ?: return null
    return if (server.startsWith("https://") || server.startsWith("http://")) server else "https://$server"
}

/** Started by Steam with its overlay: the overlay is drawn onto the frames the app presents, and only then. */
private val underSteam = System.getenv("SteamOverlayGameId") != null && System.getenv("LD_PRELOAD").orEmpty().contains("gameoverlayrenderer")

/**
 * Compose only presents a frame when something changed, so on a still page
 * Steam's overlay had nothing to draw itself onto and its menu never showed.
 * Under Steam a one-pixel mark is redrawn every frame, which keeps frames coming.
 */
@Composable
private fun SteamFrames() {
    var frame by remember { androidx.compose.runtime.mutableLongStateOf(0L) }
    LaunchedEffect(Unit) { while (true) androidx.compose.runtime.withFrameNanos { frame = it } }
    androidx.compose.foundation.Canvas(Modifier.size(1.dp)) { frame; drawRect(Color.Transparent) }
}

private val padKeys = setOf(Key.DirectionUp, Key.DirectionDown, Key.DirectionLeft, Key.DirectionRight, Key.Enter, Key.Escape)

@OptIn(ExperimentalComposeUiApi::class)
fun main(args: Array<String>) {
    System.setProperty("skiko.renderApi", System.getProperty("skiko.renderApi") ?: if (System.getProperty("os.name").startsWith("Mac")) "METAL" else "OPENGL")
    val connect = connectServer(args)
    val resumed = mutableIntStateOf(0)
    var lastPad = 0L
    var window: ComposeWindow? = null
    var placementBefore = WindowPlacement.Floating
    /* Whether anything in the window holds focus, and the way to hand it out when nothing does. */
    var focusInside = false
    var focusManager: androidx.compose.ui.focus.FocusManager? = null

    /* A controller's press becomes the key a TV remote sends, aimed wherever focus is. */
    fun send(key: PadKey, down: Boolean) {
        val target = KeyboardFocusManager.getCurrentKeyboardFocusManager().focusOwner ?: window?.mostRecentFocusOwner ?: return
        val code = when (key) {
            PadKey.Up -> KeyEvent.VK_UP; PadKey.Down -> KeyEvent.VK_DOWN; PadKey.Left -> KeyEvent.VK_LEFT; PadKey.Right -> KeyEvent.VK_RIGHT
            PadKey.Select -> KeyEvent.VK_ENTER; PadKey.Back -> KeyEvent.VK_ESCAPE; PadKey.PlayPause -> KeyEvent.VK_SPACE
        }
        val char = when (key) { PadKey.Select -> '\n'; PadKey.Back -> 27.toChar(); PadKey.PlayPause -> ' '; else -> KeyEvent.CHAR_UNDEFINED }
        target.dispatchEvent(KeyEvent(target, if (down) KeyEvent.KEY_PRESSED else KeyEvent.KEY_RELEASED, System.currentTimeMillis(), 0, code, char, KeyEvent.KEY_LOCATION_STANDARD))
    }

    val pads = Gamepads { key, down ->
        val w = window ?: return@Gamepads
        if (!w.isFocused) return@Gamepads
        lastPad = System.currentTimeMillis()
        if (!App.services.tv) {
            /* Picked up a controller: the TV app, full screen. The first press only wakes it. */
            App.services.setTv(true)
            placementBefore = w.placement
            w.placement = WindowPlacement.Fullscreen
            return@Gamepads
        }
        send(key, down)
    }
    pads.start()
    if (!MpvPlayer.available) System.err.println("Kimono Watch: libmpv not found; install mpv to play.")
    if (!pads.available) System.err.println("Kimono Watch: SDL3 not found; install sdl3 for controllers.")
    /* --tv: open as the TV app, full screen (a couch PC, Steam's Big Picture). */
    app.kimono.watch.ui.Dpad.drives = { App.services.tv }
    val startTv = "--tv" in args
    if (startTv) App.services.setTv(true)

    /*
     * KIMONO_PAD_TEST=right,right,wait,select: presses fed through the controller's path a few seconds in (wait is a
     * second's pause), for trying it without one. KIMONO_PAD_TEST=@/some/file: presses read from that file as lines
     * are added to it, so each can be chosen after looking at what the last one did.
     */
    System.getenv("KIMONO_PAD_TEST")?.let { spec ->
        fun press(step: String) {
            val k = PadKey.entries.firstOrNull { it.name.equals(step.trim(), true) }
            if (k == null) { Thread.sleep(1000); return }
            javax.swing.SwingUtilities.invokeAndWait { send(k, true) }; Thread.sleep(80); javax.swing.SwingUtilities.invokeAndWait { send(k, false) }; Thread.sleep(400)
        }
        Thread {
            if (spec.startsWith("@")) {
                val file = java.io.File(spec.drop(1))
                var done = 0
                while (true) {
                    val lines = runCatching { file.readLines() }.getOrDefault(emptyList())
                    while (done < lines.size) lines[done++].split(',').filter { it.isNotBlank() }.forEach(::press)
                    Thread.sleep(150)
                }
            } else { Thread.sleep(4000); spec.split(',').forEach { press(it); Thread.sleep(300) } }
        }.apply { isDaemon = true }.start()
    }

    /* The mouse clicked, with the controller put down a while: back to the window. */
    Toolkit.getDefaultToolkit().addAWTEventListener({ e ->
        if (e.id == MouseEvent.MOUSE_PRESSED && App.services.tv && System.currentTimeMillis() - lastPad > 3000) {
            App.services.setTv(false)
            window?.let { if (it.placement == WindowPlacement.Fullscreen) it.placement = placementBefore }
        }
    }, AWTEvent.MOUSE_EVENT_MASK)

    application {
        val state = rememberWindowState(size = DpSize(1360.dp, 860.dp), placement = if (startTv) WindowPlacement.Fullscreen else WindowPlacement.Floating)
        val icon = remember { runCatching { Thread.currentThread().contextClassLoader.getResourceAsStream("kimono-watch.png")!!.use { BitmapPainter(loadImageBitmap(it)) } }.getOrNull() }
        Window(onCloseRequest = { App.session.value?.close(); pads.stop(); exitApplication() }, state = state, title = "Kimono Watch", icon = icon,
            onPreviewKeyEvent = { e ->
                /* F11 or Alt+Enter: full screen, or back. */
                if (e.type == KeyEventType.KeyDown && (e.key == Key.F11 || (e.key == Key.Enter && e.isAltPressed))) {
                    state.placement = if (state.placement == WindowPlacement.Fullscreen) WindowPlacement.Floating else WindowPlacement.Fullscreen
                    true
                } else false
            },
            onKeyEvent = { e ->
                /*
                 * A controller's press that nothing took: what had focus is gone (a row removed, a page changed, a menu just
                 * opened), so the press picks focus up again, in the menu or dialog on top if there is one, else in the page.
                 */
                if (App.services.tv && e.key in padKeys) {
                    val open = app.kimono.watch.ui.Dpad.layers.lastOrNull()
                    if (e.type == KeyEventType.KeyDown && (open != null || !focusInside)) (open ?: focusManager)?.moveFocus(FocusDirection.Next)
                    open != null || !focusInside
                } else false
            }) {
            window = this.window
            window?.minimumSize = java.awt.Dimension(900, 600)
            LaunchedEffect(state.isMinimized) { if (!state.isMinimized) resumed.intValue++ }
            WatchTheme {
                CompositionLocalProvider(LocalWatch provides App.services) {
                    val playing = App.session.value
                    val focus = LocalFocusManager.current
                    focusManager = focus
                    /* The D-pad (arrows, a controller) moves focus as on a TV, when nothing focused took the key itself. */
                    Box(Modifier.fillMaxSize().background(Night.bg).onFocusChanged { focusInside = it.hasFocus }.onKeyEvent { e ->
                        if (e.type != KeyEventType.KeyDown || !App.services.tv) return@onKeyEvent false
                        val direction = when (e.key) {
                            Key.DirectionUp -> FocusDirection.Up; Key.DirectionDown -> FocusDirection.Down
                            Key.DirectionLeft -> FocusDirection.Left; Key.DirectionRight -> FocusDirection.Right
                            else -> return@onKeyEvent false
                        }
                        focus.moveFocus(direction)
                        true
                    }) {
                        /* Underneath the player the app keeps its place, but takes no focus. */
                        Box(Modifier.fillMaxSize().graphicsLayer { alpha = if (playing == null) 1f else 0f }.focusProperties { canFocus = playing == null }) {
                            WatchRoot(App.services, resumed.intValue, connect, if (App.services.tv) WatchTvShell else null, App.launcher)
                        }
                        playing?.Show()
                        if (underSteam) SteamFrames()
                    }
                }
            }
        }
    }
}

/**
 * One time in the player, as Android's PlayerActivity and the iPhone's
 * session: starts or joins the party, holds the view models, and tells the
 * Portal where playback is when the player closes.
 */
internal class PlayerSession(private val services: WatchServices, private val start: PlayerStart) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private val store = ViewModelStore()
    private val player = MpvPlayer(preview = false)
    private val engine = DesktopEngine(player)
    private var vm: PlayerViewModel? = null
    private var together: TogetherViewModel? = null
    private var closed = false
    private val ready = MutableStateFlow(false)

    private inline fun <reified T : ViewModel> provide(crossinline create: () -> T): T = ViewModelProvider.create(store, object : ViewModelProvider.Factory {
        @Suppress("UNCHECKED_CAST") override fun <V : ViewModel> create(modelClass: kotlin.reflect.KClass<V>, extras: androidx.lifecycle.viewmodel.CreationExtras): V = create() as V
    })[T::class]

    init { scope.launch { begin() } }

    private suspend fun begin() {
        val api = services.api
        var titleId = start.titleId
        var season = start.season?.takeIf { it >= 0 }
        var episode = start.episode?.takeIf { it >= 0 }
        var party: String? = start.party
        try {
            if (start.party != null) {
                val now = api.party(start.party)
                titleId = now.state.timeline.titleId; season = now.state.timeline.season; episode = now.state.timeline.episode
            } else if (start.together && titleId != null) {
                val state = api.startParty(titleId, season ?: 0, episode ?: 0, start.at, services.deviceId)
                party = state.id; season = state.timeline.season; episode = state.timeline.episode
            }
        } catch (e: Exception) {
            services.toasts.show((e as? WatchProblem)?.message ?: "The party didn't start. Try again.")
            if (titleId == null || start.party != null) { close(); return }
            party = null
        }
        val id = titleId ?: return close()
        val me = services.accounts.active.value?.username.orEmpty()
        vm = provide { PlayerViewModel(api, services.toasts, id) { t, s, e -> services.downloads.offline(t, s, e) } }
        together = party?.let { p -> provide { TogetherViewModel(api, services.deviceId, p, me) } }
        vm?.start(season?.takeIf { it > 0 }, episode?.takeIf { it > 0 })
        ready.value = true
    }

    @Composable
    fun Show() {
        val on by ready.collectAsState()
        val v = vm
        if (!on || v == null) {
            val focus = remember { FocusRequester() }
            Box(Modifier.fillMaxSize().background(Color.Black).focusRequester(focus).focusProperties { canFocus = true }, contentAlignment = Alignment.Center) {
                InkLoader(size = 56.dp, color = Night.blush)
            }
            return
        }
        val party = together
        val ended by (party?.ended ?: MutableStateFlow(false)).collectAsState()
        LaunchedEffect(ended) { if (ended) { services.toasts.show("The party has ended."); close() } }
        PlayerScreen(v, engine, tv = services.tv, pip = false, onExit = { close() }, onRec = { id -> close(); App.open(PlayerStart(id, null, null)) }, party = party,
            onTogether = { s, e, at -> close(); App.open(PlayerStart(v.titleId, s, e, together = true, at = at)) },
            onJoinParty = { id -> close(); App.open(PlayerStart(null, null, null, party = id)) })
    }

    fun close() {
        if (closed) return
        closed = true
        if (player.duration > 0) vm?.leave(player.position, player.duration)
        together?.leave()
        player.dispose()
        store.clear()
        scope.cancel()
        if (App.session.value === this) App.session.value = null
    }
}
