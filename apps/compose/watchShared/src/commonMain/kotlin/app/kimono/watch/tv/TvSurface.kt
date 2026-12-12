package app.kimono.watch.tv

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.hoverable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.interaction.collectIsHoveredAsState
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.LocalContentColor
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.graphicsLayer
import app.kimono.watch.theme.Night

/*
 * The TV's focusable surface, in shared Compose so the same 10-foot screens
 * run on Android TV and on a desktop driven by a controller. It keeps the
 * shape of androidx.tv's ClickableSurface (the screens were written for it):
 * a focused card grows by its focused scale and takes its focused border and
 * fill; select clicks, a long press (or held select) does the long click.
 * On a desktop the mouse's hover lights it the same way.
 */

class SurfaceShape(val shape: Shape)
class SurfaceColors(val container: Color, val focusedContainer: Color, val pressedContainer: Color, val content: Color, val focusedContent: Color)
class SurfaceScale(val focused: Float)
class Border(val border: BorderStroke, val inset: androidx.compose.ui.unit.Dp = androidx.compose.ui.unit.Dp.Hairline, val shape: Shape? = null)
class SurfaceBorder(val focused: Border?)

object ClickableSurfaceDefaults {
    fun shape(shape: Shape = RoundedCornerShape(8)) = SurfaceShape(shape)
    fun colors(containerColor: Color = Color.Transparent, focusedContainerColor: Color = containerColor, pressedContainerColor: Color = focusedContainerColor,
               contentColor: Color = Night.fg, focusedContentColor: Color = contentColor) =
        SurfaceColors(containerColor, focusedContainerColor, pressedContainerColor, contentColor, focusedContentColor)
    fun scale(focusedScale: Float = 1.1f) = SurfaceScale(focusedScale)
    fun border(focusedBorder: Border? = null) = SurfaceBorder(focusedBorder)
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
fun Surface(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    onLongClick: (() -> Unit)? = null,
    shape: SurfaceShape = ClickableSurfaceDefaults.shape(),
    colors: SurfaceColors = ClickableSurfaceDefaults.colors(),
    scale: SurfaceScale = ClickableSurfaceDefaults.scale(),
    border: SurfaceBorder = ClickableSurfaceDefaults.border(),
    interactionSource: MutableInteractionSource? = null,
    content: @Composable BoxScope.() -> Unit,
) {
    val source = interactionSource ?: remember { MutableInteractionSource() }
    val focused by source.collectIsFocusedAsState()
    val hovered by source.collectIsHoveredAsState()
    val pressed by source.collectIsPressedAsState()
    val lit = focused || hovered
    val grow by animateFloatAsState(if (pressed) maxOf(1f, scale.focused - 0.03f) else if (lit) scale.focused else 1f, spring(dampingRatio = 0.7f, stiffness = 600f), label = "tvscale")
    val fill by animateColorAsState(if (pressed) colors.pressedContainer else if (lit) colors.focusedContainer else colors.container, tween(120), label = "tvfill")
    val ink = if (lit) colors.focusedContent else colors.content
    val edge = border.focused?.takeIf { lit }
    Box(
        modifier
            .graphicsLayer { scaleX = grow; scaleY = grow }
            .then(if (edge != null) Modifier.border(edge.border, edge.shape ?: shape.shape) else Modifier)
            .clip(shape.shape)
            .background(fill)
            .combinedClickable(interactionSource = source, indication = null, onLongClick = onLongClick, onClick = onClick)
            .hoverable(source),
    ) {
        CompositionLocalProvider(LocalContentColor provides ink) { content() }
    }
}
