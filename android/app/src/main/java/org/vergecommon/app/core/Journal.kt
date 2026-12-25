package org.vergecommon.app.core

import java.io.File
import java.io.IOException
import java.net.URI
import java.time.DateTimeException
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.UUID
import kotlinx.serialization.SerializationException
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

class DraftException(val kind: Kind) : VergeException(kind.text) {
    enum class Kind(val text: String) {
        Conflict("A backup note has the same ID as an edited note on this device. Nothing was imported. Keep both backups and resolve the difference before retrying."),
        Invalid("Check the date, text limits, and HTTPS reference. All observation fields except reference are required."),
        Unsupported("This journal could not be read. Existing data has been preserved."),
        Capacity("The journal is full. Export and remove older drafts before adding more."),
        Storage("The journal could not be saved. Nothing was changed. Free some space and try again."),
    }
}

/** Same JSON as the iPhone app, so a journal backup moves between the two. */
@Serializable data class FieldDraft(
    val id: String, val place: String, val date: String, val method: String, val finding: String,
    val reference: String = "",
    /** A missing zone marks an old draft whose original UTC date is kept. */
    val timeZone: String? = null,
) {
    val zone: ZoneId get() = timeZone?.let { try { ZoneId.of(it) } catch (_: DateTimeException) { null } } ?: ZoneOffset.UTC
    /** Start of the chosen calendar day, in the place the note was made. */
    val observationDay: Instant? get() = try {
        LocalDate.parse(date).takeIf { it.year in 1..9999 }?.atStartOfDay(zone)?.toInstant()
    } catch (_: DateTimeException) { null }

    /** What a new note still lacks, in the order of the form. */
    val missing: String? get() = listOf("the place name" to place, "how you checked" to method, "what you found" to finding).filter { it.second.isBlank() }
        .takeIf { it.isNotEmpty() }?.joinToString(", ", "Not saved yet. Still needed: ", ".") { it.first }
    fun validated(): FieldDraft {
        val zoneIsKnown = timeZone == null || try { ZoneId.of(timeZone); true } catch (_: DateTimeException) { false }
        if (!isUuid(id) || !place.isWithin(200) || !method.isWithin(1000) || !finding.isWithin(2000) ||
            !reference.isWithin(500, required = false) || !zoneIsKnown || observationDay == null || !referenceIsSafe()
        ) throw DraftException(DraftException.Kind.Invalid)
        return this
    }
    private fun referenceIsSafe(): Boolean {
        if (reference.isEmpty()) return true
        val url = try { URI(reference) } catch (_: Exception) { return false }
        return url.scheme == "https" && !url.host.isNullOrEmpty() && url.rawUserInfo == null
    }
    companion object {
        /** iOS writes identifiers in capitals; matching it keeps submission identities equal. */
        fun newId() = UUID.randomUUID().toString().uppercase()
        fun today(now: Instant = Instant.now(), zone: ZoneId = ZoneId.systemDefault()): String = now.atZone(zone).toLocalDate().toString()
        fun blank() = FieldDraft(newId(), "", today(), "", "", "", ZoneId.systemDefault().id)
    }
}

@Serializable class FieldExport(val draft: FieldDraft, val format: String, val version: Int) {
    companion object {
        private val pretty = Json(vergeJson) { prettyPrint = true }
        fun data(draft: FieldDraft) = pretty.encodeToString(FieldExport(draft, "verge-field-draft", 1)).encodeToByteArray()
    }
}

@Serializable private class JournalFile(val drafts: List<FieldDraft>, val version: Int)

/** Owns disk state. Changes are published only after a successful atomic write. */
class JournalRepository(private val file: File, private val writer: FileWriter = DiskFiles.atomicWrite) {
    var drafts: List<FieldDraft> = read(file)
        private set

    fun save(draft: FieldDraft) {
        draft.validated()
        commit(if (drafts.any { it.id == draft.id }) drafts.map { if (it.id == draft.id) draft else it } else listOf(draft) + drafts)
    }
    fun remove(id: String) = commit(drafts.filter { it.id != id })
    fun removeAll() = commit(emptyList())
    /** A conflict rejects the whole import; an edited note is never silently replaced. */
    fun merge(incoming: List<FieldDraft>): Int {
        val next = drafts.toMutableList()
        for (draft in incoming) {
            val existing = next.firstOrNull { it.id.equals(draft.id, ignoreCase = true) }
            if (existing == null) next.add(draft.validated())
            else if (existing != draft) throw DraftException(DraftException.Kind.Conflict)
        }
        val added = next.size - drafts.size
        if (added > 0) commit(next)
        return added
    }
    fun backup(): ByteArray = encode(drafts)
    private fun commit(next: List<FieldDraft>) {
        val data = encode(next)
        try { writer(data, file) } catch (_: IOException) { throw DraftException(DraftException.Kind.Storage) }
        drafts = next
    }
    companion object {
        const val MAXIMUM_BYTES = 10_000_000
        fun decode(data: ByteArray): List<FieldDraft> {
            val stored = try { vergeJson.decodeFromString<JournalFile>(data.decodeToString(throwOnInvalidSequence = true)) }
            catch (_: SerializationException) { throw DraftException(DraftException.Kind.Unsupported) }
            catch (_: CharacterCodingException) { throw DraftException(DraftException.Kind.Unsupported) }
            if (stored.version != 1 || stored.drafts.size > 1000 || !stored.drafts.areDistinct()) throw DraftException(DraftException.Kind.Unsupported)
            return stored.drafts.map { it.validated() }
        }
        private fun List<FieldDraft>.areDistinct() = distinctBy { it.id.uppercase() }.size == size
        private fun read(file: File): List<FieldDraft> {
            val data = try { DiskFiles.readBounded(file, MAXIMUM_BYTES) } catch (_: IOException) { throw DraftException(DraftException.Kind.Unsupported) }
            return data?.let(::decode) ?: emptyList()
        }
        private fun encode(drafts: List<FieldDraft>): ByteArray {
            if (!drafts.areDistinct()) throw DraftException(DraftException.Kind.Unsupported)
            if (drafts.size > 1000) throw DraftException(DraftException.Kind.Capacity)
            val data = vergeJson.encodeToString(JournalFile(drafts.map { it.validated() }, 1)).encodeToByteArray()
            if (data.size > MAXIMUM_BYTES) throw DraftException(DraftException.Kind.Capacity)
            return data
        }
    }
}
