package app.kimono.watch.ui

import androidx.compose.ui.Modifier
import androidx.compose.ui.composed
import androidx.compose.ui.focus.FocusDirection
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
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
