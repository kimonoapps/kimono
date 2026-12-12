package app.kimono.watch.ui

import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.focus.FocusManager
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.platform.LocalFocusManager

/**
 * A one-line text field a D-pad can leave. A text field keeps the arrow keys
 * for its caret, so a remote or a controller that lands on one is stuck
 * there: up and down always move focus on, and left and right do too while
 * the field is [empty] (there is no caret to move).
 */
fun Modifier.dpadLeaves(empty: Boolean): Modifier = composed {
    val focus = LocalFocusManager.current
    onPreviewKeyEvent { e ->
        val direction = when (e.key) {
            Key.DirectionUp -> FocusDirection.Up
            Key.DirectionDown -> FocusDirection.Down
            Key.DirectionLeft -> if (empty) FocusDirection.Left else return@onPreviewKeyEvent false
            Key.DirectionRight -> if (empty) FocusDirection.Right else return@onPreviewKeyEvent false
            else -> return@onPreviewKeyEvent false
        }
        if (e.type == KeyEventType.KeyDown) focus.moveFocus(direction)
        true
    }
}

/**
 * Menus and dialogs under a D-pad, where the platform doesn't do it. On a TV
 * Android moves focus inside any window by itself; on a PC a menu or a dialog
 * is its own layer with its own focus, which the window's D-pad handling
 * never sees. The desktop app turns this on, and each layer joins while it is
 * open.
 */
object Dpad {
    /** Set by a platform that has to move focus itself (the desktop app, while it's the TV app). */
    var drives: () -> Boolean = { false }
    /** The focus of each menu or dialog now open, the newest last. */
    val layers = mutableListOf<FocusManager>()
}

/** Inside a menu's or a dialog's content: it takes focus as it opens, and the D-pad's presses reach it for as long as it's there. */
@Composable
fun DpadLayer() {
    val focus = LocalFocusManager.current
    DisposableEffect(focus) { Dpad.layers += focus; onDispose { Dpad.layers -= focus } }
    LaunchedEffect(focus) { if (Dpad.drives()) { withFrameNanos { }; focus.moveFocus(FocusDirection.Next) } }
}

/** On a menu's or a dialog's root: the arrows move focus inside it. */
fun Modifier.dpadMoves(): Modifier = composed {
    val focus = LocalFocusManager.current
    onKeyEvent { e ->
        if (!Dpad.drives()) return@onKeyEvent false
        val direction = when (e.key) {
            Key.DirectionUp -> FocusDirection.Up; Key.DirectionDown -> FocusDirection.Down
            Key.DirectionLeft -> FocusDirection.Left; Key.DirectionRight -> FocusDirection.Right
            else -> return@onKeyEvent false
        }
        if (e.type == KeyEventType.KeyDown) focus.moveFocus(direction)
        true
    }
}
