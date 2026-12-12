package app.kimono.watch.desktop

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.ExperimentalComposeUiApi
import androidx.compose.ui.ImageComposeScene
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathMeasure
import androidx.compose.ui.text.drawText
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.foundation.layout.offset
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.use
import app.kimono.watch.ink.InkPlum
import app.kimono.watch.ink.InkRandom
import app.kimono.watch.ink.drawWash
import app.kimono.watch.ink.inkBlot
import app.kimono.watch.ink.inkBrush
import app.kimono.watch.ink.mix
import app.kimono.watch.ink.smoothOpen
import app.kimono.watch.theme.Night
import app.kimono.watch.theme.WatchTheme
import app.kimono.watch.theme.display
import androidx.compose.foundation.layout.size
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.unit.Dp
import app.kimono.watch.ink.accentRamp
import app.kimono.watch.ink.circlePath
import app.kimono.watch.ink.inBox
import app.kimono.watch.ink.inkSeed
import app.kimono.watch.theme.WATCH_ACCENT
import app.kimono.watch.ink.inkPetal
import androidx.compose.foundation.Image
import androidx.compose.ui.graphics.toComposeImageBitmap
import org.jetbrains.skia.EncodedImageFormat
import java.io.File
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/*
 * Steam's artwork for Kimono Watch as a non-Steam game: sumi-e on washi,
 * painted with the app's own brush (app.kimono.watch.ink). A pink sun that
 * bleeds into the paper, mountains lost in mist, a dry-brushed sakura branch
 * with boneless blossoms, and a red seal with Watch's play mark carved out.
 * Run with ./gradlew :watchDesktop:steamArt; it writes packaging/steam/.
 * Library cover 600×900, capsule 920×430, hero 1920×620 (Steam lays the logo
 * over its left side), logo and icon on transparent ground; all at 2×.
 */

private const val SCALE = 2f

@OptIn(ExperimentalComposeUiApi::class)
private fun render(file: File, width: Int, height: Int, content: @Composable () -> Unit) {
    ImageComposeScene((width * SCALE).toInt(), (height * SCALE).toInt(), Density(SCALE)) { WatchTheme { content() } }.use { scene ->
        /* The fonts arrive a few frames in. */
        var image = scene.render(0)
        repeat(12) { i -> Thread.sleep(120); image = scene.render((i + 1) * 16_000_000L) }
        file.writeBytes(image.encodeToData(EncodedImageFormat.PNG)!!.bytes)
    }
    println("wrote $file")
}

/* ── the palette of the painting ── */

private val washi = Color(0xFFEFE4D3)
private val age = Color(0xFFD2BC9F)
private val fibre = Color(0xFFB3A086)
private val sumi = Color(0xFF161112)
private val seal = Color(0xFFB5323E)
private val sunLight = Color(0xFFF0A3AE)
private val sunDeep = Color(0xFFD5596F)
private val blossoms = listOf(Color(0xFFF4BCC6), Color(0xFFF7D3D8), Color(0xFFEC9DAC), Color(0xFFF4BCC6))

/** Where things go, as fractions of the picture. */
private class Branch(val x: Float, val y: Float, val angle: Float, val length: Float, val width: Float)

private class Scene(
    val seed: Int,
    val branchSeed: Int = seed,
    val sun: Offset, val sunR: Float,
    val branches: List<Branch>,
    val ridges: List<Float>,
    val petals: Int,
    val seal: Offset? = null, val sealSize: Float = 0f,
    /** Where the mountains rise from the mist, as fractions of the width: the words sit where they don't. */
    val range: ClosedFloatingPointRange<Float> = -.05f..1.05f,
)

@Composable
private fun Painting(scene: Scene, modifier: Modifier = Modifier) = Canvas(modifier.fillMaxSize()) { paint(scene) }

private fun rnd(r: InkRandom, list: List<Color>) = list[(r.next() * list.size).toInt() % list.size]

private fun DrawScope.paint(scene: Scene) {
    val w = size.width; val h = size.height; val u = min(w, h)
    val r = InkRandom(scene.seed)

    /* Washi: warm, unevenly aged, its fibres showing. */
    drawRect(washi)
    repeat(14) {
        val c = Offset(r.between(0f, w), r.between(0f, h)); val rad = r.between(.15f, .5f) * u
        drawPath(ragged(inkBlot(r, c.x, c.y, rad, 9, .6f, 1.2f), r, rad * .04f), age, alpha = r.between(.06f, .14f))
    }

    /* The sun: washed in, its edge bleeding where the paper drank it. */
    val m = Offset(scene.sun.x * w, scene.sun.y * h); val mr = scene.sunR * u
    repeat(4) {
        val bleed = ragged(inkBlot(r, m.x + r.between(-.02f, .02f) * mr, m.y + r.between(-.02f, .02f) * mr, mr * r.between(1.02f, 1.07f), lobes = 22, low = .97f, high = 1.03f), r, mr * .02f, 160)
        drawPath(bleed, sunLight, alpha = .2f)
    }
    val disc = ragged(inkBlot(r, m.x, m.y, mr, lobes = 26, low = .985f, high = 1.015f), r, mr * .012f, 200)
    pigment(disc, sunLight, sunDeep, r, u * .0018f, pool = 1.2f)

    /* Mountains, far to near, lost in mist below. */
    run {
    val r = InkRandom(scene.seed * 31 + 7)
    scene.ridges.forEachIndexed { i, top ->
        val depth = (i + 1f) / scene.ridges.size
        val tone = .12f + .38f * depth
        val ridge = ridgePoints(r, w, h, scene.range, top, (.1f + .08f * depth) * max(1f, w / h * .7f))
        val shape = Path().apply { addPath(smoothOpen(ridge)); lineTo(w * 1.1f, h * 1.2f); lineTo(w * scene.range.start, h * 1.2f); close() }
        val ink = mix(washi, sumi, tone * .75f)
        drawPath(shape, ink)
        clipPath(shape) {
            granulate(r, Rect(0f, h * (top - .3f), w, h), mix(ink, sumi, .4f), u * .0018f, 2500)
            /* Mist rising from below: soft, ragged clouds of paper, thicker the lower down. */
            repeat(70) {
                val f = r.next()
                val y = h * (top + .03f + f * .32f)
                val c = Offset(r.between(-.05f, 1.05f) * w, y); val rad = r.between(.05f, .13f) * max(w, h) * .7f
                withTransform({ scale(r.between(2.5f, 4.5f), 1f, c) }) {
                    drawPath(ragged(inkBlot(r, c.x, c.y, rad * .35f, 9, .6f, 1.25f), r, rad * .03f, 60), washi, alpha = (.12f + f * .5f))
                }
            }
            drawRect(Brush.verticalGradient(0f to washi.copy(alpha = 0f), 1f to washi, startY = h * (top + .14f), endY = h * (top + .32f)))
            drawRect(washi, Offset(0f, h * (top + .32f)), androidx.compose.ui.geometry.Size(w, h))
        }
        /* Wet ink pooled along the ridge, lifting off here and there. */
        drawPath(inkBrush(smoothOpen(ridge), r, u * (.006f + .008f * depth), closed = false, lift = u * .5f..u * 1.5f, gap = u * .04f..u * .12f, swell = .55f, wander = .3f, wave = 60f / u, tip = .2f), sumi, alpha = tone * 1.1f)
    }

    }

    /* The sakura branch. */
    val flowers = mutableListOf<Pair<Offset, Float>>()
    val br = InkRandom(scene.branchSeed)
    scene.branches.forEach { b -> grow(br, Offset(b.x * w, b.y * h), b.angle, b.length * u, b.width * u, 3, flowers) }
    flowers.forEach { (p, s) -> blossom(br, p, s) }

    /* A few petals let go. */
    repeat(scene.petals) {
        val p = Offset(r.between(0f, w), r.between(0f, h)); val s = r.between(.006f, .012f) * u
        val tint = rnd(r, blossoms); val k = s * 2.2f / 100f
        withTransform({ translate(p.x, p.y); rotate(r.between(0f, 360f), Offset.Zero); scale(k, k, Offset.Zero); translate(-50f, -50f) }) {
            pigment(ragged(inkPetal(r), r, 2.5f), tint, mix(tint, Night.suoDeep, .55f), r, 1.2f / k)
        }
    }

    /* Ink flicked off the brush. */
    repeat(18) {
        val c = Offset(r.between(0f, w), r.between(0f, h)); val rad = r.between(.0015f, .006f) * u
        drawPath(inkBlot(r, c.x, c.y, rad, lobes = 7, low = .6f, high = 1.2f), sumi, alpha = r.between(.5f, .9f))
    }

    /* The paper's fibres show through everything. */
    repeat((w * h / 2500).toInt()) {
        val p = Offset(r.between(0f, w), r.between(0f, h)); val a = r.between(0f, 6.28f); val l = r.between(.006f, .03f) * u
        drawLine(if (r.next() < .7f) fibre else Color.White, p, Offset(p.x + cos(a) * l, p.y + sin(a) * l), strokeWidth = r.between(.5f, 1.4f), alpha = r.between(.06f, .16f))
    }

    scene.seal?.let { drawSeal(r, Offset(it.x * w, it.y * h), scene.sealSize * u) }
}

/** The seal: a red square pressed a little unevenly, Watch's play mark carved out of it. */
private fun DrawScope.drawSeal(r: InkRandom, at: Offset, side: Float) {
    fun rough(cx: Float, cy: Float, half: Float, jitter: Float): Path {
        val corners = listOf(Offset(-1f, -1f), Offset(1f, -1f), Offset(1f, 1f), Offset(-1f, 1f))
        val pts = mutableListOf<Offset>()
        for (k in 0 until 4) {
            val a = corners[k]; val b = corners[(k + 1) % 4]
            for (j in 0 until 8) {
                val t = j / 8f
                pts += Offset(cx + (a.x + (b.x - a.x) * t) * half + r.between(-jitter, jitter), cy + (a.y + (b.y - a.y) * t) * half + r.between(-jitter, jitter))
            }
        }
        return Path().apply { moveTo(pts[0].x, pts[0].y); pts.drop(1).forEach { lineTo(it.x, it.y) }; close() }
    }
    val half = side / 2
    drawPath(rough(at.x, at.y, half, side * .012f), seal, alpha = .92f)
    /* The carved border and mark show the paper through. */
    drawPath(rough(at.x, at.y, half * .82f, side * .01f), washi, alpha = .9f, style = Stroke(side * .045f))
    val tri = Path().apply {
        moveTo(at.x - half * .3f + r.between(-1f, 1f), at.y - half * .42f)
        lineTo(at.x + half * .46f, at.y + r.between(-1f, 1f))
        lineTo(at.x - half * .3f + r.between(-1f, 1f), at.y + half * .42f)
        close()
    }
    drawPath(tri, washi, alpha = .92f)
    /* Where the stamp didn't take. */
    repeat((side * side / 40).toInt()) {
        drawCircle(washi, r.between(.4f, 1.6f), Offset(at.x + r.between(-half, half), at.y + r.between(-half, half)), alpha = r.between(.1f, .5f))
    }
}

private fun ridgePoints(r: InkRandom, w: Float, h: Float, range: ClosedFloatingPointRange<Float>, top: Float, height: Float): List<Offset> {
    val f1 = r.between(2f, 4f); val f2 = r.between(6f, 11f); val p1 = r.between(0f, 6f); val p2 = r.between(0f, 6f)
    val peak = r.between(.3f, .9f)
    val start = range.start; val span = range.endInclusive - range.start
    return (0..80).map { k ->
        val t = k / 80f
        val lift = .45f + .25f * sin(t * f1 + p1) + .12f * sin(t * f2 + p2) + .6f * max(0f, 1f - kotlin.math.abs(t - peak) * 3.5f)
        /* Where the range starts inside the picture, the ridge sinks into the mist. */
        val sink = if (start <= 0f) 0f else (1f - smoothstep((t / .3f).coerceIn(0f, 1f))) * .4f
        Offset(w * (start + t * span), h * (top + height * (1f - lift) + sink))
    }
}

private fun smoothstep(x: Float) = x * x * (3 - 2 * x)

/** Points along [path], pushed sideways by [offset] times the local half-width of a stroke tapering [start] to [end]. */
private fun alongside(path: Path, offset: Float, start: Float, end: Float, from: Float = 0f, to: Float = 1f): Path {
    val measure = PathMeasure().apply { setPath(path, false) }
    val length = measure.length
    val pts = (0..40).map { k ->
        val t = from + (to - from) * k / 40f
        val d = length * t
        val pos = measure.getPosition(d)
        val tan = measure.getTangent(d).let { val l = hypot(it.x, it.y); if (l == 0f) Offset(1f, 0f) else Offset(it.x / l, it.y / l) }
        pos + Offset(-tan.y, tan.x) * (offset * (start + (end - start) * t) / 2)
    }
    return smoothOpen(pts)
}

/** A branch: kinked as sakura grows, laid down in one dry-brush stroke, twigs off it. */
private fun DrawScope.grow(r: InkRandom, from: Offset, angle: Float, length: Float, width: Float, depth: Int, flowers: MutableList<Pair<Offset, Float>>) {
    val steps = 6
    var a = angle * PI.toFloat() / 180f
    val points = mutableListOf(from)
    for (k in 1..steps) {
        a += r.between(-.38f, .38f)
        val last = points.last()
        val seg = length / steps * r.between(.75f, 1.25f)
        points += Offset(last.x + cos(a) * seg, last.y + sin(a) * seg)
    }
    val line = smoothOpen(points)
    val end = width * .2f
    drawPath(tapered(line, r, width, end), sumi, alpha = .9f)
    /* Dry brush: the bristles ran out of ink, leaving paper inside the stroke. */
    if (width > 6f) repeat(4 + depth * 2) {
        val off = r.between(-.75f, .75f)
        val f0 = r.between(0f, .5f)
        drawPath(inkBrush(alongside(line, off, width, end, f0, (f0 + r.between(.15f, .5f)).coerceAtMost(1f)), r, max(1f, width * r.between(.03f, .08f)), closed = false, lift = width * 2f..width * 8f, gap = width * .5f..width * 2f, swell = .8f, wander = .6f, tip = .05f), washi, alpha = r.between(.35f, .7f))
    }
    /* Frayed edges where the brush split. */
    repeat(2) { side ->
        drawPath(inkBrush(alongside(line, if (side == 0) 1.15f else -1.15f, width, end, 0f, r.between(.4f, .9f)), r, max(.8f, width * .05f), closed = false, lift = width * 1.5f..width * 6f, gap = width * .4f..width * 2f, swell = .9f, tip = .05f), sumi, alpha = .7f)
    }
    /* Moss dots (tenten), as a painter adds them. */
    repeat(2 + depth) {
        val p = points[(1 + (r.next() * (steps - 1)).toInt()).coerceAtMost(steps)]
        drawPath(inkBlot(r, p.x + r.between(-.8f, .8f) * width, p.y + r.between(-.8f, .8f) * width, max(1.5f, width * r.between(.12f, .25f)), 6, .6f, 1.3f), sumi)
    }
    val flower = width * 1.6f + 16f
    if (depth == 0) {
        flowers += points.last() to flower * r.between(.9f, 1.2f)
        return
    }
    repeat(2 + (r.next() * 2).toInt()) {
        val at = 2 + (r.next() * (steps - 2)).toInt()
        val side = if (it % 2 == 0) 1 else -1
        grow(r, points[at], angle + side * r.between(25f, 60f), length * r.between(.35f, .55f), width * r.between(.35f, .5f), depth - 1, flowers)
    }
    for (k in steps - 2..steps) if (r.next() < .6f) flowers += points[k] to flower * r.between(.7f, 1.1f)
}

/** A brush line that thins from [start] to [end] weight, swelling as the brush presses. */
private fun tapered(path: Path, r: InkRandom, start: Float, end: Float): Path {
    val measure = PathMeasure().apply { setPath(path, false) }
    val length = measure.length
    val n = max(8, (length / 3f).toInt())
    val f = r.between(.01f, .02f); val p = r.between(0f, 6f)
    val left = ArrayList<Offset>(); val right = ArrayList<Offset>()
    for (k in 0..n) {
        val d = length * k / n
        val pos = measure.getPosition(d)
        val tan = measure.getTangent(d).let { val l = hypot(it.x, it.y); if (l == 0f) Offset(1f, 0f) else Offset(it.x / l, it.y / l) }
        val normal = Offset(-tan.y, tan.x)
        val t = k.toFloat() / n
        val half = (start + (end - start) * t) * (1f + .25f * sin(d * f + p)) / 2
        left += pos + normal * half * r.between(.93f, 1.07f); right += pos - normal * half * r.between(.93f, 1.07f)
    }
    return Path().apply {
        moveTo(left[0].x, left[0].y); left.drop(1).forEach { lineTo(it.x, it.y) }
        right.reversed().forEach { lineTo(it.x, it.y) }; close()
    }
}

/** A shape traced by hand: its outline sampled and wavered, so no edge is a clean curve. */
private fun ragged(path: Path, r: InkRandom, amount: Float, count: Int = 90): Path {
    val m = PathMeasure().apply { setPath(path, false) }
    val len = m.length
    val f1 = 3 + (r.next() * 4).toInt(); val f2 = 11 + (r.next() * 9).toInt(); val p1 = r.between(0f, 6.28f); val p2 = r.between(0f, 6.28f)
    val pts = (0 until count).map { k ->
        val t = k.toFloat() / count
        val pos = m.getPosition(len * t)
        val tan = m.getTangent(len * t).let { val l = hypot(it.x, it.y); if (l == 0f) Offset(1f, 0f) else Offset(it.x / l, it.y / l) }
        pos + Offset(-tan.y, tan.x) * (amount * (.55f * sin(t * f1 * 6.2832f + p1) + .3f * sin(t * f2 * 6.2832f + p2) + r.between(-.4f, .4f)))
    }
    return Path().apply { moveTo(pts[0].x, pts[0].y); pts.drop(1).forEach { lineTo(it.x, it.y) }; close() }
}

/** Pigment settling in the paper's tooth: dark specks and pale ones. */
private fun DrawScope.granulate(r: InkRandom, b: Rect, deep: Color, grain: Float, cap: Int = 3000) {
    val n = (b.width * b.height / (grain * grain * 30f)).toInt().coerceIn(20, cap)
    repeat(n) {
        val dark = r.next() < .65f
        drawCircle(if (dark) deep else Color.White, grain * r.between(.35f, 1.1f), Offset(r.between(b.left, b.right), r.between(b.top, b.bottom)), alpha = if (dark) r.between(.08f, .3f) else r.between(.08f, .22f))
    }
}

/**
 * Watercolour laid into [shape], opaque: uneven where it went on twice, a
 * backrun where water crept back, grain in the paper, pigment pooled at the
 * rim as it dried. [grain] is the size of a speck in the current units.
 */
private fun DrawScope.pigment(shape: Path, base: Color, deep: Color, r: InkRandom, grain: Float, pool: Float = 1f) {
    val b = shape.getBounds()
    val span = min(b.width, b.height)
    drawPath(shape, base)
    clipPath(shape) {
        repeat(5) {
            val c = Offset(r.between(b.left, b.right), r.between(b.top, b.bottom)); val rad = span * r.between(.2f, .5f)
            drawPath(ragged(inkBlot(r, c.x, c.y, rad, 8, .6f, 1.25f), r, rad * .08f, 50), deep, alpha = r.between(.06f, .18f))
        }
        if (r.next() < .65f) {
            val c = Offset(r.between(b.left, b.right), r.between(b.top, b.bottom)); val rad = span * r.between(.22f, .4f)
            val run = ragged(inkBlot(r, c.x, c.y, rad, 10, .55f, 1.3f), r, rad * .14f, 70)
            drawPath(run, mix(base, Color.White, .4f), alpha = .55f)
            drawPath(run, deep, alpha = .28f, style = Stroke(grain * 1.3f))
        }
        granulate(r, b, deep, grain)
        drawPath(shape, deep, alpha = .14f * pool, style = Stroke(grain * 9f))
        drawPath(shape, deep, alpha = .4f * pool, style = Stroke(grain * 2.4f))
    }
}

/** A sakura blossom painted petal by petal, opaque and uneven; sometimes a bud. */
private fun DrawScope.blossom(r: InkRandom, at: Offset, radius: Float) {
    val tint = rnd(r, blossoms)
    val deep = mix(tint, Night.suoDeep, .6f)
    if (r.next() < .22f) {
        val s = radius * .26f
        pigment(ragged(inkBlot(r, at.x, at.y, s, 7, .8f, 1.15f), r, s * .08f), mix(tint, Night.suo, .4f), deep, r, 1.2f)
        drawPath(ragged(inkBlot(r, at.x, at.y + s * .9f, s * .45f, 6, .6f, 1.2f), r, s * .05f), sumi, alpha = .9f)
        return
    }
    val turn = r.between(0f, 72f)
    repeat(5) { i ->
        val k = radius / 88f * r.between(.88f, 1.1f)
        val petalTint = mix(tint, Color.White, r.between(0f, .35f))
        withTransform({ translate(at.x, at.y); rotate(turn + i * 72f + r.between(-9f, 9f), Offset.Zero); scale(k, k, Offset.Zero); translate(-50f, -94f) }) {
            pigment(ragged(inkPetal(r), r, 2.8f), petalTint, deep, r, 1.2f / k)
        }
    }
    pigment(ragged(inkBlot(r, at.x, at.y, radius * .15f, 6), r, radius * .015f), mix(Night.suoDeep, tint, .3f), Night.suoDeep, r, 1.2f)
    repeat(7) {
        val a = r.between(0f, 6.28f); val l = radius * r.between(.28f, .48f)
        val tip = Offset(at.x + cos(a) * l, at.y + sin(a) * l)
        val bend = Offset(at.x + cos(a + r.between(-.2f, .2f)) * l * .5f, at.y + sin(a + r.between(-.2f, .2f)) * l * .5f)
        drawPath(inkBrush(smoothOpen(listOf(at, bend, tip)), r, max(1f, radius * .03f), closed = false, lift = null, swell = .6f, tip = .2f), sumi, alpha = .85f)
        drawPath(inkBlot(r, tip.x, tip.y, max(1.3f, radius * .045f), 6, .6f, 1.3f), sumi)
    }
}

/* ── the bloom ── */

/** Watch's bloom exactly as the website draws it: watch-bloom.png, rendered from packages/ui's bloomSvg by Chrome. */
private lateinit var webBloom: androidx.compose.ui.graphics.ImageBitmap

@Composable
private fun WebBloom(size: androidx.compose.ui.unit.Dp) = Image(webBloom, null, Modifier.size(size))

/* ── the words ── */

@Composable
private fun Lockup(size: Int, stacked: Boolean = false, painted: Boolean = false) {
    val kimono = display(size, FontWeight.SemiBold, sumi).copy(letterSpacing = (size * 0.02).sp)
    val watch = display(size, FontWeight.SemiBold, Night.suoDeep).copy(letterSpacing = (size * 0.02).sp)
    if (stacked) Column(horizontalAlignment = Alignment.Start) { Text("kimono", style = kimono); Text("watch", style = watch) }
    else Row(horizontalArrangement = Arrangement.spacedBy((size * 0.3).dp)) {
        /* The logo goes over whatever Steam likes, a dark page or the hero's paper, so its words are light washes with their pigment pooled at the edge. */
        if (painted) { Painted("kimono", kimono, Color(0xFFF7D9DC), sunDeep, 41); Painted("watch", watch, Color(0xFFDD8FA3), Night.suoEdge, 43) }
        else { Text("kimono", style = kimono); Text("watch", style = watch) }
    }
}

/**
 * A word painted in watercolour rather than set in ink: the letters are a
 * wash of [base], and inside them the pigment does what it does on wet paper.
 * It pools [deep] at the edges, blooms where more was dropped in, runs back
 * pale where water chased it, and settles as grain in the paper's tooth.
 * Nothing is drawn outside the letters.
 */
@Composable
private fun Painted(text: String, style: androidx.compose.ui.text.TextStyle, base: Color, deep: Color, seed: Int) {
    val measurer = androidx.compose.ui.text.rememberTextMeasurer()
    val inside = androidx.compose.ui.graphics.BlendMode.SrcAtop
    Box(Modifier.graphicsLayer { compositingStrategy = androidx.compose.ui.graphics.CompositingStrategy.Offscreen }) {
        Text(text, style = style.copy(color = base))
        Canvas(Modifier.matchParentSize()) {
            val r = InkRandom(seed)
            val w = size.width; val h = size.height
            val px = style.fontSize.toPx()
            val layout = measurer.measure(text, style, softWrap = false)
            /* Blooms: more pigment dropped into the wet letter. */
            repeat(9) {
                val rad = h * r.between(.16f, .42f)
                drawPath(ragged(inkBlot(r, r.between(0f, w), r.between(h * .25f, h * .95f), rad, 8, .6f, 1.25f), r, rad * .1f, 50), deep, alpha = r.between(.1f, .3f), blendMode = inside)
            }
            /* Back-runs: water pushing the pigment away, leaving a pale flower with a hard edge. */
            repeat(4) {
                val rad = h * r.between(.12f, .26f)
                val run = ragged(inkBlot(r, r.between(0f, w), r.between(h * .3f, h * .9f), rad, 10, .55f, 1.3f), r, rad * .14f, 70)
                drawPath(run, mix(base, Color.White, .5f), alpha = .6f, blendMode = inside)
                drawPath(run, deep, alpha = .35f, style = Stroke(px * .012f), blendMode = inside)
            }
            /* Grain. */
            repeat(1400) { drawCircle(if (r.next() < .75f) deep else Color.White, h * r.between(.003f, .008f), Offset(r.between(0f, w), r.between(0f, h)), alpha = r.between(.12f, .4f), blendMode = inside) }
            /* The pool at the edge, where a wash dries darkest. */
            drawText(layout, color = deep.copy(alpha = .3f), drawStyle = Stroke(px * .11f, join = androidx.compose.ui.graphics.StrokeJoin.Round), blendMode = inside)
            drawText(layout, color = deep.copy(alpha = .8f), drawStyle = Stroke(px * .035f, join = androidx.compose.ui.graphics.StrokeJoin.Round), blendMode = inside)
        }
    }
}

@Composable
private fun Logo() = Row(Modifier.fillMaxSize().padding(start = 20.dp, end = 12.dp), verticalAlignment = Alignment.CenterVertically) { WebBloom(230.dp); Spacer(Modifier.width(36.dp)); Lockup(128, painted = true) }

fun main(args: Array<String>) {
    val out = File(args.firstOrNull() ?: "packaging/steam").apply { mkdirs() }
    webBloom = org.jetbrains.skia.Image.makeFromEncoded(File(out, "watch-bloom.png").readBytes()).toComposeImageBitmap()

    /* KIMONO_LOGO_TRY=<dir>: only the logo, written there, for looking at a change before it replaces the real one. */
    System.getenv("KIMONO_LOGO_TRY")?.let { dir ->
        render(File(dir, "logo.png"), 1280, 360) { Logo() }
        kotlin.system.exitProcess(0)
    }

    render(File(out, "cover.png"), 600, 900) {
        Box(Modifier.fillMaxSize()) {
            Painting(Scene(
                seed = 11, branchSeed = 12, sun = Offset(.64f, .26f), sunR = .26f,
                branches = listOf(Branch(1.04f, .06f, 165f, .9f, .045f)),
                ridges = listOf(.4f, .48f), petals = 9,
            ))
            Row(Modifier.align(Alignment.BottomStart).padding(start = 36.dp, bottom = 52.dp), verticalAlignment = Alignment.CenterVertically) { WebBloom(150.dp); Spacer(Modifier.width(18.dp)); Lockup(60, stacked = true) }
        }
    }

    render(File(out, "capsule.png"), 920, 430) {
        Box(Modifier.fillMaxSize()) {
            Painting(Scene(
                seed = 23, branchSeed = 21, sun = Offset(.76f, .4f), sunR = .3f,
                branches = listOf(Branch(1.03f, -.05f, 150f, .9f, .045f)),
                ridges = listOf(.62f, .74f), petals = 7, range = .42f..1.05f,
            ))
            Row(Modifier.align(Alignment.CenterStart).padding(start = 40.dp), verticalAlignment = Alignment.CenterVertically) { WebBloom(140.dp); Spacer(Modifier.width(20.dp)); Lockup(56, stacked = true) }
        }
    }

    render(File(out, "hero.png"), 1920, 620) {
        /* No words: Steam lays the logo over the left side, so that side is quieter. */
        Painting(Scene(
            seed = 37, branchSeed = 4, sun = Offset(.7f, .4f), sunR = .3f,
            branches = listOf(Branch(1.0f, .02f, 172f, 1.05f, .045f)),
            ridges = listOf(.5f, .64f, .8f), petals = 14, range = .5f..1.05f,
        ))
    }

    render(File(out, "logo.png"), 1280, 360) {
        Logo()
    }

    render(File(out, "icon.png"), 256, 256) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { WebBloom(240.dp) }
    }
    kotlin.system.exitProcess(0)
}
