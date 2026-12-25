package org.vergecommon.app.core

import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sign
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull

/**
 * The co-op map, as lib/coop-land-map.mjs draws it on the website (LM1 to LM6 there). It draws only
 * what this member's own copy of the co-op holds: their land, outlines whose owners chose to show
 * them, and the reviewed corridor. Everything else is a count. Nothing is sent. The member's own
 * corridor sketch is left to the website. The tests share ios/CoreTests/Fixtures/coop-map.json with
 * the website and the iPhone app.
 */
class CoopMap private constructor(
    val pieces: List<Piece>, val meets: List<Point>, val network: List<List<Point>>,
    val lines: List<String>, val label: String, val scalePx: Double, val scaleWords: String,
) {
    data class Point(val x: Double, val y: Double)
    enum class Owner { Mine, Record, Shown }
    data class Piece(val who: Owner, val name: String, val points: List<Point>)

    companion object {
        const val WIDTH = 720.0
        const val HEIGHT = 420.0
        private const val PADDING = 48.0
        /** Outlines at most this many metres apart are side by side. It compares outlines only. */
        const val NEAR = 30.0
        private const val METRES_PER_DEGREE = 111_195.0

        /** Null when there is no land to draw. */
        fun of(state: MemberWorkspace): CoopMap? {
            val land = mutableListOf<Piece>()
            var unreadable = 0
            for (parcel in state.parcels) {
                val boundary = parcel.boundaries?.lastOrNull()
                if (parcel.status == "withdrawn" || boundary == null || boundary.status == "rejected") continue
                val drawn = boundary.geometry["coordinates"].list()?.firstOrNull()
                if ((drawn.list()?.size ?: 0) < 4) continue
                val ring = ring(drawn)
                if (ring == null) unreadable++ else land += Piece(if (parcel.mine == true) Owner.Mine else Owner.Record, parcel.name, ring)
            }
            for (other in state.sharedLand["others"].list().orEmpty()) {
                val ring = ring(other["ring"])
                if (ring == null) unreadable++ else land += Piece(Owner.Shown, "", ring)
            }
            if (land.isEmpty()) return null
            val hidden = (state.sharedLand["hidden"].number() ?: 0.0).toInt() + unreadable

            // one projection and one scale for everything, north up
            val all = Box(land.flatMap { it.points })
            val midLat = (all.y0 + all.y1) / 2
            val midLon = (all.x0 + all.x1) / 2
            val east = METRES_PER_DEGREE * max(1e-6, cos(Math.toRadians(midLat)))
            fun metres(p: Point) = Point((p.x - midLon) * east, (midLat - p.y) * METRES_PER_DEGREE)
            val scale = min((WIDTH - 2 * PADDING) / max(1.0, (all.x1 - all.x0) * east), (HEIGHT - 2 * PADDING) / max(1.0, (all.y1 - all.y0) * METRES_PER_DEGREE))
            fun onPage(m: Point) = Point(WIDTH / 2 + m.x * scale, HEIGHT / 2 + m.y * scale)

            val inMetres = land.map { it.points.map(::metres) }
            val meets = inMetres.indices.flatMap { i -> (i + 1 until inMetres.size).mapNotNull { j -> meetingPoint(inMetres[i], inMetres[j])?.let(::onPage) } }

            // the co-op's reviewed corridor
            val network = state.projects.filter { it.kind == "woodland" }.flatMap { project ->
                val layers = state.woodlandLayers.list().orEmpty().lastOrNull { it["projectId"].text() == project.id && it["status"].text() == "reviewed" }["layers"]
                (layers["retained"].list().orEmpty() + layers["coreAreas"].list().orEmpty()).flatMap { polygons(it["geometry"]) }.flatMap { polygon ->
                    val rings = polygon.map(::ring)
                    if (rings.any { it == null }) emptyList() else rings.filterNotNull().map { ring -> ring.map { onPage(metres(it)) } }
                }
            }

            val steps = listOf(10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000)
            val bar = steps.lastOrNull { it * scale <= WIDTH / 4 } ?: steps[0]
            val lines = listOfNotNull(
                "${land.size} ${if (land.size == 1) "piece" else "pieces"} of land on this map",
                if (meets.isEmpty()) null else if (meets.size == 1) "Two of them sit side by side" else "${meets.size} pairs sit side by side",
                if (hidden == 0) null else if (hidden == 1) "1 more piece is not shown, because its owner has not chosen to show it"
                else "$hidden more pieces are not shown, because their owners have not chosen to show them",
            )
            return CoopMap(
                land.zip(inMetres) { piece, points -> piece.copy(points = points.map(::onPage)) }, meets, network, lines,
                "Map of the co-op’s land, north at the top. ${lines.joinToString(". ")}.${if (network.isEmpty()) "" else " The reviewed corridor is drawn too."}",
                bar * scale, if (bar >= 1000) "${bar / 1000} km" else "$bar m",
            )
        }

        private operator fun JsonElement?.get(key: String): JsonElement? = (this as? JsonObject)?.get(key)
        private fun JsonElement?.list(): List<JsonElement>? = this as? JsonArray
        private fun JsonElement?.text() = (this as? JsonPrimitive)?.takeIf { it.isString }?.contentOrNull
        private fun JsonElement?.number() = (this as? JsonPrimitive)?.takeIf { !it.isString }?.doubleOrNull
        private fun ring(value: JsonElement?): List<Point>? {
            val list = value.list()?.takeIf { it.size >= 4 } ?: return null
            return list.map { point -> Point(point.list()?.getOrNull(0).number() ?: return null, point.list()?.getOrNull(1).number() ?: return null) }
        }
        private fun polygons(geometry: JsonElement?): List<List<JsonElement>> = when (geometry["type"].text()) {
            "Polygon" -> listOf(geometry["coordinates"].list().orEmpty())
            "MultiPolygon" -> geometry["coordinates"].list().orEmpty().mapNotNull { it.list() }
            else -> emptyList()
        }
        private class Box(ring: List<Point>) { val x0 = ring.minOf { it.x }; val y0 = ring.minOf { it.y }; val x1 = ring.maxOf { it.x }; val y1 = ring.maxOf { it.y } }
        private fun cross(a: Point, b: Point, c: Point, d: Point): Boolean {
            fun side(p: Point, q: Point, r: Point) = sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x))
            return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0
        }
        private fun onto(p: Point, q: Point, r: Point): Point {
            val dx = r.x - q.x
            val dy = r.y - q.y
            val length = dx * dx + dy * dy
            val t = if (length > 0) (((p.x - q.x) * dx + (p.y - q.y) * dy) / length).coerceIn(0.0, 1.0) else 0.0
            return Point(q.x + t * dx, q.y + t * dy)
        }
        /** Where two rings, in metres, come within [NEAR] of each other: the middle of that stretch. */
        fun meetingPoint(a: List<Point>, b: List<Point>): Point? {
            val p = Box(a)
            val q = Box(b)
            if (p.x0 - q.x1 > NEAR || q.x0 - p.x1 > NEAR || p.y0 - q.y1 > NEAR || q.y0 - p.y1 > NEAR) return null
            val close = mutableListOf<Point>()
            fun check(from: Point, to: Point) { if (hypot(from.x - to.x, from.y - to.y) <= NEAR) close += Point((from.x + to.x) / 2, (from.y + to.y) / 2) }
            for (i in 0 until a.size - 1) for (j in 0 until b.size - 1) {
                if (cross(a[i], a[i + 1], b[j], b[j + 1])) check(a[i], a[i])
                check(a[i], onto(a[i], b[j], b[j + 1])); check(a[i + 1], onto(a[i + 1], b[j], b[j + 1]))
                check(b[j], onto(b[j], a[i], a[i + 1])); check(b[j + 1], onto(b[j + 1], a[i], a[i + 1]))
            }
            return if (close.isEmpty()) null else Point(close.sumOf { it.x } / close.size, close.sumOf { it.y } / close.size)
        }
    }
}
