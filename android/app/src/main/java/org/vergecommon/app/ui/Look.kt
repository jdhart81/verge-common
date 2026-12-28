package org.vergecommon.app.ui

import android.provider.Settings
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.graphics.toColorInt
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import kotlin.math.ceil
import org.vergecommon.app.core.Landscape

private fun ink(hex: String) = Color(hex.toColorInt())
private fun glyph(name: String, path: String) = ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f).addPath(addPathNodes(path), fill = SolidColor(Color.Black)).build()
/** Drawn for this app, so it needs no larger icon library. */
object Glyph {
    val Tree = glyph("Tree", "M12 2 L17 9 H14.6 L19 15 H13.2 V21 H10.8 V15 H5 L9.4 9 H7 Z")
    val Hills = glyph("Hills", "M1.5 19 L9 6 L13 13 L15.5 9.5 L22.5 19 Z")
    val Camera = glyph("Camera", "M9 4 L7.4 6 H4 A2 2 0 0 0 2 8 V18 A2 2 0 0 0 4 20 H20 A2 2 0 0 0 22 18 V8 A2 2 0 0 0 20 6 H16.6 L15 4 Z M12 17.5 A4.5 4.5 0 0 1 12 8.5 A4.5 4.5 0 0 1 12 17.5 Z M12 10.5 A2.5 2.5 0 0 0 12 15.5 A2.5 2.5 0 0 0 12 10.5 Z")
    val Walk = glyph("Walk", "M7 4 A3 3.6 0 0 1 10 8 C10 10 9.6 11 9.5 12 H5.5 C5.2 10.5 4 9.6 4 7.6 A3 3.6 0 0 1 7 4 Z M5.6 13.5 H9.4 A1.9 2 0 0 1 5.6 13.5 Z M17 8 A3 3.6 0 0 1 20 11.6 C20 13.6 18.8 14.5 18.5 16 H14.5 C14.4 15 14 14 14 12 A3 3.6 0 0 1 17 8 Z M14.6 17.5 H18.4 A1.9 2 0 0 1 14.6 17.5 Z")
    val Keep = glyph("Keep", "M10.8 3 H13.2 V11 H17 L12 16.5 L7 11 H10.8 Z M4 18.5 H20 V21 H4 Z")
}

private var hasGrown = false
/** The valley. Its two woods grow together once, when it first shows (LK3: never when the phone's animations are off). */
@Composable fun Valley(modifier: Modifier = Modifier, grows: Boolean = false) {
    val stores = LocalStores.current
    val art = stores.landscape
    val colors = art.seasons.getValue(if (isSystemInDarkTheme()) "night" else stores.season.word)
    val context = LocalContext.current
    val still = remember { Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f }
    val grown = remember { Animatable(if (!grows || still || hasGrown) 1f else 0f) }
    LaunchedEffect(Unit) { if (grown.value < 1f) { hasGrown = true; grown.animateTo(1f, tween(2400, 250, FastOutSlowInEasing)) } }
    Canvas(modifier.clearAndSetSemantics { }) {
        // All of it, with its foot at the bottom. A tall space gets more sky; a wide one continues with the mirror image on both sides.
        val scale = maxOf(minOf(size.width / art.size[0], size.height * 1.05f / art.size[1]), size.height / (art.size[1] * 1.6f))
        val left = (size.width - art.size[0] * scale) / 2; val top = size.height - art.size[1] * scale
        var tile = 0
        fun at(x: Float, y: Float) = Offset(left + (tile * art.size[0] + if (tile % 2 == 0) x else art.size[0] - x) * scale, top + y * scale)
        val sides = maxOf(0, ceil(left / (art.size[0] * scale)).toInt())
        drawRect(Brush.verticalGradient(colors.sky.map(::ink), 0f, at(0f, 300f).y))
        val sun = at(art.sun[0], art.sun[1]); val r = art.sun[2] * scale
        drawCircle(ink(colors.sun).copy(alpha = 0.35f), r * 1.7f, sun); drawCircle(ink(colors.sun), r, sun)
        fun shape(points: List<Offset>, color: String) = drawPath(Path().apply { points.forEachIndexed { i, p -> if (i == 0) moveTo(p.x, p.y) else lineTo(p.x, p.y) }; close() }, ink(color))
        for (side in -sides..sides) { tile = side
        listOf(art.far to colors.far, art.mid to colors.mid, art.near to colors.near, art.front to colors.front).forEach { (heights, color) ->
            shape(heights.mapIndexed { i, y -> at(i * art.step, y) } + at(art.size[0] + 2, heights.last()) + at(art.size[0] + 2, art.size[1] + 2) + at(-2f, art.size[1] + 2) + at(-2f, heights.first()), color)
        }
        shape(art.stream.map { at(it[0], it[1]) }, colors.stream)
        art.trees.forEach { (x, foot, height, kind, order) ->
            val h = height * if (order == 0f) 1f else ((grown.value * (art.last + 5) - order) / 5).coerceIn(0f, 1f)
            if (h > 0) {
                drawRect(ink(colors.trunk), at(x, foot - h * 0.22f) - Offset(h * 0.05f * scale, 0f), Size(h * 0.1f * scale, h * 0.22f * scale))
                if (kind == 0f) listOf(Triple(1f, 0.55f, 0.19f), Triple(0.78f, 0.32f, 0.26f), Triple(0.55f, 0.12f, 0.33f)).forEach { (tip, base, half) ->
                    shape(listOf(at(x, foot - h * tip), at(x + h * half, foot - h * base), at(x - h * half, foot - h * base)), colors.conifer)
                } else drawOval(ink(colors.broad), at(x, foot - h * 0.94f) - Offset(h * 0.3f * scale, 0f), Size(h * 0.6f * scale, h * 0.76f * scale))
            }
        }
        }
    }
}
/** The valley with words in its sky, across the top of a page. */
@Composable fun ValleyHeader(title: String, line: String = "", grows: Boolean = false) {
    val stores = LocalStores.current
    val color = ink(stores.landscape.seasons.getValue(if (isSystemInDarkTheme()) "night" else stores.season.word).ink)
    Box(Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp))) {
        Valley(Modifier.matchParentSize(), grows)
        Column(Modifier.fillMaxWidth().padding(start = 18.dp, end = 18.dp, top = 16.dp, bottom = 132.dp), Arrangement.spacedBy(3.dp)) {
            Text(title, Modifier.semantics { heading() }, color, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
            if (line.isNotEmpty()) Text(line, color = color, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
        }
    }
}
/** A neighbor's first letters on their own color. The name is always written beside it, so it says nothing aloud. */
@Composable fun Face(name: String, size: Dp = 40.dp) {
    val letters = Landscape.letters(name)
    Box(Modifier.size(size).background(ink(LocalStores.current.landscape.person(name)), CircleShape).clearAndSetSemantics { }, Alignment.Center) {
        if (letters.isEmpty()) Icon(Glyph.Tree, null, Modifier.size(size * 0.6f), Color.White)
        else Text(letters, color = Color.White, fontSize = with(LocalDensity.current) { (size * 0.4f).toSp() }, fontWeight = FontWeight.SemiBold, maxLines = 1)
    }
}
/** A co-op's own tile in a list. */
@Composable fun CoopTile(name: String) = Box(Modifier.size(46.dp).background(ink(LocalStores.current.landscape.person(name)), RoundedCornerShape(12.dp)).clearAndSetSemantics { }, Alignment.Center) {
    Icon(Glyph.Tree, null, Modifier.size(30.dp), Color.White)
}
@Composable fun CoopTitle(name: String, region: String) = Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
    CoopTile(name); Column(Modifier.weight(1f)) { Text(name, Modifier.semantics { heading() }, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary); Note(region) }
}
/** The day of a walk, like a leaf of a calendar. The words beside it say the date. */
@Composable fun DateTile(milliseconds: Double, zone: TimeZone = TimeZone.getDefault()) {
    val colors = MaterialTheme.colorScheme
    fun part(format: String) = SimpleDateFormat(format, Locale.getDefault()).apply { timeZone = zone }.format(Date(milliseconds.toLong()))
    val density = LocalDensity.current
    Column(Modifier.size(48.dp, 52.dp).clip(RoundedCornerShape(10.dp)).background(colors.primaryContainer).clearAndSetSemantics { }, horizontalAlignment = Alignment.CenterHorizontally) {
        Text(part("MMM").uppercase(), Modifier.fillMaxWidth().background(colors.primary).padding(vertical = 1.dp), colors.onPrimary, fontSize = with(density) { 11.dp.toSp() }, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center, maxLines = 1, lineHeight = with(density) { 15.dp.toSp() })
        Box(Modifier.weight(1f), Alignment.Center) { Text(part("d"), color = colors.onPrimaryContainer, fontSize = with(density) { 21.dp.toSp() }, fontWeight = FontWeight.Bold) }
    }
}
/** One of several equal choices, as a picture above its name. */
@Composable fun ToolTile(name: String, icon: ImageVector, modifier: Modifier = Modifier, onClick: () -> Unit) =
    Surface(onClick, modifier.heightIn(min = 68.dp), shape = RoundedCornerShape(14.dp), color = MaterialTheme.colorScheme.primaryContainer, contentColor = MaterialTheme.colorScheme.onPrimaryContainer) {
        Column(Modifier.padding(horizontal = 4.dp, vertical = 8.dp), Arrangement.spacedBy(3.dp, Alignment.CenterVertically), Alignment.CenterHorizontally) {
            Icon(icon, null, Modifier.size(24.dp)); Text(name, style = MaterialTheme.typography.labelMedium, textAlign = TextAlign.Center, maxLines = 2, lineHeight = 15.sp)
        }
    }
/** A card that stands out from the others: the next step, or a neighbor who joined. */
@Composable fun MossBlock(content: @Composable ColumnScope.() -> Unit) = Card(
    Modifier.fillMaxWidth(), RoundedCornerShape(16.dp), CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primaryContainer, contentColor = MaterialTheme.colorScheme.onPrimaryContainer),
) { Column(Modifier.fillMaxWidth().padding(16.dp), Arrangement.spacedBy(8.dp), content = content) }
