package org.vergecommon.app.core

import java.io.File
import java.io.IOException
import java.text.DateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.ln
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.tan
import kotlinx.serialization.SerialName
import kotlinx.serialization.SerializationException
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

class FieldBookException(message: String) : VergeException(message) {
    companion object {
        fun storage() = FieldBookException("This could not be saved on your phone. Free some space and try again. Nothing already saved was lost.")
        fun unreadable() = FieldBookException("The marks saved on this phone could not be opened. They have not been replaced. Unlock your phone and open the map again.")
        fun full() = FieldBookException("You can keep up to 2,000 marks. Remove some first.")
    }
}

/** A person's own field marks (FM1 to FM6 in lib/land-marks.mjs). Nobody else is ever sent one. */
@Serializable data class FieldMark(
    val id: String = UUID.randomUUID().toString(), val version: Int = 0, val kind: Kind, val points: List<LandPoint>,
    val name: String = "", val note: String = "", val species: String = "", val trunkCm: Double? = null, val markedAt: Long = System.currentTimeMillis(),
) {
    @Serializable enum class Kind(val label: String, val add: String, val least: Int) {
        @SerialName("tree") Tree("Tree", "A tree", 1), @SerialName("point") Point("Place", "A place", 1), @SerialName("line") Line("Line", "A line", 2), @SerialName("area") Area("Area", "An area", 3);
        val single get() = least == 1
        val wire get() = name.lowercase()
    }
    val title get() = name.ifEmpty { species.ifEmpty { kind.label } }
    val about get() = listOf(
        kind.label, if (name.isEmpty()) "" else species,
        when { kind == Kind.Line -> length(metres(points), points.firstOrNull()); kind == Kind.Area -> LandOutline.size(LandOutline(points).squareMetres, LandOutline.middle(points)); trunkCm != null -> "trunk ${"%.1f".format(Locale.US, trunkCm).removeSuffix(".0")} cm across"; else -> "" },
        DateFormat.getDateInstance(DateFormat.MEDIUM).format(Date(markedAt)),
    ).filter { it.isNotEmpty() }.joinToString(" · ")

    /** The same limits as the server, so a mark made with no signal is one it will take. */
    fun checked(): FieldMark {
        fun words(text: String, most: Int, what: String) = text.trim().also { if (it.length > most) throw FieldBookException("Keep $what to $most characters.") }
        val places = points.map { it.rounded() }
        if (places.size < kind.least || places.size > (if (kind.single) 1 else LandOutline.MAXIMUM_CORNERS)) throw FieldBookException("Place it on the map.")
        if (kind == Kind.Area && LandOutline(places).verdict != LandOutline.Verdict.Ready) throw FieldBookException("That area cannot be used. Its edges cross, or it is far too large.")
        if (kind == Kind.Line && metres(places) > 100_000) throw FieldBookException("That line is far longer than one piece of land.")
        val width = trunkCm.takeIf { kind == Kind.Tree }
        if (width != null && !(width > 0 && width <= 1500)) throw FieldBookException("Give the trunk’s width in centimetres, up to 1,500.")
        return copy(points = places, name = words(name, 100, "the name"), note = words(note, 1000, "the note"), species = if (kind == Kind.Tree) words(species, 80, "the kind of tree") else "", trunkCm = width?.let { floor(it * 10 + 0.5) / 10 })
    }
    companion object {
        fun metres(points: List<LandPoint>) = points.zipWithNext { a, b -> a.metres(b) }.sum()
        fun length(metres: Double, at: LandPoint?): String {
            fun near(n: Double) = "%,d".format(Locale.US, floor(n + 0.5).toLong())
            val feet = metres / 0.3048
            val metric = if (metres >= 1000) "%.2f km".format(Locale.US, metres / 1000) else "${near(metres)} m"
            val us = if (feet >= 5280) "%.2f miles".format(Locale.US, feet / 5280) else "${near(feet)} feet"
            return if (at != null && LandOutline.inSurvey(at)) "$us ($metric)" else "$metric ($us)"
        }
    }
}
@Serializable class FieldMarks(val marks: List<FieldMark>)
@Serializable class MarkResults(val results: List<One>) { @Serializable class One(val id: String, val status: String, val version: Int? = null, val error: String? = null, val mark: FieldMark? = null) }
/** What is sent for one mark: its content, or its removal. */
data class MarkChange(val mark: FieldMark, val removed: Boolean) {
    fun json(): JsonObject {
        val fields = sortedMapOf<String, JsonElement>("id" to JsonPrimitive(mark.id), "base" to JsonPrimitive(mark.version))
        if (removed) fields["removed"] = JsonPrimitive(true)
        else {
            fields["kind"] = JsonPrimitive(mark.kind.wire); fields["name"] = JsonPrimitive(mark.name); fields["note"] = JsonPrimitive(mark.note); fields["species"] = JsonPrimitive(mark.species); fields["markedAt"] = JsonPrimitive(mark.markedAt)
            fields["points"] = JsonArray(mark.points.map { JsonArray(listOf(JsonPrimitive(it.lon), JsonPrimitive(it.lat))) }); mark.trunkCm?.let { fields["trunkCm"] = JsonPrimitive(it) }
        }
        return JsonObject(fields)
    }
}

/**
 * Everything the map needs with no signal, for one account: its marks, sent or waiting, and the
 * last map the server gave. FB1 to FB6 are the iPhone's rules (ios/VergeCommon/FieldBook.swift):
 * on disk before the screen says saved; nothing is sent by itself; a refresh never replaces what is
 * waiting; an answer settles only what was sent; one account's marks open for no other; a file
 * that cannot be read is never replaced.
 */
@Serializable data class FieldBook(val owner: String, val session: String? = null, val entries: List<Entry> = emptyList(), val map: LandMapAnswer? = null, val format: Int = 1, val ground: List<Ground> = emptyList()) {
    /** Slope and water for land they were read for, so they draw with no signal. Each is good for one outline. */
    @Serializable data class Ground(val ring: List<LandPoint>, val terrain: LandTerrain)
    fun terrain(land: LandMapAnswer.Land) = ground.firstOrNull { it.terrain.landId == land.id && it.ring == land.ring }?.terrain
    fun keeping(terrain: LandTerrain, land: LandMapAnswer.Land) = copy(ground = (listOf(Ground(land.ring, terrain)) + ground.filter { it.terrain.landId != land.id }).take(10))
    @Serializable enum class State { Sent, Waiting, Removing }
    /** `elsewhere` is the version on the server when both devices changed it; with no `other`, it was removed there. */
    @Serializable data class Entry(val mark: FieldMark, val state: State, val problem: String? = null, val elsewhere: Int? = null, val other: FieldMark? = null)
    val shown get() = entries.filter { it.state != State.Removing }
    val waiting get() = entries.filter { it.state != State.Sent && it.elsewhere == null }
    val conflicts get() = entries.filter { it.elsewhere != null }
    val unsent get() = entries.count { it.state != State.Sent }
    /** The next changes to send, a few at a time. */
    val changes get() = waiting.filter { it.problem == null }.take(BATCH).map { MarkChange(it.mark, it.state == State.Removing) }

    private fun change(id: String, work: (Entry) -> Entry?) = copy(entries = entries.mapNotNull { if (it.mark.id == id) work(it) else it })
    fun saving(mark: FieldMark): FieldBook {
        val checked = mark.checked()
        if (entries.any { it.mark.id == mark.id }) return change(mark.id) { Entry(checked.copy(version = it.mark.version), State.Waiting, elsewhere = it.elsewhere, other = it.other) }
        if (shown.size >= LIMIT) throw FieldBookException.full()
        return copy(entries = listOf(Entry(checked, State.Waiting)) + entries)
    }
    /** Even a mark never confirmed may have reached the server, so its removal is sent too. */
    fun removing(id: String) = change(id) { it.copy(state = State.Removing, problem = null) }
    fun settled(sent: List<MarkChange>, answers: List<MarkResults.One>) = sent.fold(this) { book, change ->
        val answer = answers.firstOrNull { it.id == change.mark.id }
        if (answer == null) book else book.change(change.mark.id) { entry ->
            val same = entry.mark == change.mark && (entry.state == State.Removing) == change.removed
            when (answer.status) {
                "saved" -> if (same && change.removed) null else entry.copy(mark = entry.mark.copy(version = answer.version ?: entry.mark.version), state = if (same) State.Sent else entry.state)
                "conflict" -> if (change.removed && answer.mark == null) null else entry.copy(elsewhere = answer.version ?: 0, other = answer.mark)
                else -> if (same) entry.copy(problem = answer.error ?: "This mark was not accepted.") else entry
            }
        }
    }
    fun retryingProblems() = copy(entries = entries.map { it.copy(problem = null) })
    fun keepingMine(id: String) = change(id) { entry ->
        if (entry.elsewhere == null) entry
        else entry.copy(mark = if (entry.other == null) entry.mark.copy(id = UUID.randomUUID().toString(), version = 0) else entry.mark.copy(version = entry.elsewhere), elsewhere = null, other = null)
    }
    fun usingOther(id: String) = change(id) { entry -> if (entry.elsewhere == null) entry else entry.other?.let { Entry(it, State.Sent) } }
    fun refreshed(marks: List<FieldMark>): FieldBook {
        val pending = entries.filter { it.state != State.Sent }; val held = pending.mapTo(HashSet()) { it.mark.id }
        return copy(entries = pending + marks.filter { it.id !in held }.map { Entry(it, State.Sent) })
    }
    fun signedOut() = copy(session = null, map = null, ground = emptyList(), entries = entries.filter { it.state != State.Sent })
    companion object { const val LIMIT = 2000; const val BATCH = 10; fun digest(text: String) = sha256(text.encodeToByteArray()) }
}

/** One file for each account, named by a digest. */
class FieldBookFolder(private val folder: File, private val writer: FileWriter = DiskFiles.atomicWrite) {
    private fun file(owner: String) = File(folder, "${FieldBook.digest(owner)}.json")
    private fun read(file: File): FieldBook? = try {
        DiskFiles.readBounded(file, 12_000_000)?.let { data -> vergeJson.decodeFromString<FieldBook>(data.decodeToString()).also { if (it.format != 1) throw FieldBookException.unreadable() } }
    } catch (_: IOException) { throw FieldBookException.unreadable() } catch (_: SerializationException) { throw FieldBookException.unreadable() } catch (_: IllegalArgumentException) { throw FieldBookException.unreadable() }
    fun open(owner: String) = read(file(owner)) ?: FieldBook(owner)
    /** The book of the sign-in this phone already holds, with no signal to ask whose it is. */
    fun openSession(session: String): FieldBook? = folder.listFiles().orEmpty().filter { it.extension == "json" }
        .firstNotNullOfOrNull { file -> try { read(file)?.takeIf { it.session == session } } catch (_: FieldBookException) { null } }
    fun save(book: FieldBook) {
        try { folder.mkdirs(); writer(vergeJson.encodeToString(book).encodeToByteArray(), file(book.owner)) } catch (_: IOException) { throw FieldBookException.storage() }
    }
    /** FB5: every book but the one for `session` keeps only what is still waiting, and no file when nothing is. */
    fun closeOthers(session: String?) {
        for (file in folder.listFiles().orEmpty().filter { it.extension == "json" }) {
            val book = (try { read(file) } catch (_: FieldBookException) { null }) ?: continue
            if (book.session == null || book.session == session) continue
            val left = book.signedOut()
            if (left.entries.isEmpty()) file.delete() else try { save(left) } catch (_: FieldBookException) { }
        }
    }
    /** Deleting the account takes its marks from this phone as well. */
    fun erase(session: String) { openSession(session)?.let { file(it.owner).delete() } }
}

/** How many map pictures an area takes (OA1 to OA3 in lib/offline-area.mjs). */
class OfflineArea(val west: Double, val south: Double, val east: Double, val north: Double, o: LandMapContent.Offline) {
    private fun column(lon: Double, z: Int) = floor((lon + 180) / 360 * 2.0.pow(z)).toInt()
    private fun row(lat: Double, z: Int): Int { val r = max(-85.0, min(85.0, lat)) * PI / 180; return floor((1 - ln(tan(r) + 1 / cos(r)) / PI) / 2 * 2.0.pow(z)).toInt() }
    private fun count(from: Int, to: Int) = (from..to).sumOf { (column(east, it) - column(west, it) + 1) * (row(south, it) - row(north, it) + 1) }
    val photo = LandOutline.inSurvey(LandPoint((west + east) / 2, (south + north) / 2))
    val tiles = count(o.streetMinZoom, o.streetMaxZoom) + if (photo) count(o.photoMinZoom, o.photoMaxZoom) else 0
    val allowed = west < east && south < north && tiles <= o.maxTiles
}
