package app.kimono.watch.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.material3.LocalContentColor
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.takeOrElse
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp

/**
 * The wordmark, etched into the paper, as the website's `.k-drawn` does: on
 * paper, light catches the lip under each stroke and a little shade falls above
 * it; at night the cut is a shadow above and only a glint below. Two plain
 * copies of the word, a pixel off, under the word itself, so it stays sharp.
 */
@Composable
fun EtchedWord(text: String, style: TextStyle, modifier: Modifier = Modifier) {
    val measurer = rememberTextMeasurer()
    val layout = remember(text, style) { measurer.measure(text, style) }
    val ink = style.color.takeOrElse { LocalContentColor.current }
    val night = ink.luminance() > .5f
    val (above, below) = if (night) Color.Black.copy(alpha = .85f) to Color.White.copy(alpha = .1f)
        else Color(0xFF280C16).copy(alpha = .28f) to Color.White.copy(alpha = .95f)
    val density = LocalDensity.current
    val (w, h) = with(density) { layout.size.width.toDp() to layout.size.height.toDp() + 2.dp }
    Canvas(modifier.size(w, h).semantics { contentDescription = text }) {
        val px = 1.dp.toPx()
        drawText(layout, color = above, topLeft = Offset(0f, 0f))
        drawText(layout, color = below, topLeft = Offset(0f, 2 * px))
        drawText(layout, color = ink, topLeft = Offset(0f, px))
    }
}
