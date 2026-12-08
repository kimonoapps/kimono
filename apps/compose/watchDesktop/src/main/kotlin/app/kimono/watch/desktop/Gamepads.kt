package app.kimono.watch.desktop

import com.sun.jna.Pointer
import com.sun.jna.ptr.IntByReference
import javax.swing.SwingUtilities

/** What a controller asks for, as a TV remote would. */
internal enum class PadKey { Up, Down, Left, Right, Select, Back, PlayPause }

/**
 * Controllers through SDL3's gamepad API, so Xbox, PlayStation, Switch and
 * Steam pads all read the same: the D-pad or left stick moves focus (held,
 * it repeats, faster after a moment), A or Start selects (held, it's a long
 * press), B or Back goes back, X plays and pauses. Read on its own thread at
 * 120 Hz; [onKey] is
 * called on the UI thread with [down] true then false, as a key would.
 */
internal class Gamepads(private val onKey: (PadKey, down: Boolean) -> Unit) {
    private val sdl = Sdl.lib
    private val pads = mutableMapOf<Int, Pointer>()
    @Volatile private var running = false
    /** The controllers on now, by name, for Settings → About and the window's title. */
    @Volatile var connected: List<String> = emptyList(); private set

    val available get() = sdl != null

    fun start() {
        val sdl = sdl ?: return
        if (running) return
        running = true
        Thread({
            sdl.SDL_SetHint("SDL_NO_SIGNAL_HANDLERS", "1")
            sdl.SDL_SetHint("SDL_JOYSTICK_ALLOW_BACKGROUND_EVENTS", "1")
            if (sdl.SDL_Init(Sdl.INIT_GAMEPAD).toInt() == 0) { System.err.println("Controllers: SDL didn't start (${sdl.SDL_GetError()})"); running = false; return@Thread }
            loop(sdl)
        }, "gamepads").apply { isDaemon = true }.start()
    }

    fun stop() { running = false }

    private fun loop(sdl: Sdl) {
        val held = mutableMapOf<PadKey, Long>()
        val repeatAt = mutableMapOf<PadKey, Long>()
        var scanned = 0L
        while (running) {
            val now = System.currentTimeMillis()
            sdl.SDL_PumpEvents()
            if (now - scanned > 1000) { scanned = now; scan(sdl) }
            sdl.SDL_UpdateGamepads()
            val pressed = mutableSetOf<PadKey>()
            for (pad in pads.values) {
                fun b(button: Int) = sdl.SDL_GetGamepadButton(pad, button).toInt() != 0
                fun axis(a: Int) = sdl.SDL_GetGamepadAxis(pad, a) / 32767f
                val x = axis(AXIS_LEFTX); val y = axis(AXIS_LEFTY)
                /* The stick counts past half way, along whichever axis it leans on more. */
                val stickX = kotlin.math.abs(x) > 0.5f && kotlin.math.abs(x) >= kotlin.math.abs(y)
                val stickY = kotlin.math.abs(y) > 0.5f && kotlin.math.abs(y) > kotlin.math.abs(x)
                if (b(DPAD_UP) || (stickY && y < 0)) pressed += PadKey.Up
                if (b(DPAD_DOWN) || (stickY && y > 0)) pressed += PadKey.Down
                if (b(DPAD_LEFT) || (stickX && x < 0)) pressed += PadKey.Left
                if (b(DPAD_RIGHT) || (stickX && x > 0)) pressed += PadKey.Right
                if (b(SOUTH) || b(START)) pressed += PadKey.Select
                if (b(EAST) || b(BACK)) pressed += PadKey.Back
                if (b(WEST)) pressed += PadKey.PlayPause
            }
            for (key in pressed) {
                if (key !in held) {
                    held[key] = now
                    repeatAt[key] = now + 380
                    emit(key, true)
                } else if (key in directions && now >= (repeatAt[key] ?: Long.MAX_VALUE)) {
                    /* Held: again and again, quicker the longer it's held. */
                    val gap = if (now - held.getValue(key) > 1600) 55L else 110L
                    repeatAt[key] = now + gap
                    emit(key, false); emit(key, true)
                }
            }
            for (key in held.keys - pressed) { held.remove(key); repeatAt.remove(key); emit(key, false) }
            Thread.sleep(8)
        }
        pads.values.forEach { sdl.SDL_CloseGamepad(it) }
        pads.clear()
    }

    private fun scan(sdl: Sdl) {
        val count = IntByReference()
        val list = sdl.SDL_GetGamepads(count)
        val ids = if (list == null) emptyList() else list.getIntArray(0, count.value).toList().also { sdl.SDL_free(list) }
        for (id in pads.keys - ids.toSet()) pads.remove(id)?.let { sdl.SDL_CloseGamepad(it) }
        for (id in ids) if (id !in pads) sdl.SDL_OpenGamepad(id)?.let { pads[id] = it }
        connected = pads.values.map { sdl.SDL_GetGamepadName(it) ?: "Controller" }
    }

    private fun emit(key: PadKey, down: Boolean) = SwingUtilities.invokeLater { onKey(key, down) }

    private companion object {
        val directions = setOf(PadKey.Up, PadKey.Down, PadKey.Left, PadKey.Right)
        const val SOUTH = 0; const val EAST = 1; const val WEST = 2
        const val BACK = 4; const val START = 6
        const val DPAD_UP = 11; const val DPAD_DOWN = 12; const val DPAD_LEFT = 13; const val DPAD_RIGHT = 14
        const val AXIS_LEFTX = 0; const val AXIS_LEFTY = 1
    }
}
