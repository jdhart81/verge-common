package org.vergecommon.app.core

import java.util.Locale
import java.util.UUID
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlinx.serialization.KSerializer
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.DoubleArraySerializer
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/**
 * Sources, colors, limits and words of the land map, shared with the website and the iPhone app
 * (content/land-map.json). Rules: docs/LAND_MAP.md.
 */
@Serializable class LandMapContent(
    val streetStyle: String, val photoTiles: String, val photoCredit: String, val photoZoom: Int, val colors: Colors,
    val drawZoom: Double, val landZoom: Double, val walk: Walk, val offline: Offline, val words: Words,
) {
    @Serializable class Colors(val mine: String, val record: String, val shown: String, val corridor: String, val line: String, val draft: String, val mark: String, val tree: String, val contour: String, val water: String)
    @Serializable class Walk(val accuracyMetres: Double, val stepMetres: Double, val closeMetres: Double, val looseMetres: Double, val maxCorners: Int, val maxFixes: Int, val jumpMetresPerSecond: Double)
    @Serializable class Words(val title: String, val providers: String, val location: String, val walkStart: String, val walkWeak: String, val walkNote: String, val draw: String, val zoom: String, val private: String, val empty: String, val corridor: String, val marks: String, val markWaiting: String, val markConflict: String, val terrain: String, val offline: String, val offlineTooBig: String)
    @Serializable class Offline(val streetMinZoom: Int, val streetMaxZoom: Int, val photoMinZoom: Int, val photoMaxZoom: Int, val maxTiles: Int, val maxBytes: Long, val maxAreas: Int)
    companion object { fun read(data: ByteArray) = vergeJson.decodeFromString<LandMapContent>(data.decodeToString()) }
}

/** Longitude and latitude, written as a pair. */
@Serializable(LandPoint.Pair::class) data class LandPoint(val lon: Double, val lat: Double) {
    /** About 10 cm; no stray digits. */
    fun rounded() = LandPoint(near(lon), near(lat))
    /** Halves round away from zero, as on the website and the iPhone. */
    private fun near(n: Double) = (if (n < 0) -1 else 1) * floor(abs(n) * 1e6 + 0.5) / 1e6
    fun metres(other: LandPoint) = hypot((other.lon - lon) * PER_DEGREE * cos((lat + other.lat) / 2 * PI / 180), (other.lat - lat) * PER_DEGREE)
    object Pair : KSerializer<LandPoint> {
        private val pair = DoubleArraySerializer()
        override val descriptor: SerialDescriptor = SerialDescriptor("LandPoint", pair.descriptor)
        override fun serialize(encoder: Encoder, value: LandPoint) = pair.serialize(encoder, doubleArrayOf(value.lon, value.lat))
        override fun deserialize(decoder: Decoder): LandPoint = pair.deserialize(decoder).let { if (it.size < 2) throw kotlinx.serialization.SerializationException("point") else LandPoint(it[0], it[1]) }
    }
    companion object { const val PER_DEGREE = 111_195.0 }
}

/** Slope, contours and where water gathers, worked out and worded by the server (lib/land-terrain.mjs, LT1 to LT7). */
@Serializable data class LandTerrain(
    val landId: String, val status: String, val note: String, val source: String, val words: List<String> = emptyList(), val short: String? = null,
    val contours: List<Line> = emptyList(), val water: List<Line> = emptyList(),
) { @Serializable data class Line(val line: List<LandPoint>, val label: String = "") }

/** What `GET /api/map` answers. The server decides what this person may see. */
@Serializable data class LandMapAnswer(val coops: List<Coop>, val land: List<Land>, val more: Int = 0, val corridor: List<Corridor> = emptyList()) {
    @Serializable data class Coop(val id: String, val name: String, val visibility: String, val steward: Boolean, val hidden: Int, val canAdd: Boolean)
    @Serializable data class Land(
        val id: String, val coopId: String, val coopName: String, val who: String, val name: String, val woods: Boolean,
        val reviewed: Boolean, val shown: Boolean, val squareMetres: Double? = null, val ring: List<LandPoint>,
        /** Which sides the reviewed corridor runs on past, in the server's words (MP7). Own land only. */
        val sides: String? = null,
    ) {
        val title get() = name.ifEmpty { if (woods) "Woods" else "Land" }
        val about get() = listOf(
            if (coopName == name) "" else coopName,
            squareMetres?.let { LandOutline.size(it, LandOutline.middle(ring)) }.orEmpty(),
            when { who == "shown" -> "A neighbor’s land, shown with their agreement"; who == "record" -> "A neighbor’s land. You see it because you are a steward"; shown -> "Yours. Members of this co-op can see its outline"; else -> "Yours. Only you and the stewards see it" },
        ).filter { it.isNotEmpty() }.joinToString(" · ")
    }
    @Serializable data class Corridor(val rings: List<List<LandPoint>>)
    val hidden get() = more + coops.sumOf { it.hidden }
    val hiddenWords get() = when (hidden) { 0 -> null; 1 -> "1 more piece is not shown, because its owner has not chosen to show it."; else -> "$hidden more pieces are not shown." }
}

/** WK1 to WK4, as lib/walk-land.mjs. Unchanged when a position is not kept. `at` is in milliseconds. */
class LandWalk(private val limits: LandMapContent.Walk, val path: List<Step> = emptyList()) {
    class Step(val point: LandPoint, val at: Double)
    @Serializable class Fix(val lon: Double, val lat: Double, val accuracy: Double, val at: Double)
    val points get() = path.map { it.point }
    val metres get() = path.zipWithNext { a, b -> a.point.metres(b.point) }.sum()
    fun with(fix: Fix): LandWalk {
        if (listOf(fix.lon, fix.lat, fix.accuracy, fix.at).any { !it.isFinite() } || fix.accuracy !in 0.0..limits.accuracyMetres || path.size >= limits.maxFixes) return this
        val point = LandPoint(fix.lon, fix.lat)
        path.lastOrNull()?.let { last ->
            val metres = last.point.metres(point)
            if (metres < limits.stepMetres || metres > limits.jumpMetresPerSecond * max(0.0, fix.at - last.at) / 1000) return this
        }
        return LandWalk(limits, path + Step(point, fix.at))
    }
    val corners: List<LandPoint> get() {
        val points = points.toMutableList()
        while (points.size > 3 && points.first().metres(points.last()) <= limits.closeMetres) points.removeAt(points.lastIndex)
        if (points.size < 3) return points.map { it.rounded() }
        val start = points.first()
        var far = 0
        points.forEachIndexed { i, p -> if (start.metres(p) > start.metres(points[far])) far = i }
        var loose = limits.looseMetres
        while (true) {
            val corners = thinned(points.subList(0, far + 1), loose) + thinned(points.subList(far, points.size) + start, loose).drop(1).dropLast(1)
            if (corners.size <= limits.maxCorners) return corners.map { it.rounded() }.distinct()
            loose *= 2
        }
    }
    /** The places along a walked line, never joined at its ends (walkedLine in lib/walk-land.mjs). */
    val line: List<LandPoint> get() {
        if (points.size < 2) return points.map { it.rounded() }
        var loose = limits.looseMetres
        while (true) { val kept = thinned(points, loose); if (kept.size <= limits.maxCorners) return kept.map { it.rounded() }; loose *= 2 }
    }
    private fun offLine(p: LandPoint, a: LandPoint, b: LandPoint): Double {
        val kx = LandPoint.PER_DEGREE * cos(a.lat * PI / 180); val ky = LandPoint.PER_DEGREE
        val px = (p.lon - a.lon) * kx; val py = (p.lat - a.lat) * ky; val bx = (b.lon - a.lon) * kx; val by = (b.lat - a.lat) * ky
        val length = bx * bx + by * by
        val t = if (length > 0) max(0.0, min(1.0, (px * bx + py * by) / length)) else 0.0
        return hypot(px - t * bx, py - t * by)
    }
    private fun thinned(points: List<LandPoint>, metres: Double): List<LandPoint> {
        val keep = hashSetOf(0, points.lastIndex); val todo = ArrayDeque(listOf(0 to points.lastIndex))
        while (todo.isNotEmpty()) {
            val (from, to) = todo.removeLast()
            var far = metres; var at = -1
            for (i in from + 1 until to) { val off = offLine(points[i], points[from], points[to]); if (off > far) { far = off; at = i } }
            if (at >= 0) { keep += at; todo += from to at; todo += at to to }
        }
        return points.filterIndexed { i, _ -> i in keep }
    }
}

/** An outline being drawn. The server checks it again when it is saved. */
data class LandOutline(val corners: List<LandPoint> = emptyList(), val chosen: Int? = null) {
    enum class Verdict { Few, Crossed, Big, Ready }
    /** A tap adds a corner, or moves the chosen one. */
    fun tap(point: LandPoint) = when {
        chosen != null && chosen in corners.indices -> LandOutline(corners.toMutableList().also { it[chosen] = point.rounded() })
        corners.size < MAXIMUM_CORNERS -> LandOutline(corners + point.rounded())
        else -> this
    }
    fun undo() = LandOutline(corners.dropLast(1))
    fun removeChosen() = LandOutline(corners.filterIndexed { i, _ -> i != chosen })
    val ring get() = if (corners.isEmpty()) corners else corners + corners.first()
    val squareMetres get() = area(ring)
    val verdict: Verdict get() {
        val sides = corners.size
        if (sides < 3) return Verdict.Few
        if (corners.toSet().size != sides) return Verdict.Crossed
        val ring = ring
        for (i in 0 until sides) for (j in i + 2 until sides) if (!(i == 0 && j == sides - 1) && touch(ring[i], ring[i + 1], ring[j], ring[j + 1])) return Verdict.Crossed
        val area = squareMetres
        return if (area < 0.5) Verdict.Crossed else if (area > MAXIMUM_SQUARE_METRES) Verdict.Big else Verdict.Ready
    }
    val words get() = when (verdict) {
        Verdict.Few -> if (corners.isEmpty()) "Tap each corner of your land, going around its edge." else "${corners.size} ${if (corners.size == 1) "corner" else "corners"}. Tap the next one."
        Verdict.Crossed -> "${corners.size} corners, but its edges cross. Undo, or tap a corner to move it."
        Verdict.Big -> "That is far larger than one piece of land. Zoom in until you can see your land, then start again."
        Verdict.Ready -> "${corners.size} corners, ${size(squareMetres, middle(corners))}. Tap a corner to move it, or tap to add another."
    }
    companion object {
        const val MAXIMUM_CORNERS = 200
        const val MAXIMUM_SQUARE_METRES = 200_000_000.0
        /** The same sum as the server (turf's geodesic area). */
        fun area(ring: List<LandPoint>): Double {
            val n = ring.size - 1
            if (n <= 2) return 0.0
            val total = (0 until n).sumOf { i ->
                val lower = ring[i]; val middle = ring[if (i + 1 == n) 0 else i + 1]; val upper = ring[if (i + 2 >= n) (i + 2) % n else i + 2]
                (upper.lon - lower.lon) * PI / 180 * sin(middle.lat * PI / 180)
            }
            return abs(total * 6371008.8 * 6371008.8 / 2)
        }
        fun middle(points: List<LandPoint>) = if (points.isEmpty()) null else LandPoint((points.minOf { it.lon } + points.maxOf { it.lon }) / 2, (points.minOf { it.lat } + points.maxOf { it.lat }) / 2)
        /** Where the US Geological Survey has photos, and acres come first (SURVEY_BOXES in lib/coverage.mjs). */
        fun inSurvey(p: LandPoint) = listOf(doubleArrayOf(-125.0, 24.0, -66.5, 49.5), doubleArrayOf(-180.0, 51.0, -129.0, 71.6), doubleArrayOf(-160.6, 18.8, -154.6, 22.4), doubleArrayOf(-67.4, 17.5, -64.4, 18.7))
            .any { p.lon in it[0]..it[2] && p.lat in it[1]..it[3] }
        fun size(squareMetres: Double, at: LandPoint?): String {
            fun show(value: Double) = if (value >= 100) "%,d".format(Locale.US, floor(value + 0.5).toLong()) else (if (value >= 10) "%.1f" else "%.2f").format(Locale.US, value)
            val acres = "${show(squareMetres / 4046.8564224)} acres"; val hectares = "${show(squareMetres / 10000)} hectares"
            return if (at != null && !inSurvey(at)) "about $hectares ($acres)" else "about $acres ($hectares)"
        }
        private fun touch(a: LandPoint, b: LandPoint, c: LandPoint, d: LandPoint): Boolean {
            fun cross(a: LandPoint, b: LandPoint, c: LandPoint) = (b.lon - a.lon) * (c.lat - a.lat) - (b.lat - a.lat) * (c.lon - a.lon)
            fun on(a: LandPoint, b: LandPoint, c: LandPoint) = abs(cross(a, b, c)) < 1e-12 && c.lon in min(a.lon, b.lon)..max(a.lon, b.lon) && c.lat in min(a.lat, b.lat)..max(a.lat, b.lat)
            return (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) || on(a, b, c) || on(a, b, d) || on(c, d, a) || on(c, d, b)
        }
    }
}

/** One piece of land being saved. Its request identity stays the same for every retry (MP5). */
class LandAttempt(name: String, land: String, coopId: String?, outline: LandOutline, confirmed: Boolean, outside: Boolean, locale: String = Locale.getDefault().toLanguageTag()) {
    private val text: String
    init {
        if (!name.trim().isWithin(100)) throw WorkspaceException.rejected("Give your land a name of up to 100 characters.")
        if (land !in listOf("woods", "open")) throw WorkspaceException.rejected("Say whether it is mostly woods, or a field or yard.")
        if (!confirmed) throw WorkspaceException.rejected("Confirm that this is your land, or that you have the owner’s permission.")
        if (outline.verdict != LandOutline.Verdict.Ready) throw WorkspaceException.rejected("Draw the outline of your land first.")
        val fields = sortedMapOf<String, JsonElement>(
            "confirmed" to JsonPrimitive(true), "land" to JsonPrimitive(land), "locale" to JsonPrimitive(locale), "name" to JsonPrimitive(name.trim()), "outside" to JsonPrimitive(outside),
            "requestId" to JsonPrimitive(UUID.randomUUID().toString()),
            "geometry" to JsonObject(mapOf("type" to JsonPrimitive("Polygon"), "coordinates" to JsonArray(listOf(JsonArray(outline.ring.map { JsonArray(listOf(JsonPrimitive(it.lon), JsonPrimitive(it.lat))) }))))),
        )
        if (coopId != null) fields["coopId"] = JsonPrimitive(coopId)
        text = vergeJson.encodeToString(JsonObject(fields))
    }
    fun body() = text.encodeToByteArray()
}
@Serializable class SavedLand(val coopId: String, val landId: String, val map: LandMapAnswer)
