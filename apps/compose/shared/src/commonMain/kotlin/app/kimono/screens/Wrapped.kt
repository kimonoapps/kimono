package app.kimono.screens

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.drawscope.CanvasDrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.drawscope.rotate as turned
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.kimono.data.Platform
import app.kimono.data.WrappedItem
import app.kimono.data.WrappedSlide
import app.kimono.data.WrappedYear
import app.kimono.theme.Kata
import app.kimono.ui.InkPetalMark
import app.kimono.ui.KimonoBranch
import app.kimono.ui.drawInkPetal
import app.kimono.ui.inkHex
import app.kimono.ui.kimonoIcon
import app.kimono.resources.Res
import app.kimono.resources.shippori_mincho_extrabold
import app.kimono.resources.zen_maru_bold
import coil3.compose.AsyncImage
import org.jetbrains.compose.resources.Font
import kotlinx.coroutines.delay
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

/*
 * 包 Kimono Wrapped, as a story: one slide at a time over the whole screen, bars
 * across the top filling as each one plays. Tap the right of the screen for the
 * next, the left for the one before; hold to pause; pull down to leave. Every
 * slide can be shared, and the last one is the whole year on one card.
 *
 * No two slides in a row look alike: each kind (lib/wrapped.ts says which) has
 * its own layout and its own way of arriving, and the shapes behind it move.
 */

/** How long a slide plays: the ones that tell a little story get longer. */
private fun msOf(kind: String) = when (kind) {
    "quiz", "countdown", "graveyard", "stack", "badges", "shelf", "calendar", "chat", "persona", "bento" -> 10_000
    else -> 7_000
}

/*
 * Kimono's colours, not a party palette: each slide is painted in one of the
 * app's inks (lib/wrapped.ts picks), and the words take whichever of plum or
 * cream reads on it. [on] is for things drawn on a [fg] card or sticker.
 */
private class WrapTone(val light: Boolean, val fg: Color, val dim: Color, val on: Color, val accent: Color, val pop: Color, val onPop: Color)

private val Cream = Color(0xFFF3E9E0)
private val Plum = Kata.plum

/*
 * Every slide is two flat colours, never a gradient: its ground, and a second
 * ink that pops against it for the shapes, the tags and the right answer.
 * The pairs are Kimono's: lacquer with sakura, plum with wood, suō with blush.
 */
private val PopFor = mapOf(
    Kata.urushi to Kata.sakura, Kata.plum to Kata.wood, Kata.suoPad to Kata.wood, Kata.suoDeep to Kata.sakuraWash,
    Kata.suo to Kata.sakuraWash, Kata.sakura to Kata.urushi, Kata.sakuraWash to Kata.suoDeep, Color(0xFFFCF4EF) to Kata.suo,
    Kata.wood to Kata.plum, Kata.moss to Kata.wood, Kata.mossDeep to Kata.sakuraWash,
)

private fun inkOn(c: Color) = if (c.luminance() > .4f) Plum else Cream

private fun toneOf(ground: Color): WrapTone {
    val light = ground.luminance() > .4f
    val pop = PopFor[ground] ?: if (light) Kata.suo else Kata.sakura
    return if (light) WrapTone(true, Plum, Plum.copy(alpha = .75f), Color(0xFFFFFBF7), Kata.suo, pop, inkOn(pop))
    else WrapTone(false, Cream, Cream.copy(alpha = .8f), Plum, Kata.sakuraWash, pop, inkOn(pop))
}

private val LocalTone = staticCompositionLocalOf { toneOf(Kata.urushi) }
private val WrapPaper: Color @Composable get() = LocalTone.current.fg
private val WrapDim: Color @Composable get() = LocalTone.current.dim
private val WrapInk: Color @Composable get() = LocalTone.current.on
private val WrapAccent: Color @Composable get() = LocalTone.current.accent
private val WrapPop: Color @Composable get() = LocalTone.current.pop
private val WrapOnPop: Color @Composable get() = LocalTone.current.onPop

/** A word in Japanese for each kind of slide, written large and faint down the edge. */
private fun kanjiOf(kind: String) = when (kind) {
    "intro" -> "包む"; "rank" -> "番号"; "calendar" -> "日々"; "clock" -> "時間"; "marquee" -> "記録"; "quiz" -> "問題"
    "split" -> "勝負"; "stack" -> "物語"; "chat" -> "会話"; "spotlight" -> "主役"; "countdown" -> "順位"; "graveyard" -> "墓場"
    "shelf" -> "本棚"; "badges" -> "印"; "persona" -> "性格"; "recap" -> "まとめ"; else -> "桜"
}

@Composable
fun WrappedScreen(year: WrappedYear, platform: Platform, back: () -> Unit) {
    val slides = year.slides
    var at by remember { mutableIntStateOf(0) }
    var held by remember { mutableStateOf(false) }
    val played = remember { Animatable(0f) }
    /* Your guesses, by slide: a slide that asks waits for one before it plays on. */
    val answered = remember { mutableStateMapOf<Int, Int>() }
    fun go(to: Int) { if (to < 0) at = 0 else if (to >= slides.size) back() else at = to }
    /* Each slide plays for its seconds, then the next; the last stays until you leave. Held, it waits where it is. */
    LaunchedEffect(at, held, answered[at]) {
        if (at != slides.lastIndex && !held && (!asks(slides[at]) || answered[at] != null)) {
            played.animateTo(1f, tween(((1f - played.value) * msOf(slides[at].kind)).toInt().coerceAtLeast(1), easing = LinearEasing))
            if (played.value >= 1f) go(at + 1)
        }
    }
    LaunchedEffect(at) { played.snapTo(0f) }
    val slide = slides[at]
    val ink by animateColorAsState(inkHex(slide.color), tween(600))
    var pulled by remember { mutableStateOf(0f) }
    var forward by remember { mutableStateOf(true) }
    val tone = toneOf(inkHex(slide.color))

    CompositionLocalProvider(LocalTone provides tone) {
    Box(
        Modifier.fillMaxSize()
            .background(ink)
            .pointerInput(slides.size) {
                detectTapGestures(
                    onPress = { held = true; tryAwaitRelease(); held = false },
                    onTap = { spot -> if (spot.x < size.width / 3f) { forward = false; go(at - 1) } else { forward = true; go(at + 1) } },
                )
            }
            .pointerInput(Unit) {
                detectVerticalDragGestures(onDragEnd = { if (pulled > 160f) back(); pulled = 0f }, onDragCancel = { pulled = 0f }) { _, dy -> pulled = (pulled + dy).coerceAtLeast(0f) }
            }
            .offset { IntOffset(0, (pulled / 2).toInt()) },
    ) {
        Backdrop(at, slide.kind, inkHex(slide.color))
        Column(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing).padding(horizontal = 16.dp, vertical = 8.dp)) {
            /* The bars: one per slide, the one playing filling as it goes. */
            Row(Modifier.fillMaxWidth().height(3.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                val bar = WrapPaper
                slides.indices.forEach { i ->
                    /* The filling one reads the clock only while drawing, so playing never recomposes the screen. */
                    Box(Modifier.weight(1f).fillMaxHeight().clip(CircleShape).background(bar.copy(alpha = .3f)).drawBehind {
                        val fill = when { i < at -> 1f; i == at -> if (at == slides.lastIndex) 1f else played.value; else -> 0f }
                        drawRect(bar, size = Size(size.width * fill, size.height))
                    })
                }
            }
            Row(Modifier.fillMaxWidth().padding(top = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(year.title, style = MaterialTheme.typography.labelLarge, color = WrapPaper, modifier = Modifier.weight(1f))
                Tagged("Experimental")
                Box(Modifier.padding(start = 8.dp).size(36.dp).clip(CircleShape).pointerInput(Unit) { detectTapGestures { back() } }.semantics { contentDescription = "Close" }, contentAlignment = Alignment.Center) {
                    Icon(kimonoIcon("close"), null, tint = WrapPaper, modifier = Modifier.size(20.dp))
                }
            }
            /* Slides arrive differently by kind: some rise, some slide in from the side, some pop. */
            AnimatedContent(at, Modifier.weight(1f).fillMaxWidth(), transitionSpec = {
                val kind = slides[targetState].kind
                val enter = when {
                    kind in setOf("persona", "badges", "rank", "intro") -> fadeIn(tween(300)) + scaleIn(tween(500), initialScale = .7f)
                    kind in setOf("stack", "graveyard", "shelf", "clock", "bento") -> fadeIn(tween(300)) + slideInVertically(tween(450)) { it / 3 }
                    else -> fadeIn(tween(300)) + slideInHorizontally(tween(420)) { if (forward) it / 2 else -it / 2 }
                }
                enter togetherWith fadeOut(tween(180))
            }, label = "slide") { i ->
                val s = slides[i]
                val pick = answered[i]
                val choose: (Int) -> Unit = { c -> if (answered[i] == null) answered[i] = c }
                CompositionLocalProvider(LocalTone provides toneOf(inkHex(s.color))) {
                Box(Modifier.fillMaxSize().padding(horizontal = 8.dp), contentAlignment = Alignment.Center) {
                    Guessing(s, pick, choose) { when (s.kind) {
                        "recap" -> Recap(year, platform)
                        "intro" -> Intro(s)
                        "persona" -> Persona(s)
                        "marquee" -> Marquee(s)
                        "rank" -> Rank(s)
                        "calendar" -> Calendar(s)
                        "clock" -> Clock(s)
                        "quiz" -> Quiz(s, pick, choose)
                        "split" -> Split(s)
                        "stack" -> Stack(s)
                        "bento" -> Bento(s)
                        "chat" -> Chat(s)
                        "spotlight" -> Spotlight(s)
                        "countdown" -> Countdown(s)
                        "graveyard" -> Graveyard(s)
                        "shelf" -> Shelf(s)
                        "badges" -> Badges(s)
                        "top" -> Top(s)
                        else -> Stat(s, poster = true)
                    } }
                }
                }
            }
            if (slide.kind != "recap") Row(Modifier.fillMaxWidth().padding(bottom = 8.dp), horizontalArrangement = Arrangement.Center) {
                Pill("Share", "share") { platform.share(shareOf(year, slide)) }
            }
        }
    }
    }
}

/** What sharing one slide says. */
private fun shareOf(year: WrappedYear, s: WrappedSlide) = listOfNotNull(
    "${s.kicker}${s.big?.let { ": $it" } ?: ""}${s.unit?.let { " ($it)" } ?: ""}", s.line, "— ${year.title} #KimonoWrapped",
).joinToString("\n")

/* ── what moves behind the words ── */

/*
 * The petals are Kimono's inked ones (a wash, a pooled rim, a broken brush
 * edge): far too much to draw dozens of times a frame. Each is painted once
 * into a small picture, and the frames only move the pictures around.
 */
@Composable
private fun petalSprites(): List<ImageBitmap> {
    val density = LocalDensity.current
    return remember(density) {
        val px = with(density) { 40.dp.toPx() }.toInt().coerceAtLeast(8)
        List(6) { k ->
            val bitmap = ImageBitmap(px, px)
            CanvasDrawScope().draw(density, LayoutDirection.Ltr, androidx.compose.ui.graphics.Canvas(bitmap), Size(px.toFloat(), px.toFloat())) {
                translate(px / 2f, px / 2f) { drawInkPetal(InkPetalMark(0x5a4 + k * 7919), px * .92f, 1f) }
            }
            bitmap
        }
    }
}

/**
 * Behind every slide, a bold flat shape in its second colour, springing in as
 * the slide arrives and then moving slowly: a rising sun in the corner, an obi
 * band across it, a giant blossom turning, rings like a cut-through trunk, or
 * (for the big moments) sakura falling. The busiest slides go without.
 */
@Composable
private fun Backdrop(at: Int, kind: String, ground: Color) {
    val pop = WrapPop
    val sprites = petalSprites()
    val t = rememberInfiniteTransition(label = "backdrop")
    val spin = t.animateFloat(0f, 360f, infiniteRepeatable(tween(40_000, easing = LinearEasing)), label = "spin")
    val breathe = t.animateFloat(0f, 1f, infiniteRepeatable(tween(4_000, easing = FastOutSlowInEasing), RepeatMode.Reverse), label = "breathe")
    val flow = t.animateFloat(0f, 1f, infiniteRepeatable(tween(14_000, easing = LinearEasing)), label = "flow")
    val enter = remember(at) { Animatable(0f) }
    LaunchedEffect(at) { enter.animateTo(1f, spring(dampingRatio = .55f, stiffness = 90f)) }
    val style = when (kind) {
        "intro", "badges", "persona", "recap" -> "petals"
        "rank", "quiz", "spotlight" -> "sun"
        "calendar", "chat", "shelf" -> "obi"
        "clock", "countdown", "marquee" -> "rings"
        "stack", "top" -> "hana"
        "split", "bento", "graveyard" -> "none"
        else -> if (at % 2 == 0) "sun" else "hana"
    }
    Canvas(Modifier.fillMaxSize()) {
        val w = size.width
        val h = size.height
        val e = enter.value
        fun fall(count: Int, speed: Float, wind: Float) = repeat(count) { i ->
            val lane = (i * 37 % 100) / 100f
            val f = (flow.value * speed + i * .173f) % 1f
            val x = w * lane + wind * f * w * .5f + sin(((f * 2 + i * .3f) * PI).toFloat()) * 30f
            val y = f * (h + 160f) - 80f
            val px = (24 + i % 4 * 8).dp.toPx().toInt()
            translate(x, y) {
                turned(spin.value * (if (i % 2 == 0) 5f else -4f) + i * 47f, Offset.Zero) {
                    drawImage(sprites[i % sprites.size], dstOffset = IntOffset(-px / 2, -px / 2), dstSize = IntSize(px, px), alpha = e)
                }
            }
        }
        when (style) {
            "sun" -> {
                drawCircle(pop, w * (.56f + .02f * breathe.value) * e, Offset(w * .98f, h * .02f))
                drawCircle(pop, w * .07f * e, Offset(w * .1f, h * .9f))
            }
            "obi" -> turned(-16f, Offset(w * .5f, h * .5f)) {
                val band = w * .34f
                val x = -w + (1f - e) * -w
                drawRect(pop, Offset(x, h * .06f - band / 2), Size(w * 3, band))
                /* Two thin cords along the obi, in the ground colour. */
                drawRect(ground, Offset(x, h * .06f - band * .18f), Size(w * 3, band * .05f))
                drawRect(ground, Offset(x, h * .06f + band * .13f), Size(w * 3, band * .05f))
            }
            "rings" -> {
                val c = Offset(0f, h)
                listOf(.95f, .75f, .55f, .35f).forEachIndexed { k, r ->
                    drawCircle(if (k % 2 == 0) pop else ground, w * r * e * (1f + .015f * breathe.value * (k + 1)), c)
                }
            }
            "hana" -> {
                val c = Offset(w * 1.02f, h * .98f)
                val r = w * .62f * e
                turned(spin.value, c) {
                    repeat(5) { k ->
                        val a = (k * 72f / 180f * PI).toFloat()
                        fun at(x: Float, y: Float) = Offset(c.x + (x * cos(a) - y * sin(a)) * r, c.y + (x * sin(a) + y * cos(a)) * r)
                        val p = Path().apply {
                            val o = at(0f, 0f); moveTo(o.x, o.y)
                            val a1 = at(-.62f, -.22f); val a2 = at(-.7f, -.82f); val a3 = at(-.22f, -.99f); cubicTo(a1.x, a1.y, a2.x, a2.y, a3.x, a3.y)
                            val n = at(0f, -.8f); lineTo(n.x, n.y)
                            val b3 = at(.22f, -.99f); lineTo(b3.x, b3.y)
                            val b2 = at(.7f, -.82f); val b1 = at(.62f, -.22f); cubicTo(b2.x, b2.y, b1.x, b1.y, o.x, o.y)
                            close()
                        }
                        drawPath(p, pop)
                    }
                    drawCircle(ground, r * .16f, c)
                }
            }
            "petals" -> {
                drawCircle(pop, w * .3f * e, Offset(w * .85f, h * .14f))
                fall(16, 2f, .8f)
            }
        }
    }
}

/** A sticker: a five-petalled sakura flower, each petal notched at the tip, turning slowly, with something on it. */
@Composable
private fun Burst(size: Dp, color: Color = WrapPaper, points: Int = 5, content: @Composable () -> Unit) {
    val heart = WrapAccent
    val t = rememberInfiniteTransition(label = "hana")
    val spin = t.animateFloat(0f, 360f, infiniteRepeatable(tween(24_000, easing = LinearEasing)), label = "hanaSpin")
    Box(Modifier.size(size), contentAlignment = Alignment.Center) {
        Canvas(Modifier.fillMaxSize()) {
            val c = Offset(this.size.width / 2, this.size.height / 2)
            val r = this.size.minDimension / 2
            turned(spin.value, c) {
                repeat(5) { k ->
                    val a = (k * 72f / 180f * PI).toFloat()
                    fun at(x: Float, y: Float) = Offset(c.x + (x * cos(a) - y * sin(a)) * r, c.y + (x * sin(a) + y * cos(a)) * r)
                    val p = Path().apply {
                        val o = at(0f, 0f); moveTo(o.x, o.y)
                        val a1 = at(-.62f, -.22f); val a2 = at(-.7f, -.82f); val a3 = at(-.22f, -.99f); cubicTo(a1.x, a1.y, a2.x, a2.y, a3.x, a3.y)
                        val n = at(0f, -.8f); lineTo(n.x, n.y)
                        val b3 = at(.22f, -.99f); lineTo(b3.x, b3.y)
                        val b2 = at(.7f, -.82f); val b1 = at(.62f, -.22f); cubicTo(b2.x, b2.y, b1.x, b1.y, o.x, o.y)
                        close()
                    }
                    drawPath(p, color)
                }
                drawCircle(heart.copy(alpha = .55f), r * .2f, c)
            }
        }
        content()
    }
}

/* ── arriving ── */

/** Comes in after [after] ms: rising from [dy] px below, growing from [scaleFrom], turning from [tilt]°, with a bounce. */
@Composable
private fun Modifier.arrive(after: Int, dy: Float = 70f, scaleFrom: Float = 1f, tilt: Float = 0f): Modifier {
    val p = remember { Animatable(0f) }
    LaunchedEffect(Unit) { delay(after.toLong()); p.animateTo(1f, spring(dampingRatio = .55f, stiffness = 200f)) }
    return graphicsLayer {
        alpha = p.value.coerceIn(0f, 1f)
        translationY = (1f - p.value) * dy
        val s = scaleFrom + (1f - scaleFrom) * p.value
        scaleX = s
        scaleY = s
        rotationZ = (1f - p.value) * tilt
    }
}

/** 0 to 1 over [ms], after [after] ms: for things that fill, count or draw themselves in. */
@Composable
private fun progress(ms: Int, after: Int = 0): Float {
    val p = remember { Animatable(0f) }
    LaunchedEffect(Unit) { delay(after.toLong()); p.animateTo(1f, tween(ms, easing = FastOutSlowInEasing)) }
    return p.value
}

/** Whether [after] ms have passed since the slide came in. */
@Composable
private fun after(ms: Int): Boolean {
    var past by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { delay(ms.toLong()); past = true }
    return past
}

/* The type: Kimono's Mincho at its heaviest for anything big, its rounded gothic, bold, for everything else. */
private val WrapDisplay: FontFamily @Composable get() = FontFamily(Font(Res.font.shippori_mincho_extrabold, FontWeight.ExtraBold))
private val WrapText: FontFamily @Composable get() = FontFamily(Font(Res.font.zen_maru_bold, FontWeight.Bold))

@Composable
private fun Kicker(text: String, modifier: Modifier = Modifier, align: TextAlign = TextAlign.Center) =
    /* A tag in the slide's second colour, square-cornered like a label on a box. */
    Text(
        text.uppercase(), fontFamily = WrapText, fontSize = 13.sp, letterSpacing = 1.6.sp, color = WrapOnPop, textAlign = align,
        modifier = modifier.clip(RoundedCornerShape(4.dp)).background(WrapPop).padding(horizontal = 10.dp, vertical = 5.dp),
    )

/** The size the big words take: a number fills the screen, a long name less so. */
private fun bigSize(text: String) = when {
    text.length <= 4 -> 128.sp
    text.length <= 6 -> 104.sp
    text.length <= 9 -> 80.sp
    text.length <= 16 -> 56.sp
    text.length <= 28 -> 42.sp
    else -> 32.sp
}

private fun grouped(value: Long) = value.toString().reversed().chunked(3).joinToString(",").reversed()

/** A number counts up to itself as the slide comes in; words just arrive. */
@Composable
private fun Counting(text: String, after: Int = 0): String {
    val target = text.replace(",", "").toLongOrNull() ?: return text
    val shown = progress(1_400, after)
    return grouped((target * shown).toLong())
}

@Composable
private fun Big(text: String, modifier: Modifier = Modifier, align: TextAlign = TextAlign.Center, scale: Float = 1f, after: Int = 0) {
    val size = bigSize(text) * scale
    Text(
        Counting(text, after), style = TextStyle(fontFamily = WrapDisplay, fontSize = size, lineHeight = size * .92f, letterSpacing = -(size * .045f), fontWeight = FontWeight.ExtraBold),
        color = WrapPaper, textAlign = align, maxLines = 3, overflow = TextOverflow.Ellipsis, modifier = modifier,
    )
}

@Composable
private fun Under(text: String, modifier: Modifier = Modifier, align: TextAlign = TextAlign.Center) =
    Text(text, fontFamily = WrapText, fontSize = 17.sp, lineHeight = 22.sp, color = WrapDim, textAlign = align, modifier = modifier)

@Composable
private fun Line(text: String, modifier: Modifier = Modifier, align: TextAlign = TextAlign.Center) =
    Text(text, fontFamily = WrapText, fontSize = 21.sp, lineHeight = 27.sp, color = WrapPaper, textAlign = align, modifier = modifier.padding(horizontal = 4.dp))

/* ── the slides ── */

/** The year, digit by digit, dropping in. */
@Composable
private fun Intro(s: WrappedSlide) {
    val t = rememberInfiniteTransition(label = "intro")
    val wobble = t.animateFloat(-4f, 4f, infiniteRepeatable(tween(1_800, easing = FastOutSlowInEasing), RepeatMode.Reverse), label = "wobble")
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(20.dp)) {
        Kicker(s.kicker, Modifier.arrive(0))
        Row {
            (s.big ?: "").forEachIndexed { i, c ->
                Text(
                    c.toString(), fontSize = 110.sp, fontWeight = FontWeight.Bold, color = WrapPaper,
                    style = MaterialTheme.typography.displayLarge.copy(fontFamily = WrapDisplay),
                    modifier = Modifier.arrive(200 + i * 160, dy = -260f, scaleFrom = .4f, tilt = if (i % 2 == 0) -30f else 30f).graphicsLayer { rotationZ = if (i % 2 == 0) wobble.value else -wobble.value },
                )
            }
        }
        /* The year again in kanji, and the seal: 包, to wrap. */
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp), modifier = Modifier.arrive(900)) {
            Text(kanjiYear(s.big ?: "") + "年", style = MaterialTheme.typography.headlineMedium, color = WrapDim, letterSpacing = 6.sp)
            Hanko("包", 52.dp, Modifier.arrive(1_300, scaleFrom = 2.4f, tilt = -30f))
        }
        Line(s.line, Modifier.arrive(1_100))
    }
}

private fun kanjiYear(digits: String) = digits.map { c -> c.digitToIntOrNull()?.let { "〇一二三四五六七八九"[it] } ?: c }.joinToString("")

/** A red seal stamp, as on a letter: a character in a square, a little crooked. */
@Composable
private fun Hanko(text: String, size: Dp, modifier: Modifier = Modifier) {
    val red = if (LocalTone.current.light) Kata.suo else Kata.sakura
    Box(modifier.size(size).rotate(-8f).clip(RoundedCornerShape(size / 8)).border(3.dp, red, RoundedCornerShape(size / 8)).background(red.copy(alpha = .12f)), contentAlignment = Alignment.Center) {
        Text(text, fontSize = (size.value * .52f).sp, color = red, style = MaterialTheme.typography.displaySmall)
    }
}

/** A number on its own, centred, or poster-style down the left. */
@Composable
private fun Stat(s: WrappedSlide, poster: Boolean) {
    val align = if (poster) Alignment.Start else Alignment.CenterHorizontally
    val text = if (poster) TextAlign.Start else TextAlign.Center
    Column(Modifier.fillMaxWidth(), horizontalAlignment = align, verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Kicker(s.kicker, Modifier.arrive(0), text)
        s.image?.let { Cover(it, 168.dp, round = true, modifier = Modifier.arrive(150, scaleFrom = .6f)) }
        s.big?.let { Big(it, Modifier.arrive(150, dy = 0f, scaleFrom = 1.4f), text) }
        s.unit?.let { Under(it, Modifier.arrive(500), text) }
        Line(s.line, Modifier.arrive(800), text)
        s.items.forEachIndexed { i, item -> ItemRow(item, Modifier.arrive(1_100 + i * 200)) }
    }
}

@Composable
private fun ItemRow(item: WrappedItem, modifier: Modifier = Modifier) {
    Row(modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(WrapPaper.copy(alpha = .1f)).padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
        item.image?.let { Cover(it, 40.dp, round = false); Spacer(Modifier.width(10.dp)) }
        item.count?.let { Text(it, fontSize = 22.sp, color = WrapPaper, modifier = Modifier.padding(end = 12.dp)) }
        Column(Modifier.weight(1f)) {
            Text(item.title, style = MaterialTheme.typography.titleSmall, color = WrapPaper, maxLines = 1, overflow = TextOverflow.Ellipsis)
            item.subtitle?.takeIf { it.isNotBlank() }?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = WrapDim, maxLines = 2, overflow = TextOverflow.Ellipsis) }
        }
    }
}

/** The big number on a turning sticker, with the slide's name racing across the screen behind it. */
@Composable
private fun Marquee(s: WrappedSlide) {
    val t = rememberInfiniteTransition(label = "marquee")
    val run = t.animateFloat(0f, 1f, infiniteRepeatable(tween(9_000, easing = LinearEasing)), label = "run")
    val word = (s.unit?.substringBefore(" ·")?.uppercase() ?: s.kicker.uppercase())
    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        Column(Modifier.fillMaxSize().clipToBounds(), verticalArrangement = Arrangement.SpaceEvenly) {
            repeat(5) { row ->
                val dir = if (row % 2 == 0) -1f else 1f
                Text(
                    List(8) { word }.joinToString("  ✦  "), maxLines = 1, softWrap = false, fontSize = 44.sp, fontWeight = FontWeight.Bold,
                    color = WrapPaper.copy(alpha = if (row == 2) .0f else .1f), style = MaterialTheme.typography.displaySmall.copy(fontFamily = WrapDisplay),
                    modifier = Modifier.wrapContentWidth(Alignment.Start, unbounded = true).graphicsLayer { translationX = dir * run.value * 1_400f - if (dir > 0) 1_400f else 0f },
                )
            }
        }
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Kicker(s.kicker, Modifier.arrive(0))
            Box(Modifier.arrive(200, scaleFrom = .2f, tilt = -40f)) {
                Burst(260.dp, color = WrapPop) {
                    Text(
                        Counting(s.big ?: "", 300), fontSize = bigSize(s.big ?: "") * .5f, fontWeight = FontWeight.ExtraBold, color = WrapOnPop, letterSpacing = (-2).sp,
                        style = MaterialTheme.typography.displayLarge.copy(fontFamily = WrapDisplay), textAlign = TextAlign.Center, maxLines = 1,
                    )
                }
            }
            s.unit?.let { Under(it, Modifier.arrive(700)) }
            Line(s.line, Modifier.arrive(1_000))
        }
    }
}

/** Your member number, counting down from everyone to you, and a dot for each of you. */
@Composable
private fun Rank(s: WrappedSlide) {
    val mine = s.big?.removePrefix("#")?.toLongOrNull()
    val everyone = s.from?.toLong() ?: mine ?: 1L
    val fall = progress(1_800, 300)
    val shown = if (mine == null) s.big ?: "" else "#${everyone - ((everyone - mine) * fall).toLong()}"
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(18.dp)) {
        Kicker(s.kicker, Modifier.arrive(0))
        Text(shown, fontSize = 120.sp, fontWeight = FontWeight.Bold, color = WrapPaper, style = MaterialTheme.typography.displayLarge.copy(fontFamily = WrapDisplay), modifier = Modifier.arrive(100, scaleFrom = 1.6f))
        if (mine != null && everyone in 2L..60L) {
            /* Everyone on this Kimono, in the order they came; you light up. */
            Row(horizontalArrangement = Arrangement.spacedBy(5.dp), modifier = Modifier.widthIn(max = 320.dp)) {
                (1..min(everyone, 20L)).forEach { k ->
                    Box(Modifier.size(if (k == mine) 16.dp else 10.dp).arrive(400 + k.toInt() * 60, scaleFrom = 0f).clip(CircleShape).background(if (k == mine) WrapPaper else WrapPaper.copy(alpha = .3f)))
                }
            }
        }
        s.unit?.let { Under(it, Modifier.arrive(1_200)) }
        Line(s.line, Modifier.arrive(1_600))
    }
}

/** Every day of the year as a dot, the ones you showed up on lighting up in order. */
@Composable
private fun Calendar(s: WrappedSlide) {
    val lit = remember(s.grid) { s.grid.toHashSet() }
    val sweep = progress(2_600, 300)
    val fg = WrapPaper
    val accent = WrapAccent
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Kicker(s.kicker, Modifier.arrive(0))
        BoxWithConstraints(Modifier.fillMaxWidth().arrive(100)) {
            val cols = 21
            val rows = 18
            val cell = maxWidth / cols
            Canvas(Modifier.fillMaxWidth().height(cell * rows)) {
                val c = size.width / cols
                for (d in 0 until 366) {
                    val center = Offset((d % cols + .5f) * c, (d / cols + .5f) * c)
                    val reached = d / 366f <= sweep
                    if (d in lit && reached) { drawCircle(accent.copy(alpha = .5f), c * .48f, center); drawCircle(fg, c * .3f, center) }
                    else drawCircle(fg.copy(alpha = if (reached) .14f else .05f), c * .2f, center)
                }
            }
        }
        Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Big(s.big ?: "", scale = .8f, after = 300)
            Text("days", style = MaterialTheme.typography.headlineSmall, color = WrapDim, modifier = Modifier.padding(bottom = 14.dp))
        }
        s.unit?.let { Under(it.substringAfter("· ", it), Modifier.arrive(1_800)) }
        Line(s.line, Modifier.arrive(2_400))
    }
}

/** The day's 24 hours as bars growing up from the floor; your busiest one in full colour. */
@Composable
private fun Clock(s: WrappedSlide) {
    val grow = progress(1_600, 300)
    val most = s.items.maxOfOrNull { it.value ?: 0.0 }?.takeIf { it > 0 } ?: 1.0
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Kicker(s.kicker, Modifier.arrive(0))
        Big(s.big ?: "", Modifier.arrive(1_200, scaleFrom = 1.8f))
        Row(Modifier.fillMaxWidth().height(170.dp), horizontalArrangement = Arrangement.spacedBy(3.dp), verticalAlignment = Alignment.Bottom) {
            s.items.forEachIndexed { i, item ->
                val share = ((item.value ?: 0.0) / most).toFloat()
                val mine = ((grow * 1.6f - i / 24f * .6f).coerceIn(0f, 1f))
                Box(
                    Modifier.weight(1f).fillMaxHeight((.04f + .96f * share) * mine).clip(RoundedCornerShape(topStart = 4.dp, topEnd = 4.dp))
                        .background(if (item.hit) WrapPaper else WrapPaper.copy(alpha = .28f)),
                )
            }
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            listOf("12am", "6am", "12pm", "6pm", "11pm").forEach { Text(it, style = MaterialTheme.typography.labelSmall, color = WrapDim) }
        }
        s.unit?.let { Under(it, Modifier.arrive(1_600)) }
        Line(s.line, Modifier.arrive(2_000))
    }
}

/** Whether a slide asks you something before it plays on. */
private fun asks(s: WrappedSlide) = s.question != null && (s.kind == "quiz" || s.choices.isNotEmpty())

private fun verdict(s: WrappedSlide, right: Boolean): String {
    val k = (s.question ?: "").length
    return if (right) listOf("called it 👀", "ok you know yourself", "correct, sadly")[k % 3]
    else listOf("nope 💀", "not even close", "wrong, but we love the confidence")[k % 3]
}

/** One answer to tap: lights up if it's right once you've picked, fades (and tips over) if it isn't. */
@Composable
private fun Answer(item: WrappedItem, i: Int, pick: Int?, choose: (Int) -> Unit, size: androidx.compose.ui.unit.TextUnit = 24.sp) {
    val shown = pick != null
    val gone = remember { Animatable(0f) }
    LaunchedEffect(shown) { if (shown) gone.animateTo(1f, tween(600, easing = FastOutSlowInEasing)) }
    val right = item.hit
    val mine = pick == i
    Box(
        Modifier.fillMaxWidth().arrive(400 + i * 250, dy = 0f, scaleFrom = .7f)
            .graphicsLayer {
                val g = gone.value
                if (shown && !right) { alpha = 1f - .7f * g; translationY = g * 30f; rotationZ = g * (if (i % 2 == 0) -5f else 5f) }
                if (shown && right) { val k = 1f + .06f * g; scaleX = k; scaleY = k }
            }
            .clip(CircleShape)
            .background(if (shown && right) WrapPop else WrapPaper.copy(alpha = .12f))
            .border(if (mine) 3.dp else 1.5.dp, WrapPaper.copy(alpha = if (mine) .9f else .45f), CircleShape)
            .pointerInput(pick) { detectTapGestures { if (pick == null) choose(i) } }
            .padding(vertical = 14.dp, horizontal = 16.dp),
        contentAlignment = Alignment.Center,
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(
                (if (shown && right) "✓  " else if (shown && mine) "✗  " else "") + item.title, fontSize = size, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center,
                style = MaterialTheme.typography.headlineSmall.copy(fontFamily = WrapDisplay), color = if (shown && right) WrapOnPop else WrapPaper, maxLines = 2, overflow = TextOverflow.Ellipsis,
            )
            item.subtitle?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = if (shown && right) WrapOnPop.copy(alpha = .75f) else WrapDim) }
        }
    }
}

/**
 * A slide that asks first: the question and its answers, then (once you tap
 * one, and a beat to see if you were right) the slide itself. Back on a slide
 * you've answered, it goes straight to the slide.
 */
@Composable
private fun Guessing(s: WrappedSlide, pick: Int?, choose: (Int) -> Unit, content: @Composable () -> Unit) {
    if (s.kind == "quiz" || s.question == null || s.choices.isEmpty()) { content(); return }
    var past by remember { mutableStateOf(pick != null) }
    LaunchedEffect(pick) { if (pick != null && !past) { delay(1_600); past = true } }
    if (past) { content(); return }
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Kicker(s.kicker, Modifier.arrive(0))
        Text(s.question, style = MaterialTheme.typography.headlineMedium.copy(fontFamily = WrapDisplay, fontWeight = FontWeight.Bold), color = WrapPaper, textAlign = TextAlign.Center, modifier = Modifier.arrive(150))
        Spacer(Modifier.height(6.dp))
        s.choices.forEachIndexed { i, item -> Answer(item, i, pick, choose, 22.sp) }
        Spacer(Modifier.height(6.dp))
        if (pick == null) Text("tap your guess", style = MaterialTheme.typography.labelLarge, color = WrapDim, modifier = Modifier.arrive(900))
        else Line(verdict(s, s.choices.getOrNull(pick)?.hit == true), Modifier.arrive(0, scaleFrom = 1.6f))
    }
}

/** A guess first: three answers, you tap one, the real one lights up and the others fall away. */
@Composable
private fun Quiz(s: WrappedSlide, pick: Int?, choose: (Int) -> Unit) {
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Kicker(s.kicker, Modifier.arrive(0))
        Text(s.question ?: s.kicker, style = MaterialTheme.typography.headlineMedium.copy(fontFamily = WrapDisplay, fontWeight = FontWeight.Bold), color = WrapPaper, textAlign = TextAlign.Center, modifier = Modifier.arrive(150))
        Column(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            s.items.forEachIndexed { i, item -> Answer(item, i, pick, choose, 30.sp) }
        }
        if (pick == null) Text("tap your guess", style = MaterialTheme.typography.labelLarge, color = WrapDim, modifier = Modifier.arrive(1_200))
        else {
            Line(verdict(s, s.items.getOrNull(pick)?.hit == true), Modifier.arrive(0, scaleFrom = 1.6f))
            s.unit?.let { Under(it, Modifier.arrive(500)) }
            Line(s.line, Modifier.arrive(900))
        }
    }
}

/** Two numbers sharing the screen; the bigger one pushes the other aside. */
@Composable
private fun Split(s: WrappedSlide) {
    val a = s.items.getOrNull(0)
    val b = s.items.getOrNull(1)
    if (a == null || b == null) { Stat(s, poster = false); return }
    val total = ((a.value ?: 0.0) + (b.value ?: 0.0)).takeIf { it > 0 } ?: 1.0
    val target = ((a.value ?: 0.0) / total).toFloat().coerceIn(.28f, .72f)
    val push = progress(1_400, 700)
    val top = .5f + (target - .5f) * push
    Column(Modifier.fillMaxSize(), horizontalAlignment = Alignment.CenterHorizontally) {
        Kicker(s.kicker, Modifier.arrive(0).padding(vertical = 8.dp))
        Column(Modifier.weight(1f).fillMaxWidth().clip(RoundedCornerShape(28.dp))) {
            Half(a, Modifier.weight(top).fillMaxWidth().background(WrapPaper.copy(alpha = .14f)), 200)
            Half(b, Modifier.weight(1f - top).fillMaxWidth().background(Color.Black.copy(alpha = .22f)), 450)
        }
        Line(s.line, Modifier.arrive(1_800).padding(vertical = 14.dp))
    }
}

@Composable
private fun Half(item: WrappedItem, modifier: Modifier, after: Int) {
    Box(modifier, contentAlignment = Alignment.Center) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp), modifier = Modifier.arrive(after, scaleFrom = .5f)) {
            Text(item.title, fontSize = if (item.hit) 64.sp else 44.sp)
            Column {
                Text(Counting(item.count ?: "", after), fontSize = if (item.hit) 56.sp else 38.sp, fontWeight = FontWeight.Bold, color = WrapPaper, style = MaterialTheme.typography.displayMedium.copy(fontFamily = WrapDisplay))
                item.subtitle?.let { Text(it, style = MaterialTheme.typography.titleSmall, color = WrapDim) }
            }
        }
    }
}

/**
 * A little story in slabs: each line on a block of the second colour, swinging
 * in from its own side, crooked; the last one the other way round and biggest.
 */
@Composable
private fun Stack(s: WrappedSlide) {
    val lines = s.items.ifEmpty { listOfNotNull(s.big?.let { WrappedItem(it, hit = true) }) }
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Kicker(s.kicker, Modifier.arrive(0), TextAlign.Start)
        Spacer(Modifier.height(6.dp))
        lines.forEachIndexed { i, item ->
            val last = item.hit || i == lines.lastIndex
            val right = i % 2 == 1
            Row(Modifier.fillMaxWidth(), horizontalArrangement = if (right) Arrangement.End else Arrangement.Start) {
                Text(
                    item.title, fontFamily = WrapDisplay, fontWeight = FontWeight.ExtraBold,
                    fontSize = if (last) 44.sp else 32.sp, lineHeight = if (last) 46.sp else 34.sp, letterSpacing = (-1).sp,
                    color = if (last) WrapInk else WrapOnPop,
                    modifier = Modifier.widthIn(max = 330.dp)
                        .arrive(300 + i * 850, dy = 0f, scaleFrom = if (last) 1.8f else 1.1f, tilt = if (right) 12f else -12f)
                        .graphicsLayer { rotationZ = if (last) -3f else if (right) 2f else -2f }
                        .background(if (last) WrapPaper else WrapPop, RoundedCornerShape(6.dp))
                        .padding(horizontal = 14.dp, vertical = 8.dp),
                )
            }
        }
        Spacer(Modifier.height(10.dp))
        Line(s.line, Modifier.arrive(500 + lines.size * 850), TextAlign.Start)
    }
}

/**
 * A few numbers as tiles, like a bento box: the first across the whole width,
 * the rest two by two, alternating the slide's two colours, each landing a
 * little crooked; the punchline (the hit item) underneath, big.
 */
@Composable
private fun Bento(s: WrappedSlide) {
    val tiles = s.items.filter { !it.hit }.take(5)
    val punch = s.items.firstOrNull { it.hit }
    val pop = WrapPop
    val paper = WrapPaper
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Kicker(s.kicker, Modifier.arrive(0), TextAlign.Start)
        Spacer(Modifier.height(4.dp))
        tiles.firstOrNull()?.let { Tile(it, pop, inkOn(pop), Modifier.fillMaxWidth().height(150.dp), 0, wide = true) }
        tiles.drop(1).chunked(2).forEachIndexed { row, pair ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                pair.forEachIndexed { k, item ->
                    val n = 1 + row * 2 + k
                    val fill = if (n % 2 == 1) paper else pop
                    Tile(item, fill, if (fill == paper) WrapInk else inkOn(pop), Modifier.weight(1f).height(124.dp), n)
                }
                if (pair.size == 1) Spacer(Modifier.weight(1f))
            }
        }
        punch?.let {
            Text(
                it.title, fontFamily = WrapDisplay, fontWeight = FontWeight.ExtraBold, fontSize = 40.sp, lineHeight = 42.sp, letterSpacing = (-1.5).sp, color = WrapPaper,
                modifier = Modifier.padding(top = 6.dp).arrive(400 + tiles.size * 300, dy = 0f, scaleFrom = 1.7f, tilt = -6f),
            )
        }
        Line(s.line, Modifier.arrive(800 + tiles.size * 300), TextAlign.Start)
    }
}

@Composable
private fun Tile(item: WrappedItem, fill: Color, ink: Color, modifier: Modifier, n: Int, wide: Boolean = false) {
    Column(
        modifier.arrive(250 + n * 300, dy = 80f, scaleFrom = .6f, tilt = if (n % 2 == 0) -8f else 8f).clip(RoundedCornerShape(20.dp)).background(fill).padding(16.dp),
        verticalArrangement = Arrangement.Bottom,
    ) {
        Text(
            Counting(item.title, 250 + n * 300), fontFamily = WrapDisplay, fontWeight = FontWeight.ExtraBold, color = ink, maxLines = 1, overflow = TextOverflow.Ellipsis,
            fontSize = if (wide) 76.sp else if (item.title.length > 6) 34.sp else 52.sp, lineHeight = if (wide) 72.sp else 52.sp, letterSpacing = (-2).sp,
        )
        item.subtitle?.let { Text(it, fontFamily = WrapText, fontSize = 15.sp, color = ink.copy(alpha = .8f), maxLines = 2, overflow = TextOverflow.Ellipsis) }
    }
}

/** Your longest chat, replayed: bubbles popping up, then its name as the last message. */
@Composable
private fun Chat(s: WrappedSlide) {
    val widths = listOf(.62f, .44f, .7f, .35f, .55f, .4f)
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Kicker(s.kicker, Modifier.arrive(0).fillMaxWidth())
        Spacer(Modifier.height(6.dp))
        widths.forEachIndexed { i, w ->
            val you = i % 2 == 1
            Row(Modifier.fillMaxWidth(), horizontalArrangement = if (you) Arrangement.End else Arrangement.Start) {
                Box(
                    Modifier.fillMaxWidth(w).height(30.dp).arrive(200 + i * 300, dy = 30f, scaleFrom = .3f)
                        .clip(RoundedCornerShape(16.dp, 16.dp, if (you) 4.dp else 16.dp, if (you) 16.dp else 4.dp))
                        .background(if (you) WrapPaper.copy(alpha = .5f) else WrapPaper.copy(alpha = .15f)),
                )
            }
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
            Text(
                s.big ?: "", style = MaterialTheme.typography.headlineSmall.copy(fontFamily = WrapDisplay, fontWeight = FontWeight.Bold), color = WrapInk,
                modifier = Modifier.widthIn(max = 300.dp).arrive(2_200, scaleFrom = .2f, tilt = 10f).clip(RoundedCornerShape(22.dp, 22.dp, 4.dp, 22.dp)).background(WrapPaper).padding(horizontal = 18.dp, vertical = 14.dp),
            )
        }
        s.unit?.let { Under("× $it", Modifier.fillMaxWidth().arrive(2_700), TextAlign.End) }
        Spacer(Modifier.height(6.dp))
        Line(s.line, Modifier.arrive(3_100))
    }
}

/** A cover (or a big initial) under turning rays, floating gently. */
@Composable
private fun Spotlight(s: WrappedSlide) {
    val t = rememberInfiniteTransition(label = "spot")
    val bob = t.animateFloat(-10f, 10f, infiniteRepeatable(tween(2_200, easing = FastOutSlowInEasing), RepeatMode.Reverse), label = "bob")
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Kicker(s.kicker, Modifier.arrive(0))
        Box(Modifier.arrive(200, scaleFrom = .3f, tilt = 25f).graphicsLayer { translationY = bob.value }, contentAlignment = Alignment.Center) {
            val image = s.image
            if (image != null) Cover(image, 210.dp, round = false)
            else Box(Modifier.size(210.dp).rotate(-6f).clip(RoundedCornerShape(36.dp)).background(WrapPaper), contentAlignment = Alignment.Center) {
                Text((s.big ?: "?").take(1).uppercase(), fontSize = 130.sp, fontWeight = FontWeight.Bold, color = inkFor(s), style = MaterialTheme.typography.displayLarge.copy(fontFamily = WrapDisplay))
            }
        }
        s.big?.let { Big(it, Modifier.arrive(700), scale = .8f) }
        s.unit?.let { Under(it, Modifier.arrive(1_000)) }
        Line(s.line, Modifier.arrive(1_300))
    }
}

@Composable
private fun inkFor(s: WrappedSlide) = inkHex(s.color)

/** A top five counted down from five, a record spinning above, number one landing last. */
@Composable
private fun Countdown(s: WrappedSlide) {
    val t = rememberInfiniteTransition(label = "vinyl")
    val spin = t.animateFloat(0f, 360f, infiniteRepeatable(tween(4_000, easing = LinearEasing)), label = "vinylSpin")
    val items = s.items.take(5)
    val step = 700
    val landed = after(400 + items.size * step)
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Kicker(s.kicker, Modifier.arrive(0))
        Box(Modifier.size(150.dp).arrive(100, scaleFrom = .4f).graphicsLayer { rotationZ = spin.value }, contentAlignment = Alignment.Center) {
            Canvas(Modifier.fillMaxSize()) {
                drawCircle(Color(0xFF111111))
                repeat(6) { k -> drawCircle(Color.White.copy(alpha = .06f), size.minDimension / 2 * (.5f + k * .08f), style = Stroke(1.5f)) }
            }
            val cover = s.image
            if (cover != null) Cover(cover, 64.dp, round = true) else Box(Modifier.size(64.dp).clip(CircleShape).background(inkFor(s)))
            Box(Modifier.size(8.dp).clip(CircleShape).background(WrapPaper))
        }
        Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            items.forEachIndexed { i, item ->
                val first = i == 0
                val win = first && landed
                Row(
                    Modifier.fillMaxWidth().arrive(400 + (items.lastIndex - i) * step, dy = 0f, scaleFrom = if (first) 1.6f else .8f)
                        .graphicsLayer { if (win) { scaleX = 1.04f; scaleY = 1.04f } }
                        .clip(RoundedCornerShape(14.dp)).background(if (win) WrapPaper else WrapPaper.copy(alpha = .1f)).padding(10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text("${i + 1}", fontSize = 26.sp, fontWeight = FontWeight.Bold, color = if (win) WrapInk else WrapPaper, modifier = Modifier.width(34.dp))
                    item.image?.let { Cover(it, 36.dp, round = false); Spacer(Modifier.width(8.dp)) }
                    Column(Modifier.weight(1f)) {
                        Text(item.title.substringAfter(". "), style = MaterialTheme.typography.titleSmall, color = if (win) WrapInk else WrapPaper, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        item.subtitle?.takeIf { it.isNotBlank() }?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = if (win) WrapInk.copy(alpha = .7f) else WrapDim, maxLines = 1, overflow = TextOverflow.Ellipsis) }
                    }
                    item.count?.let { Text(it, style = MaterialTheme.typography.labelMedium, color = if (win) WrapInk else WrapDim) }
                }
            }
        }
        if (landed) Line(s.line, Modifier.arrive(300))
    }
}

/** One tombstone per show you watched a single episode of, rising from the ground. */
@Composable
private fun Graveyard(s: WrappedSlide) {
    val t = rememberInfiniteTransition(label = "graves")
    val sway = t.animateFloat(-2f, 2f, infiniteRepeatable(tween(2_600, easing = FastOutSlowInEasing), RepeatMode.Reverse), label = "sway")
    val stones = s.items.take(6)
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Kicker(s.kicker, Modifier.arrive(0))
        Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.arrive(100)) {
            Big(s.big ?: "", scale = .9f)
            s.unit?.let { Text(it, style = MaterialTheme.typography.titleMedium, color = WrapDim, modifier = Modifier.widthIn(max = 180.dp).padding(bottom = 14.dp)) }
        }
        stones.chunked(3).forEachIndexed { row, three ->
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.Bottom) {
                three.forEachIndexed { k, item ->
                    val i = row * 3 + k
                    Column(
                        Modifier.width(98.dp).height(if (i % 2 == 0) 128.dp else 116.dp).arrive(600 + i * 380, dy = 260f).graphicsLayer { rotationZ = if (i % 2 == 0) sway.value else -sway.value }
                            .clip(RoundedCornerShape(topStart = 49.dp, topEnd = 49.dp, bottomStart = 4.dp, bottomEnd = 4.dp)).background(WrapPaper.copy(alpha = .88f)).padding(8.dp),
                        horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center,
                    ) {
                        Text("RIP", fontSize = 18.sp, fontWeight = FontWeight.Bold, color = WrapInk.copy(alpha = .55f))
                        Text(item.title, style = MaterialTheme.typography.labelMedium, color = WrapInk, textAlign = TextAlign.Center, maxLines = 3, overflow = TextOverflow.Ellipsis)
                        Text("S1 · E1", style = MaterialTheme.typography.labelSmall, color = WrapInk.copy(alpha = .55f))
                    }
                }
            }
        }
        Box(Modifier.fillMaxWidth(.9f).height(6.dp).clip(CircleShape).background(WrapPaper.copy(alpha = .3f)))
        Line(s.line, Modifier.arrive(900 + stones.size * 380))
    }
}

/** The books you read as spines on a shelf, dropping into place. */
@Composable
private fun Shelf(s: WrappedSlide) {
    val shades = listOf(1f, .75f, .9f, .6f, .85f, .7f)
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Kicker(s.kicker, Modifier.arrive(0))
        Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            s.items.take(6).forEachIndexed { i, item ->
                val tall = (170 + (item.title.length * 7 % 50)).dp
                Box(
                    Modifier.width(44.dp).height(tall).arrive(300 + i * 280, dy = -500f, tilt = if (i % 2 == 0) 14f else -14f)
                        .rotate(if (i == 5) 6f else 0f)
                        .clip(RoundedCornerShape(5.dp)).background(WrapPaper.copy(alpha = shades[i % shades.size])),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        item.title, style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Bold), color = WrapInk, maxLines = 1, overflow = TextOverflow.Ellipsis,
                        textAlign = TextAlign.Center, modifier = Modifier.requiredSize(width = tall - 16.dp, height = 24.dp).rotate(-90f),
                    )
                }
            }
        }
        Box(Modifier.fillMaxWidth(.85f).height(8.dp).clip(RoundedCornerShape(2.dp)).background(WrapPaper.copy(alpha = .45f)))
        Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Big(s.big ?: "", scale = .8f, after = 400)
            s.unit?.let { Text(it, style = MaterialTheme.typography.titleMedium, color = WrapDim, modifier = Modifier.widthIn(max = 200.dp).padding(bottom = 12.dp)) }
        }
        Line(s.line, Modifier.arrive(600 + s.items.size * 280))
    }
}

/** Badges slapped on like stickers, one after another. */
@Composable
private fun Badges(s: WrappedSlide) {
    val tilts = listOf(-8f, 6f, -4f, 9f)
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Kicker(s.kicker, Modifier.arrive(0))
        s.items.forEachIndexed { i, item ->
            val left = i % 2 == 0
            Row(
                Modifier.fillMaxWidth().padding(start = if (left) 0.dp else 36.dp, end = if (left) 36.dp else 0.dp)
                    .arrive(300 + i * 750, dy = 0f, scaleFrom = 2.6f, tilt = tilts[i % tilts.size] * 3).rotate(tilts[i % tilts.size])
                    .clip(RoundedCornerShape(24.dp)).background(WrapPaper).padding(12.dp),
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Burst(62.dp, color = inkFor(s), points = 10) { Text(item.count ?: "★", fontSize = 28.sp) }
                Column(Modifier.weight(1f)) {
                    Text(item.title, style = MaterialTheme.typography.titleMedium.copy(fontFamily = WrapDisplay, fontWeight = FontWeight.Bold), color = WrapInk)
                    item.subtitle?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = WrapInk.copy(alpha = .7f), maxLines = 3, overflow = TextOverflow.Ellipsis) }
                }
            }
        }
        Line(s.line, Modifier.arrive(500 + s.items.size * 750))
    }
}

/** A list, each row arriving after the one before. */
@Composable
private fun Top(s: WrappedSlide) {
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Kicker(s.kicker, Modifier.arrive(0))
        s.image?.let { Cover(it, 150.dp, round = false, modifier = Modifier.arrive(100, scaleFrom = .6f)) }
        s.big?.let { Big(it, Modifier.arrive(150), scale = .8f) }
        s.unit?.let { Under(it, Modifier.arrive(400)) }
        Line(s.line, Modifier.arrive(600))
        s.items.forEachIndexed { i, item -> ItemRow(item, Modifier.arrive(900 + i * 350, dy = 0f, scaleFrom = .8f, tilt = if (i % 2 == 0) -3f else 3f)) }
    }
}

/** Who you were: the badge slapped on a turning sticker, then the name typed out. */
@Composable
private fun Persona(s: WrappedSlide) {
    val big = s.big ?: ""
    val badge = big.substringBefore(" ", "").takeIf { big.contains(" ") } ?: "✨"
    val name = if (big.contains(" ")) big.substringAfter(" ") else big
    val typed = progress(name.length * 70, 1_500)
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(20.dp)) {
        Kicker(s.kicker, Modifier.arrive(0))
        Box(Modifier.arrive(600, scaleFrom = 3f, tilt = -60f)) {
            Burst(200.dp, color = WrapPop) { Text(badge, fontSize = 84.sp) }
        }
        Text(
            name.take((name.length * typed).toInt().coerceAtLeast(0)), style = MaterialTheme.typography.displaySmall.copy(fontFamily = WrapDisplay, fontWeight = FontWeight.Bold),
            color = WrapPaper, textAlign = TextAlign.Center, modifier = Modifier.heightIn(min = 48.dp),
        )
        Line(s.line, Modifier.arrive(1_700 + name.length * 70))
    }
}

/** The last slide: the year on one card, to screenshot or share. */
@Composable
private fun Recap(year: WrappedYear, platform: Platform) {
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Column(
            Modifier.fillMaxWidth().arrive(0, dy = 300f, tilt = -6f).clip(RoundedCornerShape(28.dp)).background(Kata.paperLift).padding(22.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                KimonoBranch(26.dp)
                Text("Wrapped ${year.year}", style = MaterialTheme.typography.titleLarge.copy(fontFamily = WrapDisplay), color = Plum, modifier = Modifier.weight(1f))
                CompositionLocalProvider(LocalTone provides toneOf(Kata.paperLift)) { Hanko("包", 40.dp, Modifier.arrive(900, scaleFrom = 2.6f, tilt = -40f)) }
            }
            year.recap.firstOrNull { it.label == "Personality" }?.let {
                Text(it.value, style = MaterialTheme.typography.headlineSmall.copy(fontFamily = WrapDisplay), color = Kata.suoDeep, modifier = Modifier.arrive(400, scaleFrom = 1.5f))
            }
            /* Two across: label small above, value large. */
            year.recap.filter { it.label != "Personality" }.chunked(2).forEachIndexed { row, pair ->
                Row(Modifier.fillMaxWidth().arrive(600 + row * 150, dy = 30f), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    pair.forEach { r ->
                        Column(Modifier.weight(1f)) {
                            Text(r.label, style = MaterialTheme.typography.labelSmall, color = Kata.faint)
                            Text(r.value, style = MaterialTheme.typography.titleMedium, color = Plum, maxLines = 2, overflow = TextOverflow.Ellipsis)
                        }
                    }
                    if (pair.size == 1) Spacer(Modifier.weight(1f))
                }
            }
        }
        Line("that's a wrap. same time next year? 🌸", Modifier.arrive(1_200))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp), modifier = Modifier.arrive(1_400, scaleFrom = .6f)) {
            Pill("Share my year", "share", strong = true) { platform.share(year.share) }
        }
        Text("Tap the left side to look back, or pull down to close.", style = MaterialTheme.typography.bodySmall, color = WrapDim, textAlign = TextAlign.Center)
    }
}

@Composable
private fun Cover(url: String, size: Dp, round: Boolean, modifier: Modifier = Modifier) {
    AsyncImage(
        model = url, contentDescription = null, contentScale = ContentScale.Crop,
        modifier = modifier.size(size).aspectRatio(1f).clip(if (round) CircleShape else RoundedCornerShape(size / 10)).background(WrapPaper.copy(alpha = .15f)),
    )
}

@Composable
private fun Pill(label: String, icon: String, strong: Boolean = false, onClick: () -> Unit) {
    Row(
        Modifier.heightIn(min = 44.dp).clip(CircleShape).background(if (strong) WrapPaper else WrapPaper.copy(alpha = .16f))
            .pointerInput(Unit) { detectTapGestures { onClick() } }.padding(horizontal = 18.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(kimonoIcon(icon), null, tint = if (strong) WrapInk else WrapPaper, modifier = Modifier.size(18.dp))
        Text(label, style = MaterialTheme.typography.labelLarge, color = if (strong) WrapInk else WrapPaper)
    }
}

@Composable
internal fun Tagged(text: String) = Text(
    text, style = MaterialTheme.typography.labelSmall, color = WrapPaper,
    modifier = Modifier.clip(MaterialTheme.shapes.extraSmall).background(WrapPaper.copy(alpha = .18f)).padding(horizontal = 6.dp, vertical = 1.dp),
)
