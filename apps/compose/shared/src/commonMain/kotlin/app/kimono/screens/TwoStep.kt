@file:OptIn(ExperimentalMaterial3ExpressiveApi::class)

package app.kimono.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.Icon
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SegmentedListItem
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LifecycleResumeEffect
import app.kimono.data.KimonoProblem
import app.kimono.data.Platform
import app.kimono.data.Session
import app.kimono.theme.Kata
import app.kimono.ui.InkBlot
import app.kimono.ui.InkLoader
import app.kimono.ui.KimonoRefresh
import app.kimono.ui.KimonoTopBar
import app.kimono.ui.Problem
import app.kimono.ui.Seal
import app.kimono.ui.SealTone
import app.kimono.ui.kimonoIcon
import app.kimono.ui.segmentColors
import io.ktor.client.request.setBody
import io.ktor.http.ContentType
import io.ktor.http.HttpMethod
import io.ktor.http.contentType
import kotlinx.coroutines.launch
import kotlin.time.Instant
import kotlinx.datetime.TimeZone
import kotlinx.datetime.toLocalDateTime
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** A way of proving it's you after the password (/api/v1/me/two-step). */
@Serializable
data class TwoStepMethod(val kind: String, val id: String, val name: String = "", val created: Long? = null, val used: Long? = null)

@Serializable
data class TwoStep(val methods: List<TwoStepMethod> = emptyList(), val setup: String? = null)

const val TWO_STEP = "/api/v1/me/two-step"

private val names = mapOf(
    "totp" to "Authenticator app", "webauthn" to "Passkey or security key", "static" to "Recovery codes",
    "duo" to "Duo", "sms" to "Text message", "email" to "Email code",
)

private fun TwoStepMethod.title() = name.takeIf { it.isNotBlank() && !it.equals("totp device", ignoreCase = true) } ?: names[kind] ?: "Sign-in method"

private val months = listOf("January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December")
private fun day(at: Long): String = Instant.fromEpochMilliseconds(at).toLocalDateTime(TimeZone.currentSystemDefault()).let { "${it.dayOfMonth} ${months[it.monthNumber - 1]} ${it.year}" }

/** Two-step sign-in: the methods asked for after the password; one is taken away only with the password. */
@Composable
fun TwoStepScreen(session: Session, platform: Platform, back: () -> Unit) {
    val scope = rememberCoroutineScope()
    var state by remember { mutableStateOf<TwoStep?>(null) }
    var problem by remember { mutableStateOf<String?>(null) }
    var refreshing by remember { mutableStateOf(false) }
    var removing by remember { mutableStateOf<TwoStepMethod?>(null) }
    suspend fun load() {
        try { state = session.decode(session.fetch(TWO_STEP), TwoStep.serializer()); problem = null } catch (p: KimonoProblem) { problem = p.message }
    }
    LaunchedEffect(Unit) { load() }
    /* Setting up happens in the browser: coming back to the app shows what it added. */
    LifecycleResumeEffect(Unit) { scope.launch { load() }; onPauseOrDispose {} }
    Scaffold(containerColor = MaterialTheme.colorScheme.surface, topBar = { KimonoTopBar("Two-step sign-in", onBack = back) }) { padding ->
        KimonoRefresh(refreshing, onRefresh = { scope.launch { refreshing = true; load(); refreshing = false } }, modifier = Modifier.padding(padding).fillMaxSize()) {
            LazyColumn(Modifier.fillMaxSize()) {
                val methods = state?.methods.orEmpty()
                item {
                    Column(Modifier.padding(horizontal = 20.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Problem(problem)
                        if (state != null) Text(
                            if (methods.isNotEmpty()) "Signing in asks for your password, then a code." else "Ask for a code from an app on your phone as well as your password when you sign in.",
                            style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
                if (state == null && problem == null) item { Box(Modifier.fillMaxWidth().padding(32.dp), contentAlignment = Alignment.Center) { InkLoader() } }
                itemsIndexed(methods, key = { _, it -> "${it.kind}:${it.id}" }) { index, method ->
                    val shapes = ListItemDefaults.segmentedShapes(index, methods.size)
                    SegmentedListItem(
                        onClick = { removing = method },
                        shapes = shapes,
                        colors = segmentColors(),
                        modifier = Modifier.animateItem().padding(horizontal = 16.dp).padding(bottom = ListItemDefaults.SegmentedGap).clip(shapes.shape),
                        leadingContent = { InkBlot(method.id) { Icon(kimonoIcon("lock"), null, tint = Kata.plum, modifier = Modifier.size(20.dp)) } },
                        supportingContent = {
                            val added = listOfNotNull(method.created?.let { "Added ${day(it)}" }, method.used?.let { "last used ${day(it)}" }).joinToString(", ")
                            if (added.isNotEmpty()) Text(added)
                        },
                        trailingContent = { Text("Remove", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.error) },
                    ) { Text(method.title(), style = MaterialTheme.typography.bodyLarge) }
                }
                removing?.let { method -> item(key = "remove") { Remove(session, method, onDone = { removed -> removing = null; if (removed) scope.launch { load() } }) } }
                val setup = state?.setup
                if (setup != null && removing == null && methods.none { it.kind == "totp" }) item(key = "setup") {
                    Seal("Set up an authenticator app", onClick = { platform.openUrl(setup) }, modifier = Modifier.padding(16.dp).fillMaxWidth())
                }
            }
        }
    }
}

/** Removing a method: asked for the password first. */
@Composable
private fun Remove(session: Session, method: TwoStepMethod, onDone: (Boolean) -> Unit) {
    val scope = rememberCoroutineScope()
    var password by remember(method) { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var problem by remember(method) { mutableStateOf<String?>(null) }
    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        OutlinedTextField(
            password, { password = it }, label = { Text("Your password, to remove ${method.title().lowercase()}") }, singleLine = true,
            visualTransformation = PasswordVisualTransformation(), keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
            modifier = Modifier.fillMaxWidth(),
        )
        Problem(problem)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Seal("Remove", tone = SealTone.Danger, busy = busy, enabled = password.isNotEmpty(), onClick = {
                busy = true
                scope.launch {
                    try {
                        val body = buildJsonObject { put("kind", method.kind); put("id", method.id); put("password", password) }
                        session.call("$TWO_STEP/remove", HttpMethod.Post) { contentType(ContentType.Application.Json); setBody(Json.encodeToString(kotlinx.serialization.json.JsonObject.serializer(), body)) }
                        onDone(true)
                    } catch (p: KimonoProblem) { problem = p.message }
                    busy = false
                }
            })
            Seal("Keep it", tone = SealTone.Quiet, onClick = { onDone(false) })
        }
    }
}
