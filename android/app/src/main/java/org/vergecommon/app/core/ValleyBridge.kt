package org.vergecommon.app.core

import java.net.URI
import java.net.URLDecoder
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** A co-op with a reviewed valley plan (docs/PICK_YOUR_PART.md). */
@Serializable data class ValleyPlace(val place: String, val mine: Boolean)

/**
 * What the valley page may ask of the app (lib/app-bridge.mjs, AB1). The page is VergeCommon's own.
 * It never receives the sign-in: the app adds it to these requests, and to no others.
 */
sealed interface ValleyMessage {
    data object SignIn : ValleyMessage
    data object Invite : ValleyMessage
    data class Share(val words: String) : ValleyMessage
    data class Ask(val id: String, val path: String, val coopId: String?, val body: String?) : ValleyMessage {
        fun request(service: Service, headers: Map<String, String>) = HttpRequest(
            service.page(path.drop(1), coopId?.let { listOf("coop" to it) } ?: emptyList()), if (body == null) "GET" else "POST",
            if (body == null) headers else headers + ("Content-Type" to "application/json"), body?.encodeToByteArray(),
        )
        /** The answer as a call the page is waiting for. Only JSON goes back in. */
        fun reply(status: Int, data: ByteArray): String {
            val answer = if (data.size > 1_000_000) null else try { vergeJson.parseToJsonElement(data.decodeToString()) as? JsonObject } catch (_: IllegalArgumentException) { null }
            val json = (answer ?: JsonObject(emptyMap())).toString().replace("\u2028", " ").replace("\u2029", " ")
            return "window.vergeReply && window.vergeReply('$id',${if (answer == null && status == 200) 0 else status},$json)"
        }
    }
    companion object {
        val paths = setOf("/api/valley", "/api/valley/part", "/guide/valley")
        private const val MAXIMUM = 200_000
        fun read(text: String, origin: String): ValleyMessage? {
            if (text.length > MAXIMUM) return null
            val value = try { vergeJson.parseToJsonElement(text) as? JsonObject } catch (_: IllegalArgumentException) { null } ?: return null
            fun word(key: String) = (value[key] as? JsonPrimitive)?.takeIf { it !is JsonNull && it.isString }?.content
            return when (word("action")) {
                "signin" -> SignIn
                "invite" -> Invite
                "share" -> {
                    val words = word("text")?.takeIf { it.length <= 500 } ?: return null
                    val url = word("url")?.takeIf { it.startsWith("$origin/") } ?: return null
                    Share("$words\n$url")
                }
                "ask" -> {
                    val id = word("id")?.takeIf(::isUuid) ?: return null
                    val address = word("path") ?: return null
                    val path = address.substringBefore('?')
                    if (path !in paths || '#' in address) return null
                    val query = address.substringAfter('?', "")
                    val coop = if (query.isEmpty()) null else query.removePrefix("coop=").takeIf { query.startsWith("coop=") && isUuid(URLDecoder.decode(it, "UTF-8")) } ?: return null
                    when (word("method")) { "GET" -> Ask(id, path, coop, null); "POST" -> Ask(id, path, coop, word("body") ?: return null); else -> null }
                }
                else -> null
            }
        }
        /** The page itself. Any other address opens in the browser, never in this view. */
        fun stays(url: String?, origin: String): Boolean = try {
            url != null && URI(url).let { "${it.scheme}://${it.rawAuthority}" == origin && (it.path == "/valley" || it.path == "/valley/") }
        } catch (_: java.net.URISyntaxException) { false }
    }
}
