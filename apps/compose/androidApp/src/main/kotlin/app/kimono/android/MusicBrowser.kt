package app.kimono.android

import android.content.ContentProvider
import android.content.ContentValues
import android.database.Cursor
import android.media.MediaDescription
import android.media.browse.MediaBrowser
import android.net.Uri
import android.os.Bundle
import android.os.ParcelFileDescriptor
import android.service.media.MediaBrowserService
import app.kimono.music.CarLibrary
import app.kimono.music.MusicHub
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import java.io.File
import java.net.URLEncoder
import java.security.MessageDigest

/*
 * 音 Music in the car (Android Auto) and the system's media browser: [CarLibrary]'s lists to
 * pick from on the car's screen, and "play … on Kimono" by voice. It plays through the app's
 * one player ([MusicHub]), so the phone and the car show the same song, app open or not.
 */
class MusicBrowser : MediaBrowserService() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private val app get() = application as KimonoApplication
    private val audio get() = app.platform.musicAudio as? AndroidMusicAudio
    private val library = CarLibrary { if (app.ensureSession()) MusicHub.playerFor(app.session, app.platform) else null }

    override fun onCreate() {
        super.onCreate()
        audio?.let { a ->
            sessionToken = a.session.sessionToken
            a.onPlayFromId = { id -> scope.launch { library.play(id) } }
            a.onPlayFromSearch = { query -> scope.launch { library.playSearch(query) } }
        }
    }

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }

    override fun onGetRoot(clientPackageName: String, clientUid: Int, rootHints: Bundle?): BrowserRoot? {
        /* Only the car, the system and Google's assistant see your library; any other app gets nothing to browse. */
        if (clientPackageName != packageName && clientPackageName !in TRUSTED) return null
        return BrowserRoot(CarLibrary.ROOT, Bundle().apply {
            putBoolean("android.media.browse.CONTENT_STYLE_SUPPORTED", true)
            putInt("android.media.browse.CONTENT_STYLE_BROWSABLE_HINT", LIST)
            putInt("android.media.browse.CONTENT_STYLE_PLAYABLE_HINT", LIST)
        })
    }

    override fun onLoadChildren(parentId: String, result: Result<MutableList<MediaBrowser.MediaItem>>) {
        result.detach()
        scope.launch {
            val items = runCatching { library.children(parentId) }.getOrDefault(emptyList())
            result.sendResult(items.map { item ->
                MediaBrowser.MediaItem(
                    MediaDescription.Builder().setMediaId(item.id).setTitle(item.title).setSubtitle(item.subtitle).setIconUri(item.art?.let(::artUri)).build(),
                    if (item.playable) MediaBrowser.MediaItem.FLAG_PLAYABLE else MediaBrowser.MediaItem.FLAG_BROWSABLE,
                )
            }.toMutableList())
        }
    }

    private fun artUri(address: String): Uri = Uri.parse("content://$packageName.musicart/a?u=${URLEncoder.encode(address, "UTF-8")}")

    companion object {
        private const val LIST = 1
        private val TRUSTED = setOf(
            "com.google.android.projection.gearhead", // Android Auto
            "com.google.android.carassistant",
            "com.android.car.media", // Android Automotive
            "com.android.systemui", // the system's media controls
            "com.google.android.googlequicksearchbox", // the Assistant
            "com.google.android.wearable.app",
        )
    }
}

/**
 * Album art for the car's screen, which reads pictures from the phone rather than the web: a
 * cover's address in, the picture out, fetched once into the cache. Only https addresses.
 */
class MusicArt : ContentProvider() {
    override fun onCreate() = true

    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor? {
        val address = uri.getQueryParameter("u") ?: return null
        if (!address.startsWith("https://")) return null
        val context = context ?: return null
        val dir = File(context.cacheDir, "music-art").apply { mkdirs() }
        val name = MessageDigest.getInstance("SHA-1").digest(address.toByteArray()).joinToString("") { "%02x".format(it) }
        val file = File(dir, name)
        if (!file.exists()) {
            val part = File(dir, "$name.part")
            runCatching {
                val connection = java.net.URL(address).openConnection() as java.net.HttpURLConnection
                connection.connectTimeout = 8_000; connection.readTimeout = 8_000
                if (connection.contentType?.startsWith("image/") != true) return null
                connection.inputStream.use { input -> part.outputStream().use { input.copyTo(it, 64 * 1024) } }
                part.renameTo(file)
            }.onFailure { part.delete(); return null }
            /* A few hundred covers at most: the oldest go. */
            dir.listFiles()?.sortedBy { it.lastModified() }?.dropLast(400)?.forEach { it.delete() }
        }
        return ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
    }

    override fun getType(uri: Uri) = "image/*"
    override fun query(uri: Uri, projection: Array<out String>?, selection: String?, selectionArgs: Array<out String>?, sortOrder: String?): Cursor? = null
    override fun insert(uri: Uri, values: ContentValues?): Uri? = null
    override fun delete(uri: Uri, selection: String?, selectionArgs: Array<out String>?) = 0
    override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<out String>?) = 0
}
