package app.kimono.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.Checkbox
import androidx.compose.material3.Surface
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.rememberCoroutineScope
import app.kimono.AskToListen
import app.kimono.data.ListenAsk
import app.kimono.ui.SealTone
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.kimono.data.FriendPerson
import app.kimono.data.Friends
import app.kimono.data.attempt
import app.kimono.music.MusicPlayer
import app.kimono.ui.InkDialog
import app.kimono.ui.InkLoader
import app.kimono.ui.Portrait
import app.kimono.ui.Seal
import app.kimono.ui.clickable

/*
 * 共 Listening together with someone in particular: the server could always ask friends along
 * (a party's `invite`), but the app only handed out a link. These pick who, and ask them.
 */

/**
 * Starts a listen party and joins it: from [keys] (a friend's song, say) or else from your queue as it
 * stands, asking [invite] along. Answers the party's id, or null once [say] has told why it didn't start.
 */
suspend fun startParty(player: MusicPlayer, invite: List<String>, keys: List<String>? = null): String? {
    val from = keys ?: player.tracks.drop(player.index).take(200).map { it.key }
    if (from.isEmpty()) { player.say("Play something first, then listen together."); return null }
    return attempt { player.music.startParty(from, 0, if (keys == null) player.position else 0.0, invite) }
        .onSuccess { id -> player.joinParty(id); player.nowPlayingOpen = true }
        .onFailure { player.say(if (it.message == app.kimono.data.OFFLINE) "No connection, so the party can't start." else it.message ?: "The party didn't start.") }
        .getOrNull()
}

/**
 * Your friends, to tick who to ask along. [already] are in or asked, and aren't offered again.
 * [action] names the button ("Start the party", "Invite"); [allowNone] lets it go with nobody ticked.
 */
@Composable
fun InviteFriendsDialog(player: MusicPlayer, already: Set<String>, action: String, allowNone: Boolean, onDismiss: () -> Unit, onDone: (List<String>) -> Unit) {
    var friends by remember { mutableStateOf<List<FriendPerson>?>(null) }
    var problem by remember { mutableStateOf<String?>(null) }
    val picked = remember { mutableStateListOf<String>() }
    LaunchedEffect(Unit) {
        attempt { Friends(player.music.session).list().friends }
            .onSuccess { list -> friends = list.filter { it.username.lowercase() !in already }.sortedBy { (it.name.ifBlank { it.username }).lowercase() } }
            .onFailure { problem = if (it.message == app.kimono.data.OFFLINE) "No connection, so your friends can't be listed." else it.message ?: "Your friends didn't load." }
    }
    InkDialog(
        title = "Listen together",
        onDismiss = onDismiss,
        icon = "people",
        actions = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
            Seal(if (picked.isEmpty() || !allowNone) action else "$action (${picked.size})", onClick = { onDone(picked.toList()) }, enabled = allowNone || picked.isNotEmpty(), compact = true)
        },
    ) {
        Text("Friends you ask hear the same song at the same moment, wherever they are.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        val list = friends
        when {
            problem != null -> Text(problem!!, color = MaterialTheme.colorScheme.error, modifier = Modifier.padding(vertical = 12.dp))
            list == null -> Box(Modifier.fillMaxWidth().padding(24.dp), contentAlignment = Alignment.Center) { InkLoader() }
            list.isEmpty() -> Text(if (already.isEmpty()) "Add friends in Kimono to listen together." else "Every friend is already here or asked.",
                color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(vertical = 12.dp))
            else -> LazyColumn(Modifier.fillMaxWidth().heightIn(max = 360.dp)) {
                items(list, key = { it.username }) { f ->
                    val on = f.username in picked
                    Row(
                        Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).clickable { if (on) picked.remove(f.username) else picked.add(f.username) }.padding(horizontal = 4.dp, vertical = 6.dp),
                        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Portrait(f.picture, f.name, f.username, 40.dp)
                        Column(Modifier.weight(1f)) {
                            Text(f.name.ifBlank { f.username }, style = MaterialTheme.typography.bodyLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text("@${f.username}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
                        }
                        Checkbox(checked = on, onCheckedChange = { if (it) picked.add(f.username) else picked.remove(f.username) })
                    }
                }
            }
        }
    }
}

/**
 * Asking to listen along, both sides. While you play, a friend's ask comes as a card ("Sami wants to
 * listen along"), looked for every five seconds; Let them in starts a party from what you play with
 * them in it, or asks them into yours. An Ask to join link (someone's Discord status) asks as Music
 * opens, and their yes takes you into the party.
 */
@Composable
fun ListenAsks(player: MusicPlayer, modifier: Modifier = Modifier) {
    val scope = rememberCoroutineScope()
    var incoming by remember { mutableStateOf<ListenAsk?>(null) }
    var handled by remember { mutableStateOf(setOf<String>()) }
    var asking by remember { mutableStateOf<ListenAsk?>(null) }
    var busy by remember { mutableStateOf(false) }
    val first = { a: ListenAsk, fallback: String -> (a.person?.name?.ifBlank { null } ?: fallback).split(' ').first() }

    LaunchedEffect(player.playing) {
        if (!player.playing) { incoming = null; return@LaunchedEffect }
        while (true) {
            attempt { player.music.listenAsks() }.onSuccess { a -> incoming = a.incoming.firstOrNull { it.id !in handled } }
            delay(5_000)
        }
    }

    val linked by AskToListen.who.collectAsState()
    LaunchedEffect(linked) {
        val who = linked ?: return@LaunchedEffect
        AskToListen.who.value = null
        attempt { player.music.askToListen(who) }
            .onSuccess {
                /* Already in a party you may join: straight in. */
                if (it.answer == "yes" && it.partyId != null) { player.joinParty(it.partyId); player.nowPlayingOpen = true }
                else { asking = it; player.say("Asked ${first(it, who)} to listen along") }
            }
            .onFailure { player.say(it.message ?: "That didn't send.") }
    }

    LaunchedEffect(asking?.id) {
        val mine = asking ?: return@LaunchedEffect
        val name = first(mine, mine.to)
        /* An ask lasts two minutes on the server; a connection that's gone stops waiting a little after. */
        val giveUp = kotlin.time.Clock.System.now().toEpochMilliseconds() + 150_000
        while (true) {
            delay(2_500)
            val now = attempt { player.music.listenAsks() }.getOrNull()?.outgoing
            if (now == null) {
                if (kotlin.time.Clock.System.now().toEpochMilliseconds() > giveUp) { player.say("Couldn't hear back. Try again in a bit."); asking = null; return@LaunchedEffect }
                continue
            }
            val it = now.firstOrNull { a -> a.id == mine.id }
            when {
                it == null -> { player.say("$name didn't answer"); asking = null; return@LaunchedEffect }
                it.answer == "yes" && it.partyId != null -> { asking = null; player.joinParty(it.partyId); player.nowPlayingOpen = true; return@LaunchedEffect }
                it.answer == "no" -> { player.say("$name said not now"); asking = null; return@LaunchedEffect }
            }
        }
    }

    fun answer(a: ListenAsk, yes: Boolean) {
        if (busy) return
        busy = true
        handled = handled + a.id
        scope.launch {
            if (!yes) attempt { player.music.answerListenAsk(a.id, false) }
            else {
                /* A yes names the party (yours now, or one started from what you play); the server lets them in. */
                val id = player.party?.id ?: startParty(player, emptyList())
                if (id != null) attempt { player.music.answerListenAsk(a.id, true, id) }.onFailure { player.say(it.message ?: "That didn't go through.") }
            }
            incoming = null
            busy = false
        }
    }

    Column(modifier.padding(horizontal = 16.dp).widthIn(max = 480.dp), verticalArrangement = Arrangement.spacedBy(8.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        var last by remember { mutableStateOf<ListenAsk?>(null) }
        incoming?.let { last = it }
        AnimatedVisibility(incoming != null, enter = fadeIn() + slideInVertically { -it / 3 }, exit = fadeOut()) {
            val a = last ?: return@AnimatedVisibility
            Surface(shape = RoundedCornerShape(24.dp), color = MaterialTheme.colorScheme.surfaceContainerHigh, shadowElevation = 8.dp) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Portrait(a.person?.picture, a.person?.name, a.from, 40.dp)
                        Text("${first(a, a.from)} wants to listen along", style = MaterialTheme.typography.bodyLarge, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    }
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End)) {
                        Seal("Not now", onClick = { answer(a, false) }, tone = SealTone.Quiet, compact = true)
                        Seal("Let them in", onClick = { answer(a, true) }, compact = true, busy = busy, icon = "people")
                    }
                }
            }
        }
        asking?.let { mine ->
            Surface(shape = RoundedCornerShape(50), color = MaterialTheme.colorScheme.tertiaryContainer, shadowElevation = 4.dp,
                modifier = Modifier.clip(RoundedCornerShape(50)).clickable { asking = null; scope.launch { attempt { player.music.answerListenAsk(mine.id, false, cancel = true) } } }) {
                Row(Modifier.padding(start = 6.dp, end = 16.dp, top = 6.dp, bottom = 6.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Portrait(mine.person?.picture, mine.person?.name, mine.to, 28.dp)
                    Text("Asking ${first(mine, mine.to)}…", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onTertiaryContainer)
                }
            }
        }
    }
}
