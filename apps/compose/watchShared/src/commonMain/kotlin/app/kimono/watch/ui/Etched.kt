package app.kimono.watch.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.material3.LocalContentColor
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Paint
import androidx.compose.ui.graphics.drawscope.Fill
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.takeOrElse
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp
import kotlin.random.Random

/**
 * The wordmark, inked as the website's `.k-drawn` inks it: the letters stay
 * exactly as the font draws them, and a thin rim of the same ink round them
 * wavers and is chipped here and there, as a pen's outline would be. Only the
 * rim is rough, so the word never bends.
 */
@Composable
fun EtchedWord(text: String, style: TextStyle, modifier: Modifier = Modifier) {
    val measurer = rememberTextMeasurer()
    val layout = remember(text, style) { measurer.measure(text, style) }
    val ink = style.color.takeOrElse { LocalContentColor.current }
    val density = LocalDensity.current
    val pad = with(density) { 1.dp.toPx() }
    val (w, h) = with(density) { (layout.size.width + 2 * pad).toDp() to (layout.size.height + 2 * pad).toDp() }
    /* Where the rim chipped: small bites scattered over the word, the same every time. */
    val chips = remember(text, layout.size) {
        val r = Random(text.hashCode())
        val n = (layout.size.width * layout.size.height / (pad * pad * 16f)).toInt().coerceIn(20, 900)
        List(n) { Offset(r.nextFloat() * layout.size.width, r.nextFloat() * layout.size.height) to pad * (.45f + r.nextFloat() * .5f) }
    }
    Canvas(modifier.size(w, h).semantics { contentDescription = text }) {
        translate(pad, pad) {
            drawIntoCanvas { it.saveLayer(Rect(-pad, -pad, size.width, size.height), Paint()) }
            /* The rim: the letters' outline, drawn twice a hair apart so it wavers. */
            drawText(layout, color = ink, drawStyle = Stroke(width = pad * .75f))
            drawText(layout, color = ink, topLeft = Offset(pad * .15f, -pad * .12f), drawStyle = Stroke(width = pad * .4f))
            chips.forEach { (at, radius) -> drawCircle(Color.Black, radius, at, blendMode = BlendMode.DstOut) }
            drawIntoCanvas { it.restore() }
            /* The letters themselves, whole, over it. */
            drawText(layout, color = ink, drawStyle = Fill)
        }
    }
}
