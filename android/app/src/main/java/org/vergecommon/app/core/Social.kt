package org.vergecommon.app.core

import java.io.IOException
import java.text.DateFormat
import java.util.Date
import java.util.TimeZone
import java.util.UUID
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** Home (docs/SOCIAL_CORE.md): what `GET /api/feed` answers. The server decides what this person may see. */
@Serializable data class HomeFeed(
    val items: List<HomeItem>, val coming: List<HomeEvent>, val coops: List<HomeCoop>,
    val step: HomeStep? = null, val next: HomePage? = null,
) {
    val active get() = coops.filter { it.status == "active" }
    val waiting get() = coops.filter { it.status == "pending" }
    /** Co-ops a person can still post in. */
    val open get() = active.filter { it.visibility != "archived" }
    val inviting get() = open.filter { it.invite.message != null || it.invite.invitation }
    /** The next page after this one, without repeating a post that moved between them. */
    fun adding(older: HomeFeed): HomeFeed {
        val known = items.mapTo(HashSet()) { it.id }
        return copy(items = items + older.items.filter { it.id !in known }, next = older.next)
    }
}
@Serializable data class HomePage(val before: Long, val beforeId: String)
@Serializable data class HomeStep(val id: String, val tab: String, val title: String, val detail: String, val button: String, val coopId: String, val coopName: String) {
    val isInvite get() = id == "invite" || id == "neighbor"
}
@Serializable data class InviteMessage(val title: String, val text: String, val url: String) { val whole get() = "$text\n$url" }
@Serializable data class HomeInvite(val invitation: Boolean, val publicPage: Boolean, val askSteward: Boolean, val message: InviteMessage? = null)
@Serializable data class HomeCoop(
    val id: String, val name: String, val visibility: String, val status: String, val steward: Boolean,
    val version: Int, val memberCount: Int, val waiting: Int, val invite: HomeInvite, val valley: ValleyPlace? = null,
)
@Serializable data class PostPhotoNote(val alt: String)
@Serializable data class HomeReply(val id: String, val author: String, val text: String, val isYou: Boolean)
@Serializable data class HomeItem(
    val kind: String, val id: String, val at: Double, val coopId: String, val coopName: String, val author: String,
    val authorMemberId: String? = null, val isYou: Boolean = false, val words: String = "", val text: String = "", val visibility: String = "",
    val replies: Int = 0, val latest: List<HomeReply> = emptyList(), val thanks: Int = 0, val thanked: Boolean = false, val photo: PostPhotoNote? = null,
)
@Serializable data class HomeEvent(
    val id: String, val coopId: String, val coopName: String, val title: String, val summary: String,
    val startsAt: Double, val endsAt: Double, val timeZone: String, val meetingDetails: String, val goingCount: Int, val yourResponse: String,
) {
    /** The time where the event is, so it reads the same as on the website. */
    val time: String get() = DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT)
        .apply { timeZone = if (this@HomeEvent.timeZone in TimeZone.getAvailableIDs()) TimeZone.getTimeZone(this@HomeEvent.timeZone) else TimeZone.getDefault() }.format(Date(startsAt.toLong()))
}
@Serializable data class ThanksCount(val count: Int, val you: Boolean) {
    val words get() = if (count == 1) "1 neighbor said thanks" else "$count neighbors said thanks"
}
@Serializable class JoinResult(val status: String? = null)
@Serializable class MadeInvitation(val link: String, val message: InviteMessage)
@Serializable class SavedPhoto(val id: String)

/**
 * One post being sent. Every part keeps its own request identity, so a retry after a lost
 * answer checks the first attempt instead of posting twice.
 */
class PostAttempt(val coop: HomeCoop, text: String, everyone: Boolean = false, val photo: PreparedFile? = null, alt: String = "") {
    val text = text.trim()
    val alt = alt.trim()
    val visibility = if (everyone && coop.steward && coop.visibility == "public") "public" else "members"
    val uploadId = UUID.randomUUID().toString()
    private val requestId = UUID.randomUUID().toString()
    init {
        if (!this.text.isWithin(2000)) throw WorkspaceException.rejected("Write a post of up to 2,000 characters.")
        if (!this.alt.isWithin(200, required = false)) throw WorkspaceException.rejected("Describe the photo in up to 200 characters.")
    }
    fun command(assetId: String?): WorkspaceCommand {
        val payload = mutableMapOf("text" to JsonPrimitive(text), "visibility" to JsonPrimitive(visibility))
        if (assetId != null) { payload["assetId"] = JsonPrimitive(assetId); payload["alt"] = JsonPrimitive(alt) }
        return WorkspaceCommand(coop.id, coop.version, "post_update", payload, requestId)
    }
}

/** `token` is null only for a photo on a public page. */
/** What anyone can see before joining, from `GET /api/commons` (lib/commons-feed.mjs). It names nobody. */
@Serializable data class CommonsFeed(val items: List<Item> = emptyList(), val coming: List<Coming> = emptyList()) {
    @Serializable data class Photo(val alt: String = "")
    @Serializable data class Item(val kind: String, val id: String, val at: Double, val coopId: String, val coopName: String, val region: String, val text: String, val photo: Photo? = null)
    @Serializable data class Coming(val id: String, val coopId: String, val coopName: String, val region: String, val title: String, val summary: String, val startsAt: Double, val timeZone: String)
}
class SocialClient(private val service: Service, private val token: String?) {
    fun headers() = linkedMapOf("Origin" to service.origin).apply { token?.let { put("Authorization", "Bearer ${DeviceCredential.validate(it)}") } }
    private fun json(path: String, vararg fields: Pair<String, JsonPrimitive>) = HttpRequest(
        service.page(path), "POST", headers().apply { put("Content-Type", "application/json") },
        vergeJson.encodeToString(JsonObject(mapOf(*fields).toSortedMap())).encodeToByteArray(),
    )
    private fun signedIn() { if (token == null) throw WorkspaceException.unauthorized() }

    fun feedRequest(page: HomePage? = null) = HttpRequest(
        service.page("api/feed", page?.let { listOf("before" to it.before.toString(), "beforeId" to it.beforeId) } ?: emptyList()), headers = headers(),
    )
    suspend fun feed(page: HomePage? = null): HomeFeed { signedIn(); return WorkspaceClient.send(feedRequest(page), WorkspaceClient.MAXIMUM_BYTES) }

    /** Asked with no sign-in, signed in or not. */
    fun commonsRequest() = HttpRequest(service.page("api/commons"), headers = linkedMapOf("Accept" to "application/json"))
    suspend fun commons(): CommonsFeed = WorkspaceClient.send(commonsRequest(), 1_000_000)
    fun newsRequest(since: Double) = HttpRequest(service.page("api/news", listOf("after" to since.toLong().toString())), headers = headers())
    suspend fun news(since: Double): NewsAnswer { signedIn(); return WorkspaceClient.send(newsRequest(since), 65_536) }
    suspend fun progress(coopId: String): ProgressWords {
        signedIn()
        val words = WorkspaceClient.send<ProgressWords>(HttpRequest(service.page("api/share", listOf("coop" to coopId)), headers = headers()), 65_536)
        return if (words.url.startsWith(service.origin)) words else throw WorkspaceException.invalid()
    }

    fun thanksRequest(item: HomeItem, thanked: Boolean) = json("api/thanks", "id" to JsonPrimitive(item.coopId), "updateId" to JsonPrimitive(item.id), "thanked" to JsonPrimitive(thanked))
    suspend fun thank(item: HomeItem, thanked: Boolean): ThanksCount { signedIn(); return WorkspaceClient.send(thanksRequest(item, thanked), 65_536) }

    fun uploadRequest(photo: PreparedFile, coopId: String, uploadId: String): HttpRequest {
        if (photo.contentType != "image/jpeg" || photo.bytes.size > MAXIMUM_PHOTO_BYTES) throw EvidenceQueueException(EvidenceQueueException.Kind.Invalid)
        val boundary = "VergeCommon-$uploadId"
        val head = "--$boundary\r\nContent-Disposition: form-data; name=\"file\"; filename=\"photo.jpg\"\r\nContent-Type: image/jpeg\r\n\r\n"
        return HttpRequest(
            service.page("api/files", listOf("workspace" to coopId, "uploadId" to uploadId, "for" to "post")), "POST",
            headers().apply { put("Content-Type", "multipart/form-data; boundary=$boundary") },
            head.encodeToByteArray() + photo.bytes + "\r\n--$boundary--\r\n".encodeToByteArray(),
        )
    }
    /** Sends the photo, then the post. Repeating the same attempt never posts twice. */
    suspend fun post(attempt: PostAttempt) {
        val credential = token ?: throw WorkspaceException.unauthorized()
        val asset = attempt.photo?.let { WorkspaceClient.send<SavedPhoto>(uploadRequest(it, attempt.coop.id, attempt.uploadId), 65_536, 30_000).id }
        WorkspaceClient(service, credential).submit(attempt.command(asset))
    }
    fun joinRequest(coopId: String, name: String, requestId: String) = HttpRequest(
        service.page("api/workspaces"), "POST", headers().apply { put("Content-Type", "application/json") },
        WorkspaceCommand(coopId, 0, "request_membership", mapOf("name" to JsonPrimitive(name)), requestId).body(),
    )
    /** True when the co-op takes people straight in; false when a steward answers first. */
    suspend fun join(coopId: String, name: String, requestId: String): Boolean {
        signedIn()
        if (!name.trim().isWithin(80)) throw WorkspaceException.rejected("Enter the name your neighbors will see, up to 80 characters.")
        return WorkspaceClient.send<JoinResult>(joinRequest(coopId, name.trim(), requestId), 65_536).status == "active"
    }
    suspend fun invitation(coopId: String, label: String): InviteMessage {
        signedIn()
        val made: MadeInvitation = WorkspaceClient.send(json("api/invitations", "action" to JsonPrimitive("create"), "id" to JsonPrimitive(coopId), "label" to JsonPrimitive(label)), 65_536)
        if (!made.message.url.startsWith(service.origin)) throw WorkspaceException.invalid()
        return made.message
    }
    fun mapRequest() = HttpRequest(service.page("api/map"), headers = headers())
    fun landRequest(attempt: LandAttempt) = HttpRequest(service.page("api/land"), "POST", headers().apply { put("Content-Type", "application/json") }, attempt.body())
    suspend fun landMap(): LandMapAnswer { signedIn(); return WorkspaceClient.send(mapRequest(), WorkspaceClient.MAXIMUM_BYTES) }
    suspend fun addLand(attempt: LandAttempt): SavedLand { signedIn(); return WorkspaceClient.send(landRequest(attempt), WorkspaceClient.MAXIMUM_BYTES, 30_000) }
    fun terrainRequest(landId: String) = HttpRequest(service.page("api/land/terrain", listOf("land" to landId)), headers = headers())
    suspend fun terrain(landId: String): LandTerrain { signedIn(); return WorkspaceClient.send(terrainRequest(landId), WorkspaceClient.MAXIMUM_BYTES) }
    fun marksRequest(changes: List<MarkChange>? = null) =
        if (changes == null) HttpRequest(service.page("api/marks"), headers = headers())
        else HttpRequest(service.page("api/marks"), "POST", headers().apply { put("Content-Type", "application/json") }, vergeJson.encodeToString(JsonObject(mapOf("marks" to kotlinx.serialization.json.JsonArray(changes.map { it.json() })))).encodeToByteArray())
    suspend fun marks(): List<FieldMark> { signedIn(); return WorkspaceClient.send<FieldMarks>(marksRequest(), WorkspaceClient.MAXIMUM_BYTES).marks }
    suspend fun sendMarks(changes: List<MarkChange>): List<MarkResults.One> { signedIn(); return WorkspaceClient.send<MarkResults>(marksRequest(changes), WorkspaceClient.MAXIMUM_BYTES).results }
    fun photoRequest(coopId: String, postId: String) = HttpRequest(service.page("api/photos", listOf("coop" to coopId, "post" to postId)), headers = headers())
    /** Null when the photo cannot be shown now. */
    suspend fun photo(coopId: String, postId: String): ByteArray? = try {
        Http.send(photoRequest(coopId, postId), MAXIMUM_PHOTO_BYTES).takeIf { it.status == 200 && it.contentType?.startsWith("image/") == true }?.body
    } catch (_: IOException) { null }

    companion object { const val MAXIMUM_PHOTO_BYTES = 2 * 1024 * 1024 }
}
