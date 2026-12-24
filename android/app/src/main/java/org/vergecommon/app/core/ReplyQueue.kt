package org.vergecommon.app.core

import java.io.File
import java.io.IOException
import java.util.UUID
import kotlinx.serialization.SerializationException
import kotlinx.serialization.Serializable

enum class ReplyPhase { Prepared, Submitting, Review, Rejected, Complete }
class ReplyQueueException(val kind: Kind) : VergeException(kind.text) {
    enum class Kind(val text: String) {
        Invalid("The saved reply could not be read safely. Existing local records have been kept."),
        Capacity("Keep at most 20 saved replies and receipts. Remove completed receipts before preparing more."),
        Owner("Verify the same account that prepared this reply before opening or sending it."),
        ReloadRequired("The last local save could not be confirmed. Reload the protected reply queue before continuing."),
        Pending("A reply is already waiting for this discussion. Resume that reply before composing another."),
    }
}
private fun fail(kind: ReplyQueueException.Kind): Nothing = throw ReplyQueueException(kind)

@Serializable data class QueuedReply(
    val id: String, val ownerId: String, val workspaceId: String, val updateId: String, val requestId: String,
    val text: String? = null, val version: Int, val phase: ReplyPhase = ReplyPhase.Prepared, val completedAt: Long? = null,
) {
    fun validate() {
        val identifiers = listOf(ownerId, workspaceId, updateId).all { it.isNotEmpty() && it.length <= 200 }
        val content = if (phase == ReplyPhase.Complete) text == null && completedAt != null
        else text != null && text.isWithin(2000) && completedAt == null
        if (!identifiers || !content || version < 0 || !isUuid(id) || !isUuid(requestId) || requestId != requestId.lowercase()) fail(ReplyQueueException.Kind.Invalid)
    }
    fun command(): WorkspaceCommand {
        if (phase != ReplyPhase.Submitting || text == null) fail(ReplyQueueException.Kind.Invalid)
        return WorkspaceCommand(workspaceId, version, "post_comment",
            mapOf("updateId" to kotlinx.serialization.json.JsonPrimitive(updateId), "text" to kotlinx.serialization.json.JsonPrimitive(text)), requestId)
    }
    companion object {
        fun prepare(ownerId: String, updateId: String, text: String, workspace: WorkspaceView): QueuedReply {
            val command = WorkspaceCommand.reply(updateId, text, workspace)
            return QueuedReply(UUID.randomUUID().toString(), ownerId, workspace.state.id, updateId, command.requestId, text.trim(), workspace.version).also { it.validate() }
        }
    }
}
@Serializable private class ReplyQueueFile(val version: Int, val items: List<QueuedReply>)

/**
 * The exact reply and its request ID are saved before anything is sent. After a
 * failed write nothing more is read or changed until the file is opened again.
 */
class ReplyQueueRepository(private val file: File, private val writer: FileWriter = DiskFiles.atomicWrite) {
    private var reloadRequired = false
    private var items: List<QueuedReply> = try {
        DiskFiles.readBounded(file, MAXIMUM_BYTES)?.let {
            val stored = vergeJson.decodeFromString<ReplyQueueFile>(it.decodeToString())
            if (stored.version != 1) fail(ReplyQueueException.Kind.Invalid)
            stored.items.also(::validate)
        }.orEmpty()
    } catch (_: IOException) { fail(ReplyQueueException.Kind.Invalid) } catch (_: SerializationException) { fail(ReplyQueueException.Kind.Invalid) }

    private fun validate(next: List<QueuedReply>) {
        if (next.size > 20 || next.distinctBy { it.id }.size != next.size || next.distinctBy { it.requestId }.size != next.size) fail(ReplyQueueException.Kind.Capacity)
        val pending = next.filter { it.phase != ReplyPhase.Complete }.map { listOf(it.ownerId, it.workspaceId, it.updateId) }
        if (pending.distinct().size != pending.size) fail(ReplyQueueException.Kind.Pending)
        next.forEach { it.validate() }
    }
    private fun commit(next: List<QueuedReply>) {
        ready(); validate(next)
        val data = vergeJson.encodeToString(ReplyQueueFile(1, next)).encodeToByteArray()
        if (data.size > MAXIMUM_BYTES) fail(ReplyQueueException.Kind.Capacity)
        try { writer(data, file) } catch (_: IOException) { reloadRequired = true; fail(ReplyQueueException.Kind.ReloadRequired) }
        items = next
    }
    private fun ready() { if (reloadRequired) fail(ReplyQueueException.Kind.ReloadRequired) }
    fun replies(owner: String): List<QueuedReply> { ready(); return items.filter { it.ownerId == owner } }
    fun item(id: String, owner: String): QueuedReply {
        ready()
        val item = items.firstOrNull { it.id == id } ?: fail(ReplyQueueException.Kind.Invalid)
        if (item.ownerId != owner) fail(ReplyQueueException.Kind.Owner)
        return item
    }
    fun save(item: QueuedReply, owner: String) { if (item.ownerId != owner) fail(ReplyQueueException.Kind.Owner); commit(items + item) }
    private fun update(id: String, owner: String, change: (QueuedReply) -> QueuedReply): QueuedReply {
        val next = change(item(id, owner))
        commit(items.map { if (it.id == id) next else it })
        return next
    }
    fun begin(id: String, owner: String) = update(id, owner) {
        if (it.phase != ReplyPhase.Prepared && it.phase != ReplyPhase.Submitting) fail(ReplyQueueException.Kind.Pending)
        it.copy(phase = ReplyPhase.Submitting)
    }
    fun requireReview(id: String, owner: String) = update(id, owner) {
        if (it.phase != ReplyPhase.Submitting) fail(ReplyQueueException.Kind.Invalid)
        it.copy(phase = ReplyPhase.Review)
    }
    /** Refusing a retry cannot disprove an earlier accepted write, so only a first refusal can be replaced. */
    fun rejectSubmission(id: String, owner: String, earlierOutcomeUncertain: Boolean) = update(id, owner) {
        if (it.phase != ReplyPhase.Submitting) fail(ReplyQueueException.Kind.Invalid)
        if (earlierOutcomeUncertain) it else it.copy(phase = ReplyPhase.Rejected)
    }
    fun replaceRejected(id: String, owner: String, text: String, workspace: WorkspaceView): QueuedReply {
        val original = item(id, owner)
        if (original.phase != ReplyPhase.Rejected || original.workspaceId != workspace.state.id) fail(ReplyQueueException.Kind.Pending)
        val replacement = QueuedReply.prepare(owner, original.updateId, text, workspace)
        commit(items.map { if (it.id == id) replacement else it })
        return replacement
    }
    fun review(id: String, owner: String, workspace: WorkspaceView) = update(id, owner) {
        if (it.phase != ReplyPhase.Review || workspace.state.id != it.workspaceId || it.text == null) fail(ReplyQueueException.Kind.Invalid)
        WorkspaceCommand.reply(it.updateId, it.text, workspace, it.requestId)
        it.copy(version = workspace.version, phase = ReplyPhase.Prepared)
    }
    fun complete(id: String, owner: String, now: Long = System.currentTimeMillis()) = update(id, owner) {
        if (it.phase != ReplyPhase.Submitting) fail(ReplyQueueException.Kind.Invalid)
        it.copy(phase = ReplyPhase.Complete, completedAt = now, text = null)
    }
    fun removeReceipt(id: String, owner: String) {
        if (item(id, owner).phase != ReplyPhase.Complete) fail(ReplyQueueException.Kind.Pending)
        commit(items.filter { it.id != id })
    }
    /** Only behind a separate confirmation: this forgets unresolved retry identities. */
    fun eraseAllLocal() = commit(emptyList())
    companion object { const val MAXIMUM_BYTES = 400_000 }
}
