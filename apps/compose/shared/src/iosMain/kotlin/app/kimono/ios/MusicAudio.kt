@file:OptIn(ExperimentalForeignApi::class)

package app.kimono.ios

import app.kimono.music.MusicAudio
import app.kimono.music.MusicAudioEvents
import app.kimono.music.NowPlayingInfo
import kotlinx.cinterop.ExperimentalForeignApi
import platform.AVFAudio.AVAudioSession
import platform.AVFAudio.AVAudioSessionCategoryPlayback
import platform.AVFoundation.AVQueuePlayer
import platform.AVFoundation.AVPlayerItem
import platform.AVFoundation.AVPlayerItemDidPlayToEndTimeNotification
import platform.AVFoundation.AVPlayerItemFailedToPlayToEndTimeNotification
import platform.AVFoundation.AVPlayerItemStatusFailed
import platform.AVFoundation.AVPlayerItemStatusReadyToPlay
import platform.AVFoundation.AVPlayerTimeControlStatusPlaying
import platform.AVFoundation.AVPlayerTimeControlStatusWaitingToPlayAtSpecifiedRate
import platform.AVFoundation.AVURLAsset
import platform.AVFoundation.currentItem
import platform.AVFoundation.currentTime
import platform.AVFoundation.duration
import platform.AVFoundation.pause
import platform.AVFoundation.play
import platform.AVFoundation.rate
import platform.AVFoundation.replaceCurrentItemWithPlayerItem
import platform.AVFoundation.seekToTime
import platform.AVFAudio.setActive
import platform.AVFoundation.setRate
import platform.AVFoundation.setVolume
import platform.AVFoundation.timeControlStatus
import platform.CoreMedia.CMTimeGetSeconds
import platform.CoreMedia.CMTimeMakeWithSeconds
import platform.Foundation.NSData
import platform.Foundation.NSNotificationCenter
import platform.Foundation.NSOperationQueue
import platform.Foundation.NSTimer
import platform.Foundation.NSURL
import platform.Foundation.dataWithContentsOfURL
import platform.MediaPlayer.MPChangePlaybackPositionCommandEvent
import platform.MediaPlayer.MPMediaItemArtwork
import platform.MediaPlayer.MPMediaItemPropertyAlbumTitle
import platform.MediaPlayer.MPMediaItemPropertyArtist
import platform.MediaPlayer.MPMediaItemPropertyArtwork
import platform.MediaPlayer.MPMediaItemPropertyPlaybackDuration
import platform.MediaPlayer.MPMediaItemPropertyTitle
import platform.MediaPlayer.MPNowPlayingInfoCenter
import platform.MediaPlayer.MPNowPlayingInfoPropertyElapsedPlaybackTime
import platform.MediaPlayer.MPNowPlayingInfoPropertyPlaybackRate
import platform.MediaPlayer.MPRemoteCommandCenter
import platform.MediaPlayer.MPRemoteCommandHandlerStatusSuccess
import platform.UIKit.UIApplication
import platform.UIKit.UIBackgroundTaskInvalid
import platform.UIKit.UIImage
import platform.darwin.DISPATCH_QUEUE_PRIORITY_DEFAULT
import platform.darwin.dispatch_async
import platform.darwin.dispatch_get_global_queue
import platform.darwin.dispatch_get_main_queue
import platform.darwin.NSObjectProtocol

/*
 * 音 Music on the iPhone: AVPlayer for the audio, the playback audio session
 * so it plays on locked and in the background, and Now Playing for the lock
 * screen, Control Center, AirPods and CarPlay's controls.
 */
class IosMusicAudio : MusicAudio {
    override var events: MusicAudioEvents? = null
    /* A queue player: the next song waits in it, readied, and starts the instant this one ends (no gap). */
    private val player = AVQueuePlayer()
    private var item: AVPlayerItem? = null
    private var nextItem: AVPlayerItem? = null
    private var nextId: String? = null
    private var nextInfo: NowPlayingInfo? = null
    private var nextGain = 1f
    /* Even volume: how loud the song playing comes out. */
    private var gain = 1f
    private var ready = false
    private var wantPlay = false
    private var startAt = 0.0
    private var rate = 1f
    private var info: NowPlayingInfo? = null
    private var art: MPMediaItemArtwork? = null
    private var artFor: String? = null
    private var observers = listOf<NSObjectProtocol>()
    private var timer: NSTimer? = null
    private var lastPlaying = false
    private var lastBuffering = false
    private var commandsSet = false
    /*
     * Some streams (HE-AAC signalled implicitly) report about twice their real length, though their clock
     * runs true. The clock is left alone; the song's own length stands in for the reported one, and the
     * song ends there instead of playing on into the silence AVPlayer thinks is still to come.
     */
    private var end = 0.0
    private var endedAt: AVPlayerItem? = null
    private fun raw(seconds: Double) = CMTimeMakeWithSeconds(seconds, 600)

    private fun session() {
        val s = AVAudioSession.sharedInstance()
        s.setCategory(AVAudioSessionCategoryPlayback, null)
        s.setActive(true, null)
        if (!commandsSet) {
            commandsSet = true
            val c = MPRemoteCommandCenter.sharedCommandCenter()
            c.playCommand.addTargetWithHandler { events?.remote("play", 0.0); MPRemoteCommandHandlerStatusSuccess }
            c.pauseCommand.addTargetWithHandler { events?.remote("pause", 0.0); MPRemoteCommandHandlerStatusSuccess }
            c.togglePlayPauseCommand.addTargetWithHandler { events?.remote("toggle", 0.0); MPRemoteCommandHandlerStatusSuccess }
            c.nextTrackCommand.addTargetWithHandler { events?.remote("next", 0.0); MPRemoteCommandHandlerStatusSuccess }
            c.previousTrackCommand.addTargetWithHandler { events?.remote("prev", 0.0); MPRemoteCommandHandlerStatusSuccess }
            c.changePlaybackPositionCommand.addTargetWithHandler { e -> (e as? MPChangePlaybackPositionCommandEvent)?.let { events?.remote("seek", it.positionTime) }; MPRemoteCommandHandlerStatusSuccess }
        }
    }

    override fun load(url: String, headers: Map<String, String>, at: Double, play: Boolean, info: NowPlayingInfo) {
        session()
        observers.forEach { NSNotificationCenter.defaultCenter.removeObserver(it) }
        val address = NSURL.URLWithString(url) ?: run { events?.failed(); return }
        val asset = AVURLAsset.URLAssetWithURL(address, mapOf<Any?, Any?>("AVURLAssetHTTPHeaderFieldsKey" to headers))
        val made = AVPlayerItem.playerItemWithAsset(asset)
        dropNext()
        item = made
        ready = false
        end = 0.0
        endedAt = null
        wantPlay = play
        startAt = at
        player.removeAllItems()
        player.insertItem(made, afterItem = null)
        player.setVolume(gain)
        observe(made)
        show(info)
        if (play) events?.changed(false, true)
        watch()
    }

    private fun observe(made: AVPlayerItem) {
        observers.forEach { NSNotificationCenter.defaultCenter.removeObserver(it) }
        val center = NSNotificationCenter.defaultCenter
        observers = listOf(
            center.addObserverForName(AVPlayerItemDidPlayToEndTimeNotification, made, NSOperationQueue.mainQueue) { _ -> if (item === made) { if (nextItem != null) handOver() else finish(made) } },
            center.addObserverForName(AVPlayerItemFailedToPlayToEndTimeNotification, made, NSOperationQueue.mainQueue) { _ -> if (item === made) events?.failed() },
        )
    }

    private fun dropNext() {
        nextItem?.let { player.removeItem(it) }
        nextItem = null; nextId = null; nextInfo = null
    }

    /** The song that ended has given way to the readied one, which plays on: it becomes the song. */
    private fun handOver() {
        val to = nextItem ?: return
        val id = nextId ?: return
        if (player.currentItem !== to) player.advanceToNextItem()
        nextItem = null; nextId = null
        item = to
        info = nextInfo ?: info
        nextInfo = null
        ready = to.status == AVPlayerItemStatusReadyToPlay
        val real = info?.duration ?: 0.0
        val got = CMTimeGetSeconds(to.duration)
        end = if (ready && real > 0 && got.isFinite() && got > real * 1.3) real else 0.0
        endedAt = null
        startAt = 0.0
        wantPlay = true
        gain = nextGain
        player.setVolume(gain)
        observe(to)
        if (ready && player.rate == 0f) player.play()
        info?.let { show(it) }
        events?.movedOn(id)
    }

    override fun setGain(gain: Float) {
        this.gain = gain.coerceIn(0f, 1f)
        player.setVolume(this.gain)
    }

    override fun queueNext(id: String, url: String, headers: Map<String, String>, info: NowPlayingInfo, gain: Float) {
        dropNext()
        val current = item ?: return
        val address = NSURL.URLWithString(url) ?: return
        val asset = AVURLAsset.URLAssetWithURL(address, mapOf<Any?, Any?>("AVURLAssetHTTPHeaderFieldsKey" to headers))
        val made = AVPlayerItem.playerItemWithAsset(asset)
        if (!player.canInsertItem(made, afterItem = current)) return
        player.insertItem(made, afterItem = current)
        nextItem = made; nextId = id; nextInfo = info; nextGain = gain.coerceIn(0f, 1f)
    }

    override fun clearNext() = dropNext()

    /* AVPlayer says how it is through KVO; a quarter-second look is simpler and plenty. */
    private fun watch() {
        if (timer != null) return
        timer = NSTimer.scheduledTimerWithTimeInterval(0.25, true) { _ ->
            val current = item ?: return@scheduledTimerWithTimeInterval
            if (!ready && current.status == AVPlayerItemStatusReadyToPlay) {
                ready = true
                val real = info?.duration ?: 0.0
                val got = CMTimeGetSeconds(current.duration)
                end = if (real > 0 && got.isFinite() && got > real * 1.3) real else 0.0
                if (startAt > 0.5) player.seekToTime(raw(startAt))
                events?.ready()
                if (wantPlay) play() else publish()
            }
            if (current.status == AVPlayerItemStatusFailed && item === current) { item = null; ready = false; events?.failed() }
            if (nextItem != null && player.currentItem === nextItem) { handOver(); return@scheduledTimerWithTimeInterval }
            if (ready && end > 0 && wantPlay && endedAt !== current && position >= end - 0.15) {
                if (nextItem != null) handOver() else { player.pause(); finish(current) }
                return@scheduledTimerWithTimeInterval
            }
            val playing = player.timeControlStatus == AVPlayerTimeControlStatusPlaying
            val buffering = wantPlay && (player.timeControlStatus == AVPlayerTimeControlStatusWaitingToPlayAtSpecifiedRate || !ready)
            if (playing != lastPlaying || buffering != lastBuffering) {
                lastPlaying = playing; lastBuffering = buffering
                events?.changed(playing || buffering, buffering)
                publish()
            }
        }
    }

    override fun play() {
        wantPlay = true
        if (!ready) { events?.changed(false, true); return }
        session()
        if (end > 0 && position >= end - 0.15) { player.seekToTime(raw(0.0)); endedAt = null }
        player.play()
        if (rate != 1f) player.setRate(rate)
        publish()
    }

    override fun pause() {
        wantPlay = false
        player.pause()
        events?.changed(false, false)
        publish()
    }

    override fun seek(seconds: Double) {
        if (!ready) { startAt = seconds; return }
        if (end > 0 && seconds < end - 0.5) endedAt = null
        player.seekToTime(raw(seconds))
        publish()
    }

    override fun setRate(rate: Float) {
        if (rate == this.rate) return
        this.rate = rate
        if (player.rate > 0f) player.setRate(rate)
    }

    /* iOS suspends an app soon after its audio goes quiet; a background task buys about half a minute, longer than a party ever waits for a song. */
    private var held = UIBackgroundTaskInvalid
    override fun hold(on: Boolean) {
        if (on == (held != UIBackgroundTaskInvalid)) return
        if (on) held = UIApplication.sharedApplication.beginBackgroundTaskWithExpirationHandler { letGo() } else letGo()
    }
    private fun letGo() {
        val task = held
        held = UIBackgroundTaskInvalid
        if (task != UIBackgroundTaskInvalid) UIApplication.sharedApplication.endBackgroundTask(task)
    }

    override fun stop() {
        letGo()
        player.pause()
        dropNext()
        player.removeAllItems()
        item = null; ready = false; wantPlay = false
        timer?.invalidate(); timer = null
        MPNowPlayingInfoCenter.defaultCenter().nowPlayingInfo = null
    }

    /* Once, whichever comes first: AVPlayer reaching the end it believes in, or the song's real end. */
    private fun finish(which: AVPlayerItem) {
        if (endedAt === which) return
        endedAt = which
        wantPlay = false
        publish()
        events?.ended()
    }

    override val position: Double get() = if (ready) (CMTimeGetSeconds(player.currentTime()).takeIf { it.isFinite() } ?: 0.0).let { if (end > 0) minOf(it, end) else it } else startAt
    override val duration: Double get() = if (end > 0) end else item?.let { CMTimeGetSeconds(it.duration).takeIf { d -> d.isFinite() && d > 0 } } ?: 0.0
    override val isPlaying: Boolean get() = player.timeControlStatus == AVPlayerTimeControlStatusPlaying
    override val isReady: Boolean get() = ready

    override fun show(info: NowPlayingInfo) {
        this.info = info
        if (info.artwork != artFor) {
            artFor = info.artwork
            art = null
            val address = info.artwork?.let { NSURL.URLWithString(it) }
            if (address != null) dispatch_async(dispatch_get_global_queue(DISPATCH_QUEUE_PRIORITY_DEFAULT.toLong(), 0u)) {
                val image = NSData.dataWithContentsOfURL(address)?.let { UIImage.imageWithData(it) }
                dispatch_async(dispatch_get_main_queue()) {
                    if (artFor == info.artwork && image != null) {
                        art = MPMediaItemArtwork(boundsSize = image.size, requestHandler = { _ -> image })
                        publish()
                    }
                }
            }
        }
        publish()
    }

    private fun publish() {
        val i = info ?: return
        val now = mutableMapOf<Any?, Any?>(
            MPMediaItemPropertyTitle to i.title,
            MPMediaItemPropertyArtist to i.artist,
            MPMediaItemPropertyAlbumTitle to i.album,
            MPMediaItemPropertyPlaybackDuration to (duration.takeIf { it > 0 } ?: i.duration),
            MPNowPlayingInfoPropertyElapsedPlaybackTime to position,
            MPNowPlayingInfoPropertyPlaybackRate to (if (isPlaying) rate.toDouble() else 0.0),
        )
        art?.let { now[MPMediaItemPropertyArtwork] = it }
        MPNowPlayingInfoCenter.defaultCenter().nowPlayingInfo = now
    }
}
