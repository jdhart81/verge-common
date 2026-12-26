package org.vergecommon.app.core

import java.io.IOException
import java.security.MessageDigest
import java.time.Instant
import java.util.UUID
import kotlinx.serialization.SerializationException
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull

@Serializable data class WorkspaceSummary(val id: String, val name: String, val region: String, val visibility: String, val version: Int)
@Serializable class WorkspaceList(val workspaces: List<WorkspaceSummary>)
@Serializable data class WorkspaceView(val state: MemberWorkspace, val version: Int, val role: String) {
    val canParticipate get() = state.visibility != "archived" && (role == "member" || role == "steward")
}
@Serializable data class MemberWorkspace(
    val id: String, val name: String, val summary: String, val visibility: String,
    val projects: List<PublicProject>, val updates: List<MemberUpdate>, val tasks: List<MemberTask>,
    val parcels: List<MemberParcel>, val observations: List<MemberObservation>,
    val members: List<WorkspaceMember>? = null, val blocks: List<MemberBlock>? = null, val comments: List<MemberComment>? = null,
    val sharedLand: JsonElement? = null, val woodlandLayers: JsonElement? = null,
) {
    val visibleUpdates get() = updates.filter { it.isVisible }.sortedByDescending { it.createdAt }
    fun visibleComments(updateId: String): List<MemberComment> {
        if (visibleUpdates.none { it.id == updateId }) return emptyList()
        return comments.orEmpty().filter { it.updateId == updateId && it.isVisible }.sortedWith(compareBy({ it.createdAt }, { it.id }))
    }
    val blockableMembers get() = members.orEmpty().filter { member ->
        !member.isYou && member.status == "active" && blocks.orEmpty().none { it.memberId == member.id }
    }
}
@Serializable data class WorkspaceMember(val id: String, val name: String, val status: String, val isYou: Boolean)
@Serializable data class MemberBlock(val memberId: String? = null, val name: String)
@Serializable data class MemberUpdate(val id: String, val text: String, val author: String, val createdAt: Double, val hidden: Boolean, val blocked: Boolean? = null, val photo: PostPhotoNote? = null) {
    val isVisible get() = !hidden && blocked != true
}
@Serializable data class MemberComment(
    val id: String, val updateId: String, val text: String, val author: String, val createdAt: Double,
    val hidden: Boolean, val blocked: Boolean? = null, val isYou: Boolean? = null,
) { val isVisible get() = !hidden && blocked != true }
@Serializable data class MemberTask(val id: String, val title: String, val status: String)
@Serializable data class MemberParcel(val id: String, val name: String, val boundaries: List<ParcelBoundary>? = null, val status: String? = null, val mine: Boolean? = null) {
    val acceptsObservation get() = boundaries?.lastOrNull()?.status == "reviewed"
}
@Serializable data class ParcelBoundary(val id: String, val status: String, val geometry: JsonElement? = null)
@Serializable data class MemberObservation(
    val id: String, val parcelId: String, val method: String, val finding: String, val status: String,
    val observedDate: String? = null, val observedTimeZone: String? = null,
)

class WorkspaceException(val kind: Kind, message: String) : VergeException(message) {
    enum class Kind { Unauthorized, Denied, Inactive, Conflict, Invalid, Oversized, Unavailable, Rejected }
    val requiresAccessRefresh get() = kind == Kind.Unauthorized || kind == Kind.Denied || kind == Kind.Inactive
    /** The service answered and refused. It says nothing about an earlier unanswered attempt. */
    val isDefiniteRefusal get() = requiresAccessRefresh || kind == Kind.Rejected
    companion object {
        fun unauthorized() = WorkspaceException(Kind.Unauthorized, "Your sign-in is missing, expired or revoked. Sign out or remove the saved sign-in in My co-ops, then sign in again.")
        fun denied() = WorkspaceException(Kind.Denied, "This action is not permitted. Check your co-op membership. If you used an advanced device token, it must allow the requested access.")
        fun inactive(status: String) = WorkspaceException(Kind.Inactive, "Your membership is $status. A steward can check your access on the website.")
        fun conflict() = WorkspaceException(Kind.Conflict, "This co-op changed. Refresh it, review the latest information, and confirm your change again.")
        fun invalid() = WorkspaceException(Kind.Invalid, "The service returned an unsupported response. No local draft was removed.")
        fun oversized() = WorkspaceException(Kind.Oversized, "This co-op is too large to load on this device. Open it on the website.")
        fun unavailable() = WorkspaceException(Kind.Unavailable, "Couldn’t reach the community service. Your change may have arrived. Keep this form open and retry to check it safely.")
        fun rejected(message: String) = WorkspaceException(Kind.Rejected, message)
        /** For a refresh, which changes nothing: an unanswered one leaves nothing in doubt. */
        fun readMessage(error: VergeException) = if ((error as? WorkspaceException)?.kind == Kind.Unavailable) "Couldn’t reach the community service. Check your connection and try again." else error.message
    }
}

/** The exact text of a request is fixed when it is made, so a retry is the same request. */
data class WorkspaceCommand(
    val id: String, val version: Int, val op: String, val payload: Map<String, JsonPrimitive>,
    val requestId: String = UUID.randomUUID().toString(),
) {
    fun body(): ByteArray = vergeJson.encodeToString(JsonObject(linkedMapOf(
        "id" to JsonPrimitive(id), "op" to JsonPrimitive(op), "payload" to JsonObject(payload.toSortedMap()),
        "requestId" to JsonPrimitive(requestId), "version" to JsonPrimitive(version),
    ))).encodeToByteArray()

    companion object {
        private fun texts(vararg values: Pair<String, String>) = values.associate { (name, value) -> name to JsonPrimitive(value) }

        /** An empty project means the update is for the whole co-op. */
        fun postUpdate(projectId: String, text: String, workspace: WorkspaceView): WorkspaceCommand {
            if (!text.isWithin(2000) || (projectId.isNotEmpty() && workspace.state.projects.none { it.id == projectId })) throw WorkspaceException.rejected("Write an update of up to 2,000 characters.")
            return WorkspaceCommand(workspace.state.id, workspace.version, "post_update", texts("projectId" to projectId, "text" to text, "visibility" to "members"))
        }
        fun reply(updateId: String, text: String, workspace: WorkspaceView, requestId: String = UUID.randomUUID().toString()): WorkspaceCommand {
            val reply = text.trim()
            if (!workspace.canParticipate || workspace.state.visibleUpdates.none { it.id == updateId } || !reply.isWithin(2000)) {
                throw WorkspaceException.rejected("Choose an available member discussion and write a reply of up to 2,000 characters.")
            }
            return WorkspaceCommand(workspace.state.id, workspace.version, "post_comment", texts("updateId" to updateId, "text" to reply), requestId)
        }
        fun reportComment(commentId: String, reason: String, workspace: WorkspaceView): WorkspaceCommand {
            val text = reason.trim()
            val comment = workspace.state.comments?.firstOrNull { it.id == commentId }
            if (!text.isWithin(2000) || comment == null || workspace.state.visibleComments(comment.updateId).none { it.id == commentId }) {
                throw WorkspaceException.rejected("Choose an available reply and explain the concern in up to 2,000 characters.")
            }
            return WorkspaceCommand(workspace.state.id, workspace.version, "report_content", texts("kind" to "comment", "targetId" to commentId, "reason" to text))
        }
        fun reportUpdate(updateId: String, reason: String, workspace: WorkspaceView): WorkspaceCommand {
            val text = reason.trim()
            if (!text.isWithin(2000) || workspace.state.visibleUpdates.none { it.id == updateId }) {
                throw WorkspaceException.rejected("Choose an available update and explain the concern in up to 2,000 characters.")
            }
            return WorkspaceCommand(workspace.state.id, workspace.version, "report_content", texts("kind" to "update", "targetId" to updateId, "reason" to text))
        }
        fun memberBlock(memberId: String, blocked: Boolean, workspace: WorkspaceView): WorkspaceCommand {
            val member = workspace.state.members?.firstOrNull { it.id == memberId }
            val existing = workspace.state.blocks?.any { it.memberId == memberId } == true
            if (member?.isYou == true || !((blocked && member?.status == "active") || (!blocked && existing))) {
                throw WorkspaceException.rejected("Choose another active member to block, or one of your existing blocks to remove.")
            }
            return WorkspaceCommand(workspace.state.id, workspace.version, if (blocked) "block_member" else "unblock_member", texts("id" to memberId))
        }
        /**
         * The same note, parcel and boundary always make the same request ID, after a
         * restart or on another device (iOS computes the identical value).
         */
        fun observation(draft: FieldDraft, workspace: WorkspaceView, parcel: MemberParcel, now: Instant = Instant.now()): WorkspaceCommand {
            draft.validated()
            if (!parcel.acceptsObservation || workspace.state.parcels.none { it.id == parcel.id }) throw WorkspaceException.rejected("Select a parcel with a reviewed current boundary.")
            val day = draft.observationDay
            if (day == null || day > now) throw WorkspaceException.rejected("Observation dates cannot be in the future in this note’s time zone.")
            val payload = texts("parcelId" to parcel.id, "method" to draft.method, "finding" to draft.finding, "reference" to draft.reference).toMutableMap()
            payload["observedAt"] = JsonPrimitive(day.toEpochMilli())
            draft.timeZone?.let { payload["observedDate"] = JsonPrimitive(draft.date); payload["observedTimeZone"] = JsonPrimitive(it) }
            val identity = canonicalJson(payload) + "\n${draft.id.uppercase()}\n${workspace.state.id}\n${parcel.boundaries!!.last().id}"
            val hex = sha256(identity.encodeToByteArray()).take(32)
            val requestId = listOf(0 to 8, 8 to 12, 12 to 16, 16 to 20, 20 to 32).joinToString("-") { (from, to) -> hex.substring(from, to) }
            return WorkspaceCommand(workspace.state.id, workspace.version, "record_observation", payload, requestId)
        }
        /** Apple's JSONEncoder form: sorted keys, escaped slashes, other text as it is. */
        internal fun canonicalJson(payload: Map<String, JsonPrimitive>) = payload.toSortedMap().entries.joinToString(",", "{", "}") { (key, value) ->
            "${quote(key)}:${if (value.isString) quote(value.content) else value.content}"
        }
        private fun quote(value: String) = buildString {
            append('"')
            for (character in value) when (character) {
                '"' -> append("\\\""); '\\' -> append("\\\\"); '/' -> append("\\/")
                '\b' -> append("\\b"); '\u000c' -> append("\\f"); '\n' -> append("\\n"); '\r' -> append("\\r"); '\t' -> append("\\t")
                else -> if (character.code < 0x20) append("\\u%04x".format(character.code)) else append(character)
            }
            append('"')
        }
    }
}

fun sha256(data: ByteArray) = MessageDigest.getInstance("SHA-256").digest(data).joinToString("") { "%02x".format(it) }

class WorkspaceClient(private val service: Service, private val token: String) {
    fun request(id: String? = null, command: WorkspaceCommand? = null): HttpRequest {
        val headers = linkedMapOf("Origin" to service.origin, "Authorization" to "Bearer ${DeviceCredential.validate(token)}")
        if (command != null) headers["Content-Type"] = "application/json"
        val url = service.page("api/workspaces", id?.let { listOf("id" to it) } ?: emptyList())
        return HttpRequest(url, if (command == null) "GET" else "POST", headers, command?.body())
    }
    suspend fun list(): List<WorkspaceSummary> = send<WorkspaceList>(request(), MAXIMUM_BYTES).workspaces
    suspend fun detail(id: String): WorkspaceView = send(request(id), MAXIMUM_BYTES)
    suspend fun submit(command: WorkspaceCommand): WorkspaceView {
        val result: WorkspaceView = send(request(command = command), MAXIMUM_BYTES)
        if (result.state.id != command.id) throw WorkspaceException.invalid()
        return result
    }
    companion object {
        const val MAXIMUM_BYTES = 8_000_000
        internal suspend inline fun <reified T> send(request: HttpRequest, maximumBytes: Int, timeoutMillis: Int = 20_000): T {
            val result = try { Http.send(request, maximumBytes, timeoutMillis) }
            catch (_: OversizedResponse) { throw WorkspaceException.oversized() }
            catch (_: IOException) { throw WorkspaceException.unavailable() }
            check(result)
            return try { vergeJson.decodeFromString<T>(result.body.decodeToString()) }
            catch (_: SerializationException) { throw WorkspaceException.invalid() }
        }
        internal fun check(result: HttpResult) {
            when (result.status) {
                401, in 300..399 -> throw WorkspaceException.unauthorized()
                403 -> throw WorkspaceException.denied()
                409 -> throw WorkspaceException.conflict()
            }
            if (!result.isJson) throw if (result.status >= 500) WorkspaceException.unavailable() else WorkspaceException.invalid()
            if (result.status in listOf(400, 404, 413, 429)) {
                throw WorkspaceException.rejected(serviceMessage(result, 2000) ?: "The service declined this request. Check your access and try again.")
            }
            if (result.status != 200 && result.status != 201) throw WorkspaceException.unavailable()
            val membership = try { (vergeJson.parseToJsonElement(result.body.decodeToString()) as? JsonObject)?.get("membershipStatus") as? JsonPrimitive }
            catch (_: SerializationException) { throw WorkspaceException.invalid() }
            membership?.takeIf { it.isString }?.contentOrNull?.let { throw WorkspaceException.inactive(it.take(50)) }
        }
    }
}
