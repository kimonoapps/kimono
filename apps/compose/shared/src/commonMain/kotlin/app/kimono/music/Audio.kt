package app.kimono.music

/**
 * 音 The phone's own audio player, as Music drives it: one song at a time,
 * playing on with the screen off, shown in the system's media controls (the
 * lock screen, the notification, Control Center, headphones and car). Android
 * implements it with MediaPlayer and a media session, the iPhone with
 * AVPlayer and Now Playing.
 */
interface MusicAudio {
    /** Loads [url] (with [headers]; a local file needs none) and starts at [at] seconds, playing or not. */
    fun load(url: String, headers: Map<String, String>, at: Double, play: Boolean, info: NowPlayingInfo)
    fun play()
    fun pause()
    fun seek(seconds: Double)
    /** Playback speed, for keeping to a listen party's timeline (within ±5%). */
    fun setRate(rate: Float)
    /** Stops and lets go of the song and the system's controls. */
    fun stop()
    /** Seconds into the song now. */
    val position: Double
    /** How long the song is, once known; 0 before. */
    val duration: Double
    val isPlaying: Boolean
    /** Whether it has enough to play from (loaded far enough to start). */
    val isReady: Boolean
    /** What the system's controls show: called when the song, its art, or playing changes. */
    fun show(info: NowPlayingInfo)
    var events: MusicAudioEvents?

    /** Even volume: how loud the song playing comes out, from 0 to 1 (a loud master is turned down). */
    fun setGain(gain: Float) {}
    /**
     * Gets the next song ready to follow this one with no gap, at its own [gain]. When this one
     * ends it starts by itself and [MusicAudioEvents.movedOn] says so with [id], instead of
     * [MusicAudioEvents.ended]. Replaces any song readied before; [load] lets it go.
     */
    fun queueNext(id: String, url: String, headers: Map<String, String>, info: NowPlayingInfo, gain: Float) {}
    /** Lets the readied next song go (the queue changed). */
    fun clearNext() {}
}

class NowPlayingInfo(val title: String, val artist: String, val album: String, val artwork: String?, val duration: Double, val canSkip: Boolean = true)

interface MusicAudioEvents {
    /** Playing, paused or waiting for audio. */
    fun changed(playing: Boolean, buffering: Boolean)
    fun ready()
    fun ended()
    fun failed()
    /** From the system's controls: "play", "pause", "toggle", "next", "prev", "seek" (with [value] seconds). */
    fun remote(command: String, value: Double)
    /** The song readied with [MusicAudio.queueNext] as [id] took over from the last with no gap, and plays. */
    fun movedOn(id: String) {}
}

/**
 * Your Discord status showing the song you're playing ("Listening to …"): through the Discord app
 * on this phone, or with a Discord sign-in where Discord's SDK is in the build ([DiscordPresence]).
 * Off until you turn it on.
 */
interface DiscordStatus {
    val on: kotlinx.coroutines.flow.StateFlow<Boolean>
    /** Turning it on signs in first where that's needed. */
    fun turn(on: Boolean)
    /** Signed in with Discord; null where there's no sign-in, only the Discord app. */
    val signedIn: kotlinx.coroutines.flow.StateFlow<Boolean?> get() = kotlinx.coroutines.flow.MutableStateFlow(null)
    /** Discord's sign-in is open. */
    val busy: kotlinx.coroutines.flow.StateFlow<Boolean> get() = kotlinx.coroutines.flow.MutableStateFlow(false)
    fun signIn() {}
    fun signOut() {}
    /** What's playing now; null or not playing clears the status. */
    fun update(title: String?, artist: String?, album: String?, cover: String?, playing: Boolean, positionSec: Double, durationSec: Double) {}
}
