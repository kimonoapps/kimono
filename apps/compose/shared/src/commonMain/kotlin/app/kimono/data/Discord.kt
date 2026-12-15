package app.kimono.data

import app.kimono.presence.AccountDiscord
import io.ktor.client.request.setBody
import io.ktor.http.ContentType
import io.ktor.http.HttpMethod
import io.ktor.http.contentType

private val discords = mutableMapOf<Session, AccountDiscord>()

/** Opens Discord's sign-in in the browser; Settings sets it from the platform. */
var openDiscordSignIn: (String) -> Unit = {}

/** The account's Discord link, one per signed-in Kimono, shared by Settings and Who sees what. */
fun discordOf(session: Session): AccountDiscord = discords.getOrPut(session) {
    AccountDiscord({ method, path, body ->
        session.call(path, HttpMethod.parse(method)) { if (body != null) { contentType(ContentType.Application.Json); setBody(body) } }
    }) { openDiscordSignIn(it) }
}
