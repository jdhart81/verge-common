package org.vergecommon.app.ui

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Typeface
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import java.io.File
import org.vergecommon.app.BuildConfig
import org.vergecommon.app.Screen
import org.vergecommon.app.core.*

/** The switch, on Home. */
@Composable fun NewsSwitch() {
    val news = LocalStores.current.news
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { news.turnOn() }
    fun set(on: Boolean) { if (!on) news.turnOff() else if (news.allowed || Build.VERSION.SDK_INT < 33) news.turnOn() else ask.launch(android.Manifest.permission.POST_NOTIFICATIONS) }
    Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).toggleable(news.on, role = Role.Switch) { set(it) }, verticalAlignment = Alignment.CenterVertically) {
        Text("Tell me what’s new", Modifier.weight(1f), style = MaterialTheme.typography.titleMedium); Switch(news.on, null)
    }
    news.message?.let { Problem(it) }
    Note("Replies to you, new posts, neighbors who join, your landscape growing, and events you are going to. Your phone checks a few times a day and shows who and which co-op, never the words of a post.")
}

/** A public co-op opened from a link. */
class LinkedCoopScreen(val link: AppLink) : Screen("Opening the co-op") { var message by mutableStateOf<String?>(null); var tries by mutableIntStateOf(0) }
@Composable fun LinkedCoop(screen: LinkedCoopScreen) {
    val stores = LocalStores.current
    LaunchedEffect(screen.tries) {
        screen.message = null
        try { val coop = CommunityClient(stores.service).coop(screen.link, stores.service); stores.navigator.close(screen); stores.navigator.open(CoopScreen(coop)); if (screen.link is AppLink.Short) stores.navigator.open(ValleyScreen(coop.id, coop.name, true)) } // SN1; the co-op's page is one step back
        catch (error: VergeException) { screen.message = error.message }
    }
    Page { section { screen.message?.let { Problem(it); Action("Try again") { screen.tries++ } } ?: Working("Opening the co-op…") } }
}

/** The picture of a co-op's progress, drawn like the website's (progressSvg in lib/share-picture.mjs). */
fun progressPicture(words: ProgressWords, art: Landscape): Bitmap {
    val made = Bitmap.createBitmap(1200, 630, Bitmap.Config.ARGB_8888); val canvas = Canvas(made); canvas.drawColor(0xFF17513B.toInt())
    // LK5: the same quiet hills as the website's picture. They say nothing about this co-op.
    listOf(art.near to 0xFF1C5C42, art.front to 0xFF21664A).forEach { (heights, green) ->
        val hill = android.graphics.Path().apply { moveTo(0f, 630f); heights.forEachIndexed { i, y -> lineTo(i * art.step * 1.2f, 630 - (520 - y) * 0.9f) }; lineTo(1200f, 630f); close() }
        canvas.drawPath(hill, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = green.toInt() })
    }
    val pale = 0xFFDCEAD0.toInt(); val white = 0xFFFFFFFF.toInt()
    fun text(value: String, y: Float, size: Float, color: Int, bold: Boolean = false, right: Boolean = false) {
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { textSize = size; this.color = color; typeface = if (bold) Typeface.DEFAULT_BOLD else Typeface.DEFAULT; if (right) textAlign = Paint.Align.RIGHT }
        while (paint.measureText(value) > 1080 && paint.textSize > 16) paint.textSize -= 1
        canvas.drawText(value, if (right) 1140f else 60f, y, paint)
    }
    if (words.name.isNotEmpty()) text(words.name, 110f, 34f, pale)
    text(words.headline, 190f, 54f, white, bold = true)
    words.facts.forEachIndexed { i, fact -> text(fact, 280f + i * 58, 40f, white) }
    words.progress?.takeIf { it.woodlots > 0 }?.let {
        val bar = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = 0xFF2F6B52.toInt() }; canvas.drawRoundRect(60f, 470f, 1140f, 496f, 13f, 13f, bar)
        if (it.joined > 0) canvas.drawRoundRect(60f, 470f, 60f + maxOf(26f, 1080f * it.joined / it.woodlots), 496f, 13f, 13f, bar.apply { color = 0xFFB7D99A.toInt() })
    }
    text(words.caption, 570f, 24f, pale); text("VergeCommon", 570f, 28f, white, bold = true, right = true)
    return made
}
private fun sharePicture(context: Context, picture: Bitmap, words: ProgressWords) {
    val file = File(context.cacheDir, "shared").apply { mkdirs() }.resolve("our-co-op.png")
    file.outputStream().use { picture.compress(Bitmap.CompressFormat.PNG, 100, it) }
    val address = FileProvider.getUriForFile(context, "${BuildConfig.APPLICATION_ID}.shared", file)
    val send = Intent(Intent.ACTION_SEND).setType("image/png").putExtra(Intent.EXTRA_STREAM, address).putExtra(Intent.EXTRA_TEXT, words.whole).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    send.clipData = android.content.ClipData.newRawUri(null, address)
    context.startActivity(Intent.createChooser(send, "Share our progress"))
}
class ProgressScreen(val coops: List<HomeCoop>) : Screen("Share our progress") {
    override val isPrivate get() = true
    var coop by mutableStateOf(coops.first()); var words by mutableStateOf<ProgressWords?>(null); var message by mutableStateOf<String?>(null); var tries by mutableIntStateOf(0)
}
@OptIn(ExperimentalLayoutApi::class)
@Composable fun Progress(screen: ProgressScreen) {
    val stores = LocalStores.current; val context = LocalContext.current
    LaunchedEffect(screen.coop, screen.tries) {
        screen.words = null; screen.message = null
        try { screen.words = stores.account.socialClient().progress(screen.coop.id) } catch (error: VergeException) { screen.message = error.message }
    }
    Page {
        section {
            if (screen.coops.size > 1) FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) { screen.coops.forEach { coop -> FilterChip(screen.coop.id == coop.id, { screen.coop = coop }, { Text(coop.name) }, Modifier.heightIn(min = 48.dp)) } }
            val words = screen.words
            if (words != null) {
                val picture = remember(words) { progressPicture(words, stores.landscape) }
                Image(picture.asImageBitmap(), "${words.headline}. ${words.facts.joinToString(", ")}.", Modifier.fillMaxWidth().aspectRatio(1200f / 630).clip(RoundedCornerShape(12.dp)))
                Body(words.text)
                Primary("Share this picture") { sharePicture(context, picture, words) }
                Note("Your co-op’s own totals, with no names or land on it. You choose where it goes. The app posts nothing itself.")
            } else screen.message?.let { Problem(it); Action("Try again") { screen.tries++ } } ?: Working("Making the picture…")
        }
    }
}
