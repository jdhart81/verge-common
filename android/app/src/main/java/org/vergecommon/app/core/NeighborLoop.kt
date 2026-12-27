package org.vergecommon.app.core

import java.io.IOException
import java.net.URI
import java.text.DateFormat
import java.util.Date
import java.util.TimeZone
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException

/**
 * An address on the website that this app can show itself: a co-op's short link or its public page
 * (AL1 in lib/app-links.mjs). Anything else belongs in the browser (AL2).
 */
sealed interface AppLink {
    data class Coop(val id: String) : AppLink
    data class Short(val name: String) : AppLink
    companion object {
        private val name = Regex("^[a-z0-9](?:[a-z0-9]|-(?!-)){1,38}[a-z0-9]$")
        fun read(address: String, service: Service): AppLink? {
            val url = try { URI(address) } catch (_: java.net.URISyntaxException) { return null }
            val home = URI(service.origin)
            if (url.scheme != home.scheme || url.host != home.host || url.port != home.port || url.userInfo != null) return null
            val path = url.path.orEmpty().split('/').filter { it.isNotEmpty() }
            if (path.size == 2 && path[0] == "v" && name.matches(path[1])) return Short(path[1])
            val coop = url.query.orEmpty().split('&').firstOrNull { it.startsWith("coop=") }?.removePrefix("coop=")
            return if (path == listOf("network") && coop != null && PublicSafety.validIdentifier(coop)) Coop(coop) else null
        }
    }
}

/**
 * What is new, from `GET /api/news` (NW1 to NW5 in lib/news.mjs). The phone asks and writes the
 * notification itself, so no push service learns anything.
 */
@Serializable class NewsAnswer(val now: Double, val news: List<Item>) {
    @Serializable data class Item(
        val key: String, val kind: String, val title: String, val body: String, val coopId: String,
        val postId: String? = null, val startsAt: Double? = null, val timeZone: String? = null,
    ) {
        /** An event says when, in its own time zone. */
        val line: String get() {
            val at = startsAt ?: return body
            val format = DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT)
            format.timeZone = if (timeZone in TimeZone.getAvailableIDs()) TimeZone.getTimeZone(timeZone) else TimeZone.getDefault()
            return "${format.format(Date(at.toLong()))} · $body"
        }
    }
}
/**
 * NT1 to NT3 (docs/GROWTH.md): what this phone has told one sign-in already. `session` is a digest of
 * the sign-in that turned it on; another person's sign-in is never told anything.
 */
@Serializable data class NewsBook(val session: String, val since: Double, val seen: List<String> = emptyList()) {
    /** NT2: each piece of news once. */
    fun fresh(answer: NewsAnswer) = answer.news.filter { it.key !in seen }
    /** The server's clock wins, so a phone whose clock is ahead does not stay silent. */
    fun told(answer: NewsAnswer) = copy(since = answer.now, seen = (seen + fresh(answer).map { it.key }).takeLast(60))
    /** NT3: whatever was on screen in Home is not told again. */
    fun looked(now: Double) = copy(since = maxOf(since, now))
}
/** The facts a member may share about their co-op (SP1 to SP5 in lib/share-picture.mjs). */
@Serializable data class ProgressWords(
    val title: String, val headline: String, val name: String, val text: String, val url: String, val caption: String,
    val facts: List<String>, val progress: Progress? = null,
) {
    @Serializable data class Progress(val joined: Int, val woodlots: Int)
    val whole get() = "$text\n$url"
}

@Serializable private class OneCoop(val coop: PublicCoop)
/**
 * The public co-op a link leads to. A short link is asked of the website itself, so its visit is
 * counted like any other (VL5) and a link that no longer opens says so.
 */
suspend fun CommunityClient.coop(link: AppLink, service: Service): PublicCoop {
    suspend fun ask(request: HttpRequest) = try { Http.send(request, CommunityClient.MAXIMUM_BYTES) }
        catch (_: OversizedResponse) { throw CommunityException.oversized() } catch (_: IOException) { throw CommunityException.unavailable() }
    fun fail(status: Int): Nothing = throw if (status == 404) CommunityException.gone() else CommunityException.unavailable()
    val id = when (link) {
        is AppLink.Coop -> link.id
        is AppLink.Short -> {
            val answer = ask(HttpRequest(service.page("v/${link.name}")))
            if (answer.status !in 300..399) fail(answer.status)
            val place = answer.location ?: throw CommunityException.invalid()
            (AppLink.read(URI(service.origin).resolve(place).toString(), service) as? AppLink.Coop)?.id ?: throw CommunityException.invalid()
        }
    }
    val answer = ask(HttpRequest(service.page("api/network", listOf("id" to id))))
    if (answer.status != 200) fail(answer.status)
    if (!answer.isJson) throw CommunityException.invalid()
    val coop = try { vergeJson.decodeFromString<OneCoop>(answer.body.decodeToString()).coop } catch (_: SerializationException) { throw CommunityException.invalid() }
    return if (coop.id == id) coop else throw CommunityException.invalid()
}
