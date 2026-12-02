package app.kimono.screens

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.togetherWith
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
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.kimono.data.Platform
import app.kimono.data.WrappedSlide
import app.kimono.data.WrappedYear
import app.kimono.ui.inkHex
import app.kimono.ui.kimonoIcon
import coil3.compose.AsyncImage

/*
 * 包 Kimono Wrapped, as a story: one slide at a time over the whole screen, bars
 * across the top filling as each one plays. Tap the right of the screen for the
 * next, the left for the one before; hold to pause; pull down to leave. Every
 * slide can be shared, and the last one is the whole year on one card.
 */

private const val SLIDE_MS = 7_000

private val WrapPaper = Color(0xFFF7F1E6)
private val WrapDim = Color(0xCCF7F1E6)

@Composable
fun WrappedScreen(year: WrappedYear, platform: Platform, back: () -> Unit) {
    val slides = year.slides
    var at by remember { mutableIntStateOf(0) }
    var held by remember { mutableStateOf(false) }
    val played = remember { Animatable(0f) }
    fun go(to: Int) { if (to < 0) at = 0 else if (to >= slides.size) back() else at = to }
    /* Each slide plays for its seconds, then the next; the last stays until you leave. Held, it waits where it is. */
    LaunchedEffect(at, held) {
        if (at != slides.lastIndex && !held) {
            played.animateTo(1f, tween(((1f - played.value) * SLIDE_MS).toInt().coerceAtLeast(1), easing = LinearEasing))
            if (played.value >= 1f) go(at + 1)
        }
    }
    LaunchedEffect(at) { played.snapTo(0f) }
    val slide = slides[at]
    val ink by animateColorAsState(inkHex(slide.color), tween(600))
    var pulled by remember { mutableStateOf(0f) }

    Box(
        Modifier.fillMaxSize()
            .background(Brush.verticalGradient(listOf(ink, ink.copy(red = ink.red * .55f, green = ink.green * .55f, blue = ink.blue * .55f))))
            .pointerInput(slides.size) {
                detectTapGestures(
                    onPress = { held = true; tryAwaitRelease(); held = false },
                    onTap = { spot -> if (spot.x < size.width / 3f) go(at - 1) else go(at + 1) },
                )
            }
            .pointerInput(Unit) {
                detectVerticalDragGestures(onDragEnd = { if (pulled > 160f) back(); pulled = 0f }, onDragCancel = { pulled = 0f }) { _, dy -> pulled = (pulled + dy).coerceAtLeast(0f) }
            }
            .offset { androidx.compose.ui.unit.IntOffset(0, (pulled / 2).toInt()) },
    ) {
        Backdrop(at)
        Column(Modifier.fillMaxSize().windowInsetsPadding(WindowInsets.safeDrawing).padding(horizontal = 16.dp, vertical = 8.dp)) {
            /* The bars: one per slide, the one playing filling as it goes. */
            Row(Modifier.fillMaxWidth().height(3.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                slides.indices.forEach { i ->
                    val fill = when { i < at -> 1f; i == at -> if (at == slides.lastIndex) 1f else played.value; else -> 0f }
                    Box(Modifier.weight(1f).fillMaxHeight().clip(CircleShape).background(WrapPaper.copy(alpha = .3f))) {
                        Box(Modifier.fillMaxHeight().fillMaxWidth(fill).background(WrapPaper))
                    }
                }
            }
            Row(Modifier.fillMaxWidth().padding(top = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(year.title, style = MaterialTheme.typography.labelLarge, color = WrapPaper, modifier = Modifier.weight(1f))
                Tagged("Experimental")
                Box(Modifier.padding(start = 8.dp).size(36.dp).clip(CircleShape).pointerInput(Unit) { detectTapGestures { back() } }.semantics { contentDescription = "Close" }, contentAlignment = Alignment.Center) {
                    Icon(kimonoIcon("close"), null, tint = WrapPaper, modifier = Modifier.size(20.dp))
                }
            }
            AnimatedContent(at, Modifier.weight(1f).fillMaxWidth(), transitionSpec = {
                (fadeIn(tween(350)) + scaleIn(tween(450), initialScale = .94f)) togetherWith fadeOut(tween(200))
            }, label = "slide") { i ->
                val s = slides[i]
                Box(Modifier.fillMaxSize().padding(horizontal = 8.dp), contentAlignment = Alignment.Center) {
                    when (s.kind) {
                        "recap" -> Recap(year, platform)
                        "top" -> Top(s)
                        "persona" -> Persona(s)
                        else -> Stat(s)
                    }
                }
            }
            if (slide.kind != "recap") Row(Modifier.fillMaxWidth().padding(bottom = 8.dp), horizontalArrangement = Arrangement.Center) {
                Pill("Share", "share") { platform.share(shareOf(year, slide)) }
            }
        }
    }
}

/** What sharing one slide says. */
private fun shareOf(year: WrappedYear, s: WrappedSlide) = listOfNotNull(
    "${s.kicker}${s.big?.let { ": $it" } ?: ""}${s.unit?.let { " ($it)" } ?: ""}", s.line, "— ${year.title} #KimonoWrapped",
).joinToString("\n")

/* Soft shapes drifting behind the words, a new arrangement each slide. */
@Composable
private fun Backdrop(at: Int) {
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val w = maxWidth
        val h = maxHeight
        listOf(0, 1, 2).forEach { k ->
            val seed = at * 7 + k * 13
            val size = w * (.5f + (seed % 5) * .12f)
            Box(
                Modifier.offset(x = w * ((seed * 37 % 100) / 100f) - size / 2, y = h * ((seed * 53 % 100) / 100f) - size / 2)
                    .size(size).rotate((seed * 29 % 360).toFloat())
                    .clip(if (k == 1) RoundedCornerShape(size / 4) else CircleShape)
                    .background(WrapPaper.copy(alpha = .05f + k * .02f)),
            )
        }
    }
}

private val WrapDisplay @Composable get() = MaterialTheme.typography.headlineSmall.fontFamily

@Composable
private fun Kicker(text: String) = Text(text.uppercase(), style = MaterialTheme.typography.labelLarge.copy(letterSpacing = 2.sp), color = WrapDim, textAlign = TextAlign.Center)

/** The size the big words take: a number fills the screen, a long name less so. */
@Composable
private fun bigSize(text: String) = when {
    text.length <= 4 -> 96.sp
    text.length <= 8 -> 72.sp
    text.length <= 16 -> 48.sp
    text.length <= 28 -> 36.sp
    else -> 28.sp
}

/** A number counts up to itself as the slide comes in; words just arrive. */
@Composable
private fun Counting(text: String): String {
    val digits = text.replace(",", "")
    val target = digits.toLongOrNull() ?: return text
    val shown = remember(text) { Animatable(0f) }
    LaunchedEffect(text) { shown.animateTo(1f, tween(1_400, easing = androidx.compose.animation.core.FastOutSlowInEasing)) }
    val now = (target * shown.value).toLong()
    return now.toString().reversed().chunked(3).joinToString(",").reversed()
}

@Composable
private fun Stat(s: WrappedSlide) {
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Kicker(s.kicker)
        s.image?.let { Cover(it, 168.dp, round = true) }
        s.big?.let { big ->
            Text(Counting(big), style = MaterialTheme.typography.displayLarge.copy(fontFamily = WrapDisplay, fontSize = bigSize(big), lineHeight = bigSize(big) * 1.05f), color = WrapPaper, textAlign = TextAlign.Center, maxLines = 3, overflow = TextOverflow.Ellipsis)
        }
        s.unit?.let { Text(it, style = MaterialTheme.typography.titleMedium, color = WrapDim, textAlign = TextAlign.Center) }
        Line(s.line)
        s.items.forEach { item -> Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(WrapPaper.copy(alpha = .1f)).padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
            item.count?.let { Text(it, fontSize = 22.sp, modifier = Modifier.padding(end = 12.dp)) }
            Column(Modifier.weight(1f)) {
                Text(item.title, style = MaterialTheme.typography.titleSmall, color = WrapPaper, maxLines = 1, overflow = TextOverflow.Ellipsis)
                item.subtitle?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = WrapDim, maxLines = 1, overflow = TextOverflow.Ellipsis) }
            }
        } }
    }
}

@Composable
private fun Top(s: WrappedSlide) {
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Kicker(s.kicker)
        s.image?.let { Cover(it, 150.dp, round = false) }
        s.big?.let { big -> Text(Counting(big), style = MaterialTheme.typography.displaySmall.copy(fontFamily = WrapDisplay, fontSize = bigSize(big) * .8f), color = WrapPaper, textAlign = TextAlign.Center, maxLines = 2, overflow = TextOverflow.Ellipsis) }
        s.unit?.let { Text(it, style = MaterialTheme.typography.titleSmall, color = WrapDim, textAlign = TextAlign.Center) }
        Line(s.line)
        Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            s.items.forEach { item ->
                Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(WrapPaper.copy(alpha = .1f)).padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    item.image?.let { Cover(it, 40.dp, round = false) } ?: Spacer(Modifier.width(4.dp))
                    Column(Modifier.weight(1f).padding(horizontal = 10.dp)) {
                        Text(item.title, style = MaterialTheme.typography.titleSmall, color = WrapPaper, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        item.subtitle?.takeIf { it.isNotBlank() }?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = WrapDim, maxLines = 1, overflow = TextOverflow.Ellipsis) }
                    }
                    item.count?.let { Text(it, style = MaterialTheme.typography.labelMedium, color = WrapDim) }
                }
            }
        }
    }
}

@Composable
private fun Persona(s: WrappedSlide) {
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(18.dp)) {
        Kicker(s.kicker)
        Box(Modifier.size(132.dp).clip(CircleShape).border(2.dp, WrapPaper, CircleShape).background(WrapPaper.copy(alpha = .12f)), contentAlignment = Alignment.Center) {
            app.kimono.ui.KimonoBranch(72.dp)
        }
        s.big?.let { Text(it, style = MaterialTheme.typography.displaySmall.copy(fontFamily = WrapDisplay, fontWeight = FontWeight.Medium), color = WrapPaper, textAlign = TextAlign.Center) }
        Line(s.line)
    }
}

/** The last slide: the year on one card, to screenshot or share. */
@Composable
private fun Recap(year: WrappedYear, platform: Platform) {
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(14.dp)) {
        Column(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(28.dp)).background(WrapPaper).padding(22.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                app.kimono.ui.KimonoBranch(26.dp)
                Text("Wrapped ${year.year}", style = MaterialTheme.typography.titleLarge.copy(fontFamily = WrapDisplay), color = Color(0xFF22252B))
            }
            year.recap.firstOrNull { it.label == "Personality" }?.let {
                Text(it.value, style = MaterialTheme.typography.headlineSmall.copy(fontFamily = WrapDisplay), color = Color(0xFF7B2D42))
            }
            /* Two across: label small above, value large. */
            year.recap.filter { it.label != "Personality" }.chunked(2).forEach { pair ->
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    pair.forEach { r ->
                        Column(Modifier.weight(1f)) {
                            Text(r.label, style = MaterialTheme.typography.labelSmall, color = Color(0xFF6B6157))
                            Text(r.value, style = MaterialTheme.typography.titleMedium, color = Color(0xFF22252B), maxLines = 2, overflow = TextOverflow.Ellipsis)
                        }
                    }
                    if (pair.size == 1) Spacer(Modifier.weight(1f))
                }
            }
        }
        Line("That's a wrap. Same time next year?")
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Pill("Share my year", "share", strong = true) { platform.share(year.share) }
        }
        Text("Tap the left side to look back, or pull down to close.", style = MaterialTheme.typography.bodySmall, color = WrapDim, textAlign = TextAlign.Center)
    }
}

@Composable
private fun Line(text: String) = Text(text, style = MaterialTheme.typography.titleLarge.copy(fontFamily = WrapDisplay, lineHeight = 30.sp), color = WrapPaper, textAlign = TextAlign.Center, modifier = Modifier.padding(horizontal = 8.dp))

@Composable
private fun Cover(url: String, size: androidx.compose.ui.unit.Dp, round: Boolean) {
    AsyncImage(
        model = url, contentDescription = null, contentScale = ContentScale.Crop,
        modifier = Modifier.size(size).aspectRatio(1f).clip(if (round) CircleShape else RoundedCornerShape(size / 10)).background(WrapPaper.copy(alpha = .15f)),
    )
}

@Composable
private fun Pill(label: String, icon: String, strong: Boolean = false, onClick: () -> Unit) {
    Row(
        Modifier.heightIn(min = 44.dp).clip(CircleShape).background(if (strong) WrapPaper else WrapPaper.copy(alpha = .16f))
            .pointerInput(Unit) { detectTapGestures { onClick() } }.padding(horizontal = 18.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(kimonoIcon(icon), null, tint = if (strong) Color(0xFF22252B) else WrapPaper, modifier = Modifier.size(18.dp))
        Text(label, style = MaterialTheme.typography.labelLarge, color = if (strong) Color(0xFF22252B) else WrapPaper)
    }
}

@Composable
internal fun Tagged(text: String) = Text(
    text, style = MaterialTheme.typography.labelSmall, color = WrapPaper,
    modifier = Modifier.clip(MaterialTheme.shapes.extraSmall).background(WrapPaper.copy(alpha = .18f)).padding(horizontal = 6.dp, vertical = 1.dp),
)
