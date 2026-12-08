package app.kimono.watch.desktop

import com.sun.jna.Callback
import com.sun.jna.Library
import com.sun.jna.Native
import com.sun.jna.Pointer
import com.sun.jna.ptr.IntByReference
import com.sun.jna.ptr.PointerByReference

/*
 * The two system libraries the desktop app leans on, through JNA: libmpv
 * (pacman's mpv, Homebrew's on a Mac) and SDL3 for controllers. Each is
 * looked for by its usual names; missing, the app still opens (no player, or
 * no controllers) and says so.
 */

private val searchDirs = listOf("/usr/lib", "/usr/lib64", "/usr/local/lib", "/opt/homebrew/lib")

internal fun <T : Library> loadFirst(type: Class<T>, vararg names: String): T? {
    val existing = System.getProperty("jna.library.path").orEmpty()
    System.setProperty("jna.library.path", (listOf(existing) + searchDirs).filter { it.isNotBlank() }.joinToString(java.io.File.pathSeparator))
    for (name in names) runCatching { return Native.load(name, type) }
    return null
}

@Suppress("FunctionName")
internal interface Mpv : Library {
    fun mpv_create(): Pointer?
    fun mpv_initialize(ctx: Pointer): Int
    fun mpv_terminate_destroy(ctx: Pointer)
    fun mpv_set_option_string(ctx: Pointer, name: String, value: String): Int
    fun mpv_set_property_string(ctx: Pointer, name: String, value: String): Int
    fun mpv_get_property_string(ctx: Pointer, name: String): Pointer?
    fun mpv_free(data: Pointer)
    fun mpv_command(ctx: Pointer, args: Array<String?>): Int
    fun mpv_command_async(ctx: Pointer, reply: Long, args: Array<String?>): Int
    fun mpv_wait_event(ctx: Pointer, timeout: Double): Pointer
    fun mpv_wakeup(ctx: Pointer)
    fun mpv_render_context_create(res: PointerByReference, ctx: Pointer, params: Pointer): Int
    fun mpv_render_context_render(rctx: Pointer, params: Pointer): Int
    fun mpv_render_context_set_update_callback(rctx: Pointer, callback: Update?, data: Pointer?)
    fun mpv_render_context_update(rctx: Pointer): Long
    fun mpv_render_context_free(rctx: Pointer)

    fun interface Update : Callback { fun invoke(data: Pointer?) }

    companion object {
        val lib: Mpv? by lazy {
            /* mpv reads numbers in the C locale only; the JVM set the user's. */
            runCatching {
                val libc = Native.load(if (com.sun.jna.Platform.isMac()) "c" else "c", LibC::class.java)
                libc.setlocale(if (com.sun.jna.Platform.isMac()) 4 else 1, "C")
            }
            loadFirst(Mpv::class.java, "mpv", "libmpv.so.2", "libmpv.so.1", "libmpv.2.dylib")
        }

        const val EVENT_SHUTDOWN = 1
        const val EVENT_END_FILE = 7
        const val EVENT_FILE_LOADED = 8
        const val EVENT_VIDEO_RECONFIG = 17
        const val EVENT_PLAYBACK_RESTART = 21

        const val RENDER_API_TYPE = 1
        const val RENDER_SW_SIZE = 17
        const val RENDER_SW_FORMAT = 18
        const val RENDER_SW_STRIDE = 19
        const val RENDER_SW_POINTER = 20
        const val RENDER_UPDATE_FRAME = 1L
    }
}

internal interface LibC : Library {
    fun setlocale(category: Int, locale: String): Pointer?
}

@Suppress("FunctionName")
internal interface Sdl : Library {
    fun SDL_SetHint(name: String, value: String): Byte
    fun SDL_Init(flags: Int): Byte
    fun SDL_GetError(): String?
    fun SDL_PumpEvents()
    fun SDL_UpdateGamepads()
    fun SDL_GetGamepads(count: IntByReference): Pointer?
    fun SDL_OpenGamepad(id: Int): Pointer?
    fun SDL_CloseGamepad(pad: Pointer)
    fun SDL_GamepadConnected(pad: Pointer): Byte
    fun SDL_GetGamepadButton(pad: Pointer, button: Int): Byte
    fun SDL_GetGamepadAxis(pad: Pointer, axis: Int): Short
    fun SDL_GetGamepadName(pad: Pointer): String?
    fun SDL_RumbleGamepad(pad: Pointer, low: Short, high: Short, ms: Int): Byte
    fun SDL_free(mem: Pointer)

    companion object {
        val lib: Sdl? by lazy { loadFirst(Sdl::class.java, "SDL3", "libSDL3.so.0", "libSDL3.0.dylib") }
        const val INIT_GAMEPAD = 0x00002000
    }
}
