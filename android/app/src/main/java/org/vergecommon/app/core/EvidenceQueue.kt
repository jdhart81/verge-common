package org.vergecommon.app.core

import java.io.File
import java.io.IOException
import java.util.UUID
import kotlinx.serialization.SerializationException
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonPrimitive

@Serializable data class EvidenceAsset(val id: String, val filename: String, val sha256: String)
@Serializable class DiscardResult(val discarded: Boolean)
enum class EvidencePhase { Prepared, Uploading, Uploaded, Submitting, Review, Discarding, Complete, Expired }
class EvidenceQueueException(val kind: Kind) : VergeException(kind.text) {
    enum class Kind(val text: String) {
        Invalid("This evidence could not be read safely. Existing local records have been kept."),
        Capacity("Keep at most 10 prepared files of up to 4 MB each. Remove completed receipts or cancel older items before adding more."),
        Owner("Sign in to the same account that prepared this evidence to continue or confirm any pending upload or submission."),
        Missing("This prepared evidence is no longer available. Reload the queue."),
        Pending("The previous submission may have arrived. Retry it to confirm its outcome before discarding this file."),
        Expired("This upload attempt has expired or conflicts with the server. Keep the local copy and review the co-op before preparing a new attempt."),
        ReloadRequired("The last local save could not be confirmed. Reload the protected evidence queue before retrying or removing an item. Existing files have been kept."),
    }
}
private fun fail(kind: EvidenceQueueException.Kind): Nothing = throw EvidenceQueueException(kind)

class PreparedFile(val bytes: ByteArray, val filename: String, val contentType: String)

@Serializable data class EvidenceItem(
    val id: String, val ownerId: String, val workspaceId: String, val workspaceName: String, val projectId: String, val projectName: String,
    val title: String, val method: String, val period: String, val notes: String,
    val filename: String, val contentType: String, val sha256: String, val size: Int,
    val uploadId: String, val requestId: String, val version: Int,
    val phase: EvidencePhase = EvidencePhase.Prepared, val asset: EvidenceAsset? = null,
    val completedAt: Long? = null, val cancelRequested: Boolean = false,
) {
    fun validate() {
        val texts = listOf(ownerId to 200, workspaceId to 100, workspaceName to 200, projectId to 100, projectName to 200, title to 160, method to 200, period to 80, notes to 2000)
        val identities = isUuid(id) && listOf(uploadId, requestId).all { isUuid(it) && it == it.lowercase() }
        val needsAsset = phase in listOf(EvidencePhase.Uploaded, EvidencePhase.Submitting, EvidencePhase.Review, EvidencePhase.Discarding, EvidencePhase.Complete)
        val assetMatches = !needsAsset || (asset != null && isUuid(asset.id) && asset.sha256 == sha256 && asset.filename == filename)
        if (texts.any { (text, maximum) -> !text.isWithin(maximum) } || !identities || version < 0 || !filenameShape.matches(filename) ||
            contentType !in contentTypes || sha256.length != 64 || size !in 1..MAXIMUM_BYTES || !assetMatches ||
            (phase == EvidencePhase.Complete && completedAt == null)
        ) fail(EvidenceQueueException.Kind.Invalid)
    }
    fun command(): WorkspaceCommand {
        val file = asset ?: fail(EvidenceQueueException.Kind.Invalid)
        return WorkspaceCommand(workspaceId, version, "submit_evidence", mapOf(
            "projectId" to projectId, "title" to title, "method" to method, "period" to period, "notes" to notes, "assetId" to file.id,
        ).mapValues { JsonPrimitive(it.value) }, requestId)
    }
    companion object {
        const val MAXIMUM_BYTES = 4 * 1024 * 1024
        private val filenameShape = Regex("^[a-zA-Z0-9._-]{1,100}$")
        private val contentTypes = listOf("image/jpeg", "image/png", "application/pdf", "text/plain")
        fun prepare(ownerId: String, workspace: WorkspaceView, project: PublicProject, title: String, method: String, period: String, notes: String, file: PreparedFile): EvidenceItem {
            if (!workspace.canParticipate || project.status == "cancelled" || workspace.state.projects.none { it.id == project.id }) fail(EvidenceQueueException.Kind.Invalid)
            if (file.bytes.size > MAXIMUM_BYTES) fail(EvidenceQueueException.Kind.Capacity)
            return EvidenceItem(
                UUID.randomUUID().toString(), ownerId, workspace.state.id, workspace.state.name, project.id, project.name,
                title.trim(), method.trim(), period.trim(), notes.trim(), file.filename, file.contentType, sha256(file.bytes), file.bytes.size,
                UUID.randomUUID().toString(), UUID.randomUUID().toString(), workspace.version,
            ).also { it.validate() }
        }
    }
}
@Serializable private class EvidenceQueueFile(val version: Int, val items: List<EvidenceItem>)

/**
 * The queue file is the single record of what exists. A prepared file is written
 * before the queue names it and deleted only after the queue forgets it, so a
 * crash leaves at most an unnamed file, which the next open removes.
 */
class EvidenceQueueRepository(private val directory: File, private val writer: FileWriter = DiskFiles.atomicWrite) {
    private val file = File(directory, "queue.json")
    private var reloadRequired = false
    var items: List<EvidenceItem> = try {
        DiskFiles.readBounded(file, MAXIMUM_QUEUE_BYTES)?.let {
            val stored = vergeJson.decodeFromString<EvidenceQueueFile>(it.decodeToString())
            if (stored.version != 1) fail(EvidenceQueueException.Kind.Invalid)
            stored.items.also(::validate)
        }.orEmpty()
    } catch (_: IOException) { fail(EvidenceQueueException.Kind.Invalid) } catch (_: SerializationException) { fail(EvidenceQueueException.Kind.Invalid) }
        private set

    init {
        if (items.any { it.phase != EvidencePhase.Complete && blob(it.id).length() != it.size.toLong() }) fail(EvidenceQueueException.Kind.Invalid)
        sweep()
    }
    private fun blob(id: String) = File(directory, "$id.bin")
    private fun sweep() {
        val kept = items.filter { it.phase != EvidencePhase.Complete }.mapTo(HashSet()) { "${it.id}.bin" }
        directory.listFiles { found -> found.name.endsWith(".bin") && found.name !in kept }?.forEach { it.delete() }
    }
    private fun validate(next: List<EvidenceItem>) {
        if (next.size > 10 || listOf<(EvidenceItem) -> String>({ it.id }, { it.uploadId }, { it.requestId }).any { key -> next.distinctBy(key).size != next.size }) fail(EvidenceQueueException.Kind.Capacity)
        next.forEach { it.validate() }
    }
    private fun commit(next: List<EvidenceItem>) {
        ready(); validate(next)
        try { writer(vergeJson.encodeToString(EvidenceQueueFile(1, next)).encodeToByteArray(), file) }
        catch (_: IOException) { reloadRequired = true; fail(EvidenceQueueException.Kind.ReloadRequired) }
        items = next
        sweep()
    }
    private fun ready() { if (reloadRequired) fail(EvidenceQueueException.Kind.ReloadRequired) }
    fun add(item: EvidenceItem, bytes: ByteArray) {
        ready()
        if (items.any { it.id == item.id } || bytes.size != item.size || sha256(bytes) != item.sha256) fail(EvidenceQueueException.Kind.Invalid)
        validate(items + item)
        try { DiskFiles.atomicWrite(bytes, blob(item.id)) } catch (_: IOException) { blob(item.id).delete(); fail(EvidenceQueueException.Kind.ReloadRequired) }
        commit(items + item)
    }
    fun item(id: String, owner: String): EvidenceItem {
        ready()
        val item = items.firstOrNull { it.id == id } ?: fail(EvidenceQueueException.Kind.Missing)
        if (item.ownerId != owner) fail(EvidenceQueueException.Kind.Owner)
        return item
    }
    /** The bytes that were reviewed, or an error; a changed file is never sent. */
    fun bytes(id: String, owner: String): ByteArray {
        val item = item(id, owner)
        val data = try { DiskFiles.readBounded(blob(id), EvidenceItem.MAXIMUM_BYTES) } catch (_: IOException) { null }
        if (data == null || data.size != item.size || sha256(data) != item.sha256) fail(EvidenceQueueException.Kind.Invalid)
        return data
    }
    private fun update(id: String, owner: String, change: (EvidenceItem) -> EvidenceItem): EvidenceItem {
        val next = change(item(id, owner))
        commit(items.map { if (it.id == id) next else it })
        return next
    }
    fun remove(id: String, owner: String) {
        if (item(id, owner).phase !in listOf(EvidencePhase.Prepared, EvidencePhase.Complete, EvidencePhase.Discarding, EvidencePhase.Expired)) fail(EvidenceQueueException.Kind.Pending)
        commit(items.filter { it.id != id })
    }
    fun requestCancel(id: String, owner: String) = update(id, owner) {
        if (it.phase == EvidencePhase.Submitting || it.phase == EvidencePhase.Complete) fail(EvidenceQueueException.Kind.Pending)
        it.copy(cancelRequested = true)
    }
    fun beginUpload(id: String, owner: String) = update(id, owner) {
        if (it.phase != EvidencePhase.Prepared && it.phase != EvidencePhase.Uploading) fail(EvidenceQueueException.Kind.Invalid)
        it.copy(phase = EvidencePhase.Uploading)
    }
    fun expire(id: String, owner: String) = update(id, owner) { it.copy(phase = EvidencePhase.Expired) }
    fun uploaded(id: String, owner: String, asset: EvidenceAsset) = update(id, owner) {
        if (it.phase != EvidencePhase.Uploading || asset.sha256 != it.sha256 || asset.filename != it.filename) fail(EvidenceQueueException.Kind.Invalid)
        it.copy(asset = asset, phase = EvidencePhase.Uploaded)
    }
    fun beginDiscard(id: String, owner: String) = update(id, owner) {
        if (it.phase !in listOf(EvidencePhase.Uploaded, EvidencePhase.Review, EvidencePhase.Discarding) || it.asset == null) fail(EvidenceQueueException.Kind.Pending)
        it.copy(phase = EvidencePhase.Discarding)
    }
    fun beginSubmission(id: String, owner: String) = update(id, owner) {
        if (it.phase != EvidencePhase.Uploaded && it.phase != EvidencePhase.Submitting) fail(EvidenceQueueException.Kind.Pending)
        it.copy(phase = EvidencePhase.Submitting)
    }
    /** A refused retry cannot establish whether an earlier unanswered attempt was saved. */
    fun submissionRejected(id: String, owner: String, earlierOutcomeUncertain: Boolean) = update(id, owner) {
        if (it.phase != EvidencePhase.Submitting) fail(EvidenceQueueException.Kind.Invalid)
        if (earlierOutcomeUncertain) it else it.copy(phase = EvidencePhase.Uploaded)
    }
    fun requireReview(id: String, owner: String) = update(id, owner) {
        if (it.phase != EvidencePhase.Submitting) fail(EvidenceQueueException.Kind.Invalid)
        it.copy(phase = EvidencePhase.Review)
    }
    fun reviewed(id: String, owner: String, workspace: WorkspaceView) = update(id, owner) {
        if (it.phase != EvidencePhase.Review || workspace.state.id != it.workspaceId) fail(EvidenceQueueException.Kind.Pending)
        it.copy(version = workspace.version, phase = EvidencePhase.Uploaded)
    }
    fun complete(id: String, owner: String, now: Long = System.currentTimeMillis()) = update(id, owner) {
        if (it.phase != EvidencePhase.Submitting) fail(EvidenceQueueException.Kind.Invalid)
        it.copy(phase = EvidencePhase.Complete, completedAt = now)
    }
    fun renew(id: String, owner: String) = update(id, owner) {
        if (it.phase != EvidencePhase.Expired) fail(EvidenceQueueException.Kind.Pending)
        it.copy(uploadId = UUID.randomUUID().toString(), requestId = UUID.randomUUID().toString(), phase = EvidencePhase.Prepared, cancelRequested = false, asset = null)
    }
    fun eraseAllLocal() = commit(emptyList())
    companion object { const val MAXIMUM_QUEUE_BYTES = 1_000_000 }
}

class EvidenceClient(private val service: Service, private val token: String) {
    private fun headers() = linkedMapOf("Origin" to service.origin, "Authorization" to "Bearer ${DeviceCredential.validate(token)}")
    suspend fun identity(): AccountUser {
        val user = WorkspaceClient.send<AccountIdentity>(HttpRequest(service.page("auth/native/me"), headers = headers()), MAXIMUM_BYTES).user
        if (user.id.isEmpty() || user.id.length > 200) throw WorkspaceException.invalid()
        return user
    }
    fun uploadRequest(item: EvidenceItem, bytes: ByteArray): HttpRequest {
        item.validate()
        val boundary = "VergeCommon-${item.uploadId}"
        val head = "--$boundary\r\nContent-Disposition: form-data; name=\"file\"; filename=\"${item.filename}\"\r\nContent-Type: ${item.contentType}\r\n\r\n"
        return HttpRequest(
            service.page("api/files", listOf("workspace" to item.workspaceId, "uploadId" to item.uploadId)), "POST",
            headers().apply { put("Content-Type", "multipart/form-data; boundary=$boundary") },
            head.encodeToByteArray() + bytes + "\r\n--$boundary--\r\n".encodeToByteArray(),
        )
    }
    suspend fun upload(item: EvidenceItem, bytes: ByteArray): EvidenceAsset {
        val asset: EvidenceAsset = WorkspaceClient.send(uploadRequest(item, bytes), MAXIMUM_BYTES, 40_000)
        if (!isUuid(asset.id) || asset.sha256 != item.sha256 || asset.filename != item.filename) throw WorkspaceException.invalid()
        return asset
    }
    suspend fun discard(asset: EvidenceAsset) {
        if (!isUuid(asset.id)) fail(EvidenceQueueException.Kind.Invalid)
        val request = HttpRequest(service.page("api/files", listOf("id" to asset.id)), "DELETE", headers())
        if (!WorkspaceClient.send<DiscardResult>(request, MAXIMUM_BYTES).discarded) throw WorkspaceException.invalid()
    }
    companion object { const val MAXIMUM_BYTES = 65_536 }
}
