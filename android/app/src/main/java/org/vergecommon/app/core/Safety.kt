package org.vergecommon.app.core

import java.io.File
import java.io.IOException
import java.security.SecureRandom
import java.util.UUID
import kotlinx.serialization.SerialName
import kotlinx.serialization.SerializationException
import kotlinx.serialization.Serializable

@Serializable enum class ReportKind(val word: String) {
    @SerialName("coop") Coop("co-op"), @SerialName("project") Project("project"), @SerialName("update") Update("update"),
    @SerialName("event") Event("event"), @SerialName("general") General("general"),
}
@Serializable data class HiddenCoop(val id: String, val name: String)

object PublicSafety {
    const val SUPPORT_EMAIL = "justin@viridisconservation.com"
    fun validIdentifier(id: String) = id.isNotEmpty() && id.length <= 128 && id.all { it.code in 33..126 }
    fun visible(coops: List<PublicCoop>, hidden: List<HiddenCoop>): List<PublicCoop> {
        val ids = hidden.mapTo(HashSet()) { it.id }
        return coops.filter { it.id !in ids }
    }
}

class SafetyException(val kind: Kind) : VergeException(kind.text) {
    enum class Kind(val text: String) {
        HiddenList("The saved hidden-co-op list could not be opened or saved. It has not been replaced. Try Reload hidden co-ops."),
        HiddenFull("Your hidden-co-op list is full. Show an old entry again before adding another."),
        Invalid("Describe the concern in 20–4,000 characters and choose a category. Do not include passwords, recovery codes or unnecessary personal details."),
        Unavailable("The reporting service could not confirm your request. Keep this form open to retry the same report, or check its saved receipt."),
        Storage("Report receipts could not be saved on this device. Try again. Existing receipts have been preserved."),
        Capacity("This device has 200 saved report receipts. Remove an old receipt before sending another report."),
    }
}

@Serializable class ReportDraft private constructor(
    val requestId: String, val receipt: String, val kind: ReportKind, val coopId: String?, val targetId: String?,
    val category: String, val reason: String,
) {
    companion object {
        fun create(
            kind: ReportKind, coopId: String?, targetId: String?, category: String, reason: String,
            requestId: String = UUID.randomUUID().toString(), receipt: String = newReceipt(),
        ): ReportDraft {
            val text = reason.trim()
            if (!isUuid(requestId) || text.length !in 20..4000 || category !in listOf("abuse", "privacy", "access", "other") ||
                (kind != ReportKind.General && coopId == null) || (coopId != null && !PublicSafety.validIdentifier(coopId)) ||
                (kind != ReportKind.Coop && kind != ReportKind.General && targetId == null) ||
                (targetId != null && !PublicSafety.validIdentifier(targetId)) || !validReceipt(receipt)
            ) throw SafetyException(SafetyException.Kind.Invalid)
            return ReportDraft(requestId.lowercase(), receipt, kind, coopId, targetId, category, text)
        }
        private fun newReceipt() = ByteArray(32).also { SecureRandom().nextBytes(it) }.joinToString("") { "%02x".format(it) }
        fun validReceipt(value: String) = value.length == 64 && value.all { it in '0'..'9' || it in 'a'..'f' }
    }
}
@Serializable data class ReportReceipt(val id: String, val receipt: String, val createdAt: Long)
@Serializable class ReportStatus(val id: String, val status: String, val updatedAt: Double? = null) {
    val description get() = labels[status] ?: "Status unavailable"
    companion object {
        internal val labels = mapOf(
            "received" to "Received by the project operator", "reviewing" to "Under operator review",
            "closed" to "Review closed", "action_taken" to "Reviewed; action taken",
        )
    }
}

class ReceiptRepository(private val file: File, private val writer: FileWriter = DiskFiles.atomicWrite) {
    var receipts: List<ReportReceipt> = try {
        DiskFiles.readBounded(file, 1_000_000)?.let { vergeJson.decodeFromString<List<ReportReceipt>>(it.decodeToString()) }.orEmpty().also(::validate)
    } catch (_: IOException) { throw SafetyException(SafetyException.Kind.Storage) }
    catch (_: SerializationException) { throw SafetyException(SafetyException.Kind.Storage) }
        private set

    private fun validate(next: List<ReportReceipt>) {
        if (next.size > 200) throw SafetyException(SafetyException.Kind.Capacity)
        if (next.distinctBy { it.id }.size != next.size || next.any { !isUuid(it.id) || !ReportDraft.validReceipt(it.receipt) }) throw SafetyException(SafetyException.Kind.Storage)
    }
    private fun commit(next: List<ReportReceipt>) {
        validate(next)
        try { writer(vergeJson.encodeToString(next).encodeToByteArray(), file) } catch (_: IOException) { throw SafetyException(SafetyException.Kind.Storage) }
        receipts = next
    }
    fun save(draft: ReportDraft, now: Long = System.currentTimeMillis()) {
        val previous = receipts.firstOrNull { it.id == draft.requestId }
        if (previous != null) {
            if (previous.receipt != draft.receipt) throw SafetyException(SafetyException.Kind.Storage)
            return
        }
        commit(listOf(ReportReceipt(draft.requestId, draft.receipt, now)) + receipts)
    }
    fun remove(id: String) = commit(receipts.filter { it.id != id })
}

/** Reports carry no account credential, even when a person is signed in. */
class ReportClient(private val service: Service) {
    fun request(draft: ReportDraft) = post("api/safety-reports", vergeJson.encodeToString(draft))
    suspend fun submit(draft: ReportDraft) = send(request(draft), draft.requestId)
    suspend fun status(receipt: ReportReceipt) = send(post("api/safety-reports/status", vergeJson.encodeToString(mapOf("id" to receipt.id, "receipt" to receipt.receipt))), receipt.id)
    private fun post(path: String, body: String) =
        HttpRequest(service.page(path), "POST", mapOf("Origin" to service.origin, "Content-Type" to "application/json"), body.encodeToByteArray())
    private suspend fun send(request: HttpRequest, id: String): ReportStatus {
        val unavailable = SafetyException(SafetyException.Kind.Unavailable)
        val result = try { Http.send(request, 32_000) } catch (_: IOException) { throw unavailable }
        if ((result.status != 200 && result.status != 201) || !result.isJson) throw unavailable
        val status = try { vergeJson.decodeFromString<ReportStatus>(result.body.decodeToString()) } catch (_: SerializationException) { throw unavailable }
        if (status.id != id || status.status !in ReportStatus.labels) throw unavailable
        return status
    }
}

/** A display choice on this device. It is not a member block. */
class HiddenCoopRepository(private val file: File, private val writer: FileWriter = DiskFiles.atomicWrite) {
    var hidden: List<HiddenCoop> = try {
        DiskFiles.readBounded(file, 1_000_000)?.let { vergeJson.decodeFromString<List<HiddenCoop>>(it.decodeToString()) }.orEmpty().also(::validate)
    } catch (_: IOException) { throw SafetyException(SafetyException.Kind.HiddenList) }
    catch (_: SerializationException) { throw SafetyException(SafetyException.Kind.HiddenList) }
        private set

    private fun validate(next: List<HiddenCoop>) {
        if (next.size > 1000) throw SafetyException(SafetyException.Kind.HiddenFull)
        if (next.distinctBy { it.id }.size != next.size || next.any { !PublicSafety.validIdentifier(it.id) || !it.name.isWithin(160) }) throw SafetyException(SafetyException.Kind.HiddenList)
    }
    private fun commit(next: List<HiddenCoop>) {
        validate(next)
        try { writer(vergeJson.encodeToString(next).encodeToByteArray(), file) } catch (_: IOException) { throw SafetyException(SafetyException.Kind.HiddenList) }
        hidden = next
    }
    fun hide(coop: PublicCoop) { if (hidden.none { it.id == coop.id }) commit(hidden + HiddenCoop(coop.id, coop.name)) }
    fun unhide(id: String) = commit(hidden.filter { it.id != id })
}
