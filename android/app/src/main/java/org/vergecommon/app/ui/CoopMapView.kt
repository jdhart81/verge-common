package org.vergecommon.app.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.vergecommon.app.core.CoopMap

// Fixed light paper, like the website, so the colors mean the same in dark mode.
private val paper = Color(0xFFF4F1EA)
private val ink = Color(0xFF142D24)
private val corridor = Color(0xFF9DBFA6)
private val CoopMap.Owner.color get() = when (this) {
    CoopMap.Owner.Mine -> Color(0xFF17513B); CoopMap.Owner.Shown -> Color(0xFF2C6777); CoopMap.Owner.Record -> Color(0xFF6B4A33)
}

/** The co-op map with its key and the same facts in words. Drawn on this device; no map provider is asked. */
@Composable fun CoopMapView(map: CoopMap, page: String) {
    val measurer = rememberTextMeasurer()
    Canvas(
        Modifier.fillMaxWidth().aspectRatio((CoopMap.WIDTH / CoopMap.HEIGHT).toFloat()).clip(RoundedCornerShape(12.dp)).background(paper)
            .semantics { contentDescription = map.label; role = Role.Image },
    ) {
        val k = size.width / CoopMap.WIDTH.toFloat()
        fun at(p: CoopMap.Point) = Offset(p.x.toFloat() * k, p.y.toFloat() * k)
        fun path(points: List<CoopMap.Point>) = Path().apply {
            points.forEachIndexed { i, p -> val o = at(p); if (i == 0) moveTo(o.x, o.y) else lineTo(o.x, o.y) }
            close()
        }
        fun words(text: String, small: Boolean = false) = measurer.measure(text, TextStyle(ink, if (small) 11.sp else 12.sp, FontWeight.Bold), maxLines = 1)
        map.network.forEach { drawPath(path(it), corridor) }
        map.pieces.forEach { piece ->
            val shape = path(piece.points)
            drawPath(shape, piece.who.color, alpha = 0.24f)
            val dash = if (piece.who == CoopMap.Owner.Record) PathEffect.dashPathEffect(floatArrayOf(5.dp.toPx(), 4.dp.toPx())) else null
            drawPath(shape, piece.who.color, style = Stroke(2.dp.toPx(), join = StrokeJoin.Round, pathEffect = dash))
        }
        map.meets.forEach { drawCircle(Color.White, 6.dp.toPx(), at(it)); drawCircle(ink, 6.dp.toPx(), at(it), style = Stroke(2.5.dp.toPx())) }
        map.pieces.forEachIndexed { index, piece ->
            if (piece.name.isEmpty()) return@forEachIndexed
            val text = words(if (piece.name.length > 18) piece.name.take(17) + "…" else piece.name)
            val gap = 3.dp.toPx()
            val middle = ((piece.points.minOf { it.x } + piece.points.maxOf { it.x }) / 2).toFloat() * k
            val x = (middle - text.size.width / 2f).coerceIn(gap, max(gap, size.width - text.size.width - gap))
            // above and below in turn
            val y = if (index % 2 == 0) piece.points.minOf { it.y }.toFloat() * k - text.size.height - gap else piece.points.maxOf { it.y }.toFloat() * k + gap
            drawRoundRect(paper, Offset(x - gap, y), Size(text.size.width + 2 * gap, text.size.height.toFloat()), CornerRadius(gap), alpha = 0.75f)
            drawText(text, topLeft = Offset(x, y))
        }
        val edge = 8.dp.toPx()
        drawText(words("N ↑", true), topLeft = Offset(edge, 4.dp.toPx()))
        val base = size.height - edge
        val end = edge + map.scalePx.toFloat() * k
        val tick = 4.dp.toPx()
        drawPath(Path().apply { moveTo(edge, base - tick); lineTo(edge, base); lineTo(end, base); lineTo(end, base - tick) }, ink, style = Stroke(1.5.dp.toPx()))
        val scale = words(map.scaleWords, true)
        drawText(scale, topLeft = Offset(end + tick, size.height - scale.size.height - tick))
    }
    map.lines.forEach { Name(it) }
    fun has(who: CoopMap.Owner) = map.pieces.any { it.who == who }
    if (has(CoopMap.Owner.Mine)) Key(CoopMap.Owner.Mine.color, "Your land")
    if (has(CoopMap.Owner.Shown)) Key(CoopMap.Owner.Shown.color, "Land a neighbor chose to show")
    if (has(CoopMap.Owner.Record)) Key(CoopMap.Owner.Record.color, "Members’ land you review as a steward")
    if (map.network.isNotEmpty()) Key(corridor, "The co-op’s reviewed corridor", solid = true)
    if (map.meets.isNotEmpty()) Key(ink, "Where two pieces sit side by side", round = true)
    Note("A drawing of recorded outlines, not a survey. It says nothing about wildlife movement. Drawn on this device.")
    if (has(CoopMap.Owner.Mine)) WebLink("Choose what neighbors see, on the website", page)
}
private fun max(a: Float, b: Float) = if (a > b) a else b
@Composable private fun Key(color: Color, words: String, solid: Boolean = false, round: Boolean = false) =
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
        val shape = if (round) CircleShape else RoundedCornerShape(3.dp)
        Spacer(Modifier.size(14.dp).background(if (round) Color.White else paper, shape).background(if (round) Color.Transparent else color.copy(alpha = if (solid) 1f else 0.35f), shape).border(2.dp, color, shape))
        Note(words)
    }
