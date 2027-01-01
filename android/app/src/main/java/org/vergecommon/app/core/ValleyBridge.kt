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
    /** The co-op to bring a neighbor into, when the page knows it. */
    data class Invite(val coopId: String?) : ValleyMessage
    /** AB3, AB4: what this app can do beyond asking. [CAN] tells the page, so an older app shows no button for these. */
    data object WhereNow : ValleyMessage
    data object Cheer : ValleyMessage
    data object Neighbors : ValleyMessage
    data class Share(val words: String) : ValleyMessage
    data class Ask(val id: String, val path: String, val about: Pair<String, String>?, val body: String?) : ValleyMessage {
        fun request(service: Service, headers: Map<String, String>) = HttpRequest(
            service.page(path.drop(1), listOfNotNull(about)), if (body == null) "GET" else "POST",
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
        const val CAN = "where,cheer,neighbors"
        /** The answer to [WhereNow]: the person's position once, or that there is none. */
        fun place(at: Pair<Double, Double>?) = "window.vergeWhere && window.vergeWhere(${at?.let { (lon, lat) -> String.format(java.util.Locale.ROOT, "[%.6f,%.6f]", lon, lat) } ?: "null"})"
        private const val MAXIMUM = 200_000
        private val TOWN = Regex("[\\p{L}.' -]{1,60}, [A-Za-z ]{2,30}")
        fun read(text: String, origin: String): ValleyMessage? {
            if (text.length > MAXIMUM) return null
            val value = try { vergeJson.parseToJsonElement(text) as? JsonObject } catch (_: IllegalArgumentException) { null } ?: return null
            fun word(key: String) = (value[key] as? JsonPrimitive)?.takeIf { it !is JsonNull && it.isString }?.content
            return when (word("action")) {
                "signin" -> SignIn
                "where" -> WhereNow
                "cheer" -> Cheer
                "neighbors" -> Neighbors
                "invite" -> Invite(word("coop")?.takeIf(::isUuid))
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
                    // One co-op, or one town by its name and state
                    val about = if (query.isEmpty()) null else {
                        val name = query.substringBefore('='); val said = try { URLDecoder.decode(query.substringAfter('=', ""), "UTF-8") } catch (_: IllegalArgumentException) { return null }
                        if (name == "coop" && isUuid(said) || name == "town" && path == "/api/valley" && TOWN.matches(said)) name to said else return null
                    }
                    when (word("method")) { "GET" -> Ask(id, path, about, null); "POST" -> Ask(id, path, about, word("body") ?: return null); else -> null }
                }
                else -> null
            }
        }
        /** The page itself. Any other address opens in the browser, never in this view. */
        fun stays(url: String?, origin: String): Boolean = try {
            url != null && URI(url).let { "${it.scheme}://${it.rawAuthority}" == origin && it.path in setOf("/landscape", "/landscape/", "/valley", "/valley/") }
        } catch (_: java.net.URISyntaxException) { false }
    }
}
