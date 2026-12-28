package org.vergecommon.app.core

import java.io.IOException
import kotlinx.serialization.SerializationException
import kotlinx.serialization.Serializable

@Serializable data class CommunityPage(val coops: List<PublicCoop>, val next: Long? = null, val nextId: String? = null)
@Serializable data class PublicCoop(
    val id: String, val name: String, val region: String, val country: String, val summary: String,
    val memberCount: Int, val projects: List<PublicProject>, val updates: List<PublicUpdate>, val events: List<PublicEvent>,
    /** "open" when anyone can join straight away; otherwise a steward approves. */
    val joinPolicy: String? = null,
    val valley: ValleyPlace? = null,
) {
    /** Nothing public yet: the co-op is new, not empty. */
    val isQuiet get() = projects.isEmpty() && updates.isEmpty() && events.isEmpty()
}
@Serializable data class PublicProject(val id: String, val name: String, val summary: String, val status: String, val kind: String? = null)
@Serializable data class PublicUpdate(val id: String, val projectId: String, val text: String, val createdAt: Double, val photo: PostPhotoNote? = null)
@Serializable data class PublicEvent(
    val id: String, val projectId: String, val title: String, val summary: String,
    val startsAt: Double, val endsAt: Double, val timeZone: String, val status: String,
)

class CommunityException(message: String) : VergeException(message) {
    companion object {
        fun restricted() = CommunityException("This community service requires access. Open the website to check availability, or sign in from My co-ops.")
        fun unavailable() = CommunityException("The community service is unavailable. Check your connection and try again.")
        fun invalid() = CommunityException("The service did not return a supported community response.")
        fun gone() = CommunityException("That co-op’s public page is not available. It may be private now, or the link may be mistyped.")
        fun oversized() = CommunityException("The community response is too large. Open the website to browse it.")
    }
}

data class CommunityResults(val coops: List<PublicCoop> = emptyList(), val next: Long? = null, val nextId: String? = null) {
    fun append(page: CommunityPage): CommunityResults {
        // Refuse a cursor that cannot advance. Tied timestamps must advance by ID.
        val old = next
        val new = page.next
        if (old != null && new != null) {
            val oldId = nextId
            val newId = page.nextId
            if (!(new < old || (new == old && oldId != null && newId != null && newId < oldId))) throw CommunityException.invalid()
        }
        val ids = coops.mapTo(HashSet()) { it.id }
        return CommunityResults(coops + page.coops.filter { ids.add(it.id) }, page.next, page.nextId)
    }
}

class CommunityClient(private val service: Service) {
    fun request(query: String = "", before: Long? = null, beforeId: String? = null): HttpRequest {
        val search = query.trim()
        if (search.length > 160 || search.any { it.isISOControl() } || (before == null && beforeId != null) ||
            (before != null && before < 0) || (beforeId != null && !PublicSafety.validIdentifier(beforeId))
        ) throw CommunityException.invalid()
        val parameters = buildList {
            add("limit" to "20")
            if (search.isNotEmpty()) add("q" to search)
            if (before != null) add("before" to before.toString())
            if (beforeId != null) add("beforeId" to beforeId)
        }
        return HttpRequest(service.page("api/network", parameters))
    }
    suspend fun recent(query: String = "", before: Long? = null, beforeId: String? = null): CommunityPage {
        val request = request(query, before, beforeId)
        val result = try { Http.send(request, MAXIMUM_BYTES) }
        catch (_: OversizedResponse) { throw CommunityException.oversized() }
        catch (_: IOException) { throw CommunityException.unavailable() }
        return decode(result)
    }
    companion object {
        const val MAXIMUM_BYTES = 8_000_000
        fun decode(result: HttpResult): CommunityPage {
            if (result.status == 401 || result.status == 403 || result.status in 300..399) throw CommunityException.restricted()
            if (result.status != 200) throw CommunityException.unavailable()
            if (!result.isJson) throw CommunityException.invalid()
            val page = try { vergeJson.decodeFromString<CommunityPage>(result.body.decodeToString()) }
            catch (_: SerializationException) { throw CommunityException.invalid() }
            val cursor = if (page.next == null) page.nextId == null else page.next >= 0 && (page.coops.isNotEmpty() || page.nextId != null)
            if (page.coops.size > 30 || page.coops.distinctBy { it.id }.size != page.coops.size || !cursor ||
                (page.nextId != null && !PublicSafety.validIdentifier(page.nextId))
            ) throw CommunityException.invalid()
            return page
        }
    }
}
