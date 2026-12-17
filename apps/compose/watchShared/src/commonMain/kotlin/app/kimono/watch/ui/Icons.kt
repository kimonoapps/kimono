package app.kimono.watch.ui

import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.graphics.vector.PathNode
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathMeasure
import androidx.compose.ui.graphics.PathSegment
import app.kimono.watch.ink.InkRandom
import app.kimono.watch.ink.inkSeed
import app.kimono.watch.ink.inkBlot
import app.kimono.watch.ink.inkBrush
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import app.kimono.watch.theme.Night

/*
 * 墨 Watch's icons, brushed as the Kimono app brushes its own (InkIcon.kt in
 * the app; line-icon.tsx on the web): line drawings on a 24 box, each stroke
 * laid down as a brush line that swells, trembles off its path and lifts,
 * seeded by the icon so it is drawn the same way every time. Where Kimono has
 * the icon these are its paths; the rest are drawn to match.
 */
object Ic {
    private fun of(name: String, path: String): ImageVector {
        val random = InkRandom(inkSeed("icon:$name"))
        val nodes = ArrayList<PathNode>()
        for ((contour, closed) in contours(PathParser().parsePathString(path).toPath())) {
            val length = PathMeasure().apply { setPath(contour, false) }.length
            val mark = if (length < 2.6f) {
                /* A dot: a small round puddle where the brush touched. */
                val at = PathMeasure().apply { setPath(contour, false) }.getPosition(0f)
                inkBlot(random, at.x, at.y, 1.25f, lobes = 6, low = .9f, high = 1.08f)
            } else inkBrush(
                contour, random, width = random.between(1.75f, 1.95f), closed = closed,
                lift = 20f..34f, gap = .6f..1f, swell = .2f, wander = .1f,
                step = .25f, tip = .6f, wave = 3f, shake = .09f,
            )
            nodes += pathNodes(mark)
        }
        return ImageVector.Builder("ink-$name", 24.dp, 24.dp, 24f, 24f).addPath(nodes, fill = SolidColor(Color.White)).build()
    }

    val play = of("play", "M8 5.5v13l10.5-6.5z")
    val pause = of("pause", "M9 5.5v13 M15 5.5v13")
    val back = of("back", "M19 12H5M11 6l-6 6 6 6")
    /** Back ten seconds: a turn of the brush against the clock. */
    val rw = of("rw", "M5 12.5a7.5 7.5 0 1 0 2.2-5.3 M5.5 3.5v4h4")
    val ff = of("ff", "M19 12.5a7.5 7.5 0 1 1-2.2-5.3 M18.5 3.5v4h-4")
    val add = of("plus", "M12 5v14M5 12h14")
    val check = of("check", "m5 12.5 4.5 4.5L19 7.5")
    val up = of("thumb-up", "M7.5 10.5v9h-3v-9z M7.5 10.5L11 3.8a1.8 1.8 0 0 1 3.3 1.2l-.8 4.5h5a1.6 1.6 0 0 1 1.6 1.9l-1.4 6.6a1.8 1.8 0 0 1-1.8 1.5H7.5")
    val down = of("thumb-down", "M7.5 13.5v-9h-3v9z M7.5 13.5L11 20.2a1.8 1.8 0 0 0 3.3-1.2l-.8-4.5h5a1.6 1.6 0 0 0 1.6-1.9l-1.4-6.6a1.8 1.8 0 0 0-1.8-1.5H7.5")
    val love = of("heart", "M12 19.5s-7-4.3-7-9.6a4 4 0 0 1 7-2.6a4 4 0 0 1 7 2.6c0 5.3-7 9.6-7 9.6z")
    val info = of("info", "M20.5 12a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0z M12 11v5.5 M12 7.8v.01")
    val search = of("search", "M4.5 11a6.5 6.5 0 1 0 13 0a6.5 6.5 0 1 0 -13 0z M16 16l4 4")
    /** A clapperboard: only in cinemas. */
    val film = of("film", "M4 5h16v14H4z M4 9.5h16 M4 14.5h16 M8.5 5v4.5 M15.5 5v4.5 M8.5 14.5V19 M15.5 14.5V19")
    val bell = of("bell", "M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5H5z M10 20.5h4")
    val dl = of("download", "M12 4v12M7 11l5 5 5-5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3")
    val dlDone = of("download-done", "M4.5 19.5h15 M6.5 11l3.5 3.5 7.5-8")
    val vol = of("sound", "M4 9.5h3.5L12 5.5v13l-4.5-4H4z M15.5 9a4.2 4.2 0 0 1 0 6 M18.2 6.5a8 8 0 0 1 0 11")
    val bright = of("bright", "M8.5 12a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0z M12 3.5v2 M12 18.5v2 M3.5 12h2 M18.5 12h2 M6 6l1.4 1.4 M16.6 16.6 18 18 M6 18l1.4-1.4 M16.6 7.4 18 6")
    val mute = of("sound-off", "M4 9.5h3.5L12 5.5v13l-4.5-4H4z M16 9.5l5 5 M21 9.5l-5 5")
    /** Episodes: a stack of them, the top one playing. */
    val eps = of("eps", "M8 4.5h11.5v11H8z M4.5 8v11.5H16 M12.5 7.5v5l3.5-2.5z")
    val cc = of("cc", "M3.5 5.5h17v13h-17z M10.5 10.2a2.4 2.4 0 1 0 0 3.6 M17 10.2a2.4 2.4 0 1 0 0 3.6")
    val speed = of("speed", "M4.3 17.5a8.5 8.5 0 1 1 15.4 0 M12 14.5l4.5-5.5")
    val next = of("next", "M6.5 6v12l8.5-6z M17.5 6v12")
    /** ··· : a menu of more things to do. */
    val dots = of("dots", "M6 12v.01 M12 12v.01 M18 12v.01")
    val close = of("close", "M6 6l12 12M18 6 6 18")
    val more = of("down", "m6 9 6 6 6-6")
    val home = of("home", "M4 11 12 4l8 7M6 9.5V20h12V9.5 M10 20v-5h4v5")
    val hot = of("hot", "M12 20.5c-3.4 0-5.8-2.4-5.8-5.6 0-3.5 2.6-5.4 3.9-8.6 1 1.7 1.2 3 1 4.5 1.6-.8 2.6-2.6 2.6-5.3 2.6 2 4.1 5.2 4.1 9 0 3.6-2.4 6-5.8 6z")
    val bookmark = of("bookmark", "M6.5 4h11v16.5L12 16.5l-5.5 4z")
    val people = of("people", "M12.5 8.5a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0z M2.5 19.5c.8-3.3 3.4-5 6.5-5s5.7 1.7 6.5 5 M19.6 9.5a2.6 2.6 0 1 1-5.2 0 2.6 2.6 0 0 1 5.2 0z M16.5 14.6c2.5.1 4.3 1.6 5 4.4")
    val send = of("send-plane", "M4 4.5 20.5 12 4 19.5l2.5-7.5z M6.5 12h6")
    val list = of("list", "M9 6.5h11 M9 12h11 M9 17.5h11 M4.5 6.5h.5 M4.5 12h.5 M4.5 17.5h.5")
    val gear = of("cog", "M9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0z M10.3 3.5h3.4l.5 2.3 1.6.9 2.2-.8 1.7 2.9-1.7 1.6v1.9l1.7 1.6-1.7 2.9-2.2-.8-1.6.9-.5 2.3h-3.4l-.5-2.3-1.6-.9-2.2.8-1.7-2.9 1.7-1.6v-1.9L4.3 8.8 6 5.9l2.2.8 1.6-.9z")
    /** Screen rotation. */
    val rotate = of("rotate", "M5 12a7 7 0 0 1 12-4.9 M17.5 3.5v3.6h-3.6 M19 12a7 7 0 0 1-12 4.9 M6.5 20.5v-3.6h3.6")
    val chat = of("chat", "M4 5.5h16v10H10l-4.5 3.5v-3.5H4z")
    val link = of("link", "M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1 M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1")
    val right = of("chevron", "M9 6l6 6-6 6")
    /** Versions of a file: a frame with its lines. */
    val versions = of("versions", "M3.5 5.5h17v13h-17z M7 10h4 M7 14h10")

    /** Splits [path] into its strokes, each with whether it was closed. */
    private fun contours(path: Path): List<Pair<Path, Boolean>> {
        val out = mutableListOf<Pair<Path, Boolean>>()
        var current: Path? = null
        var drawn = false
        fun finish(closed: Boolean) { current?.let { if (drawn) out += it to closed }; current = null; drawn = false }
        for (segment in path) {
            val p = segment.points
            when (segment.type) {
                PathSegment.Type.Move -> { finish(false); current = Path().apply { moveTo(p[0], p[1]) } }
                PathSegment.Type.Line -> { current?.lineTo(p[2], p[3]); drawn = true }
                PathSegment.Type.Quadratic, PathSegment.Type.Conic -> { current?.quadraticTo(p[2], p[3], p[4], p[5]); drawn = true }
                PathSegment.Type.Cubic -> { current?.cubicTo(p[2], p[3], p[4], p[5], p[6], p[7]); drawn = true }
                PathSegment.Type.Close -> { current?.close(); finish(true) }
                PathSegment.Type.Done -> {}
            }
        }
        finish(false)
        return out
    }

    /** A brushed shape as vector path nodes. */
    private fun pathNodes(path: Path): List<PathNode> = buildList {
        for (segment in path) {
            val p = segment.points
            when (segment.type) {
                PathSegment.Type.Move -> add(PathNode.MoveTo(p[0], p[1]))
                PathSegment.Type.Line -> add(PathNode.LineTo(p[2], p[3]))
                PathSegment.Type.Quadratic, PathSegment.Type.Conic -> add(PathNode.QuadTo(p[2], p[3], p[4], p[5]))
                PathSegment.Type.Cubic -> add(PathNode.CurveTo(p[2], p[3], p[4], p[5], p[6], p[7]))
                PathSegment.Type.Close -> add(PathNode.Close)
                PathSegment.Type.Done -> {}
            }
        }
    }
}

@Composable
fun I(icon: ImageVector, size: Dp = 24.dp, tint: Color = Night.fg, modifier: Modifier = Modifier) =
    Icon(icon, contentDescription = null, tint = tint, modifier = modifier.size(size))
