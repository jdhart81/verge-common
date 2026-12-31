package org.vergecommon.app.ui

import android.Manifest
import android.annotation.SuppressLint
import android.content.pm.PackageManager
import android.graphics.Color as Paint
import android.webkit.JavascriptInterface
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebStorage
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import java.io.IOException
import kotlinx.coroutines.delay
import org.vergecommon.app.AppStores
import org.vergecommon.app.PhonePosition
import org.vergecommon.app.Screen
import org.vergecommon.app.Tab
import org.vergecommon.app.core.Http
import org.vergecommon.app.core.HttpResult
import org.vergecommon.app.core.ValleyMessage
import org.vergecommon.app.core.ValleyPlace
import org.vergecommon.app.core.VergeException

/** One visit to a co-op's valley (docs/PICK_YOUR_PART.md). */
class ValleyScreen(val coopId: String?, val name: String, val invited: Boolean = false) : Screen(name)

/** The way in, the same on Home and on a co-op's page. */
@Composable fun ValleyInvitation(coopId: String, name: String, valley: ValleyPlace) {
    val stores = LocalStores.current
    MossBlock {
        Text("See the whole landscape · $name", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
        Name(if (valley.mine) "Your part is on the map" else "Find your part of the path")
        Text(if (valley.mine) "See your land in the path, or change what you added." else "A living path is planned through ${valley.place}. See it in 3D, tap your land, and pick the pieces you are open to adding.", style = MaterialTheme.typography.bodyMedium)
        Primary(if (valley.mine) "See my part" else "See the landscape") { stores.navigator.open(ValleyScreen(coopId, name)) }
    }
}

/** What the page kept on this phone (an outline and a choice not added yet) goes when a person signs out. */
fun clearValleyMemory() = WebStorage.getInstance().deleteAllData()

@SuppressLint("SetJavaScriptEnabled")
/** With no co-op it is the front door (docs/FRONT_DOOR.md), which stays loaded behind the other tabs. */
@Composable fun ValleyWeb(screen: ValleyScreen, shown: Boolean = true) {
    val stores = LocalStores.current
    val context = LocalContext.current
    var loading by remember { mutableStateOf(true) }
    var problem by remember { mutableStateOf<String?>(null) }
    var tries by remember { mutableIntStateOf(0) }
    val origin = stores.service.origin
    val touch = LocalHapticFeedback.current
    // AB4: on only after the person pressed for it, until one good answer. Nothing is kept or sent.
    val position = remember { PhonePosition(context.applicationContext) }
    var asking by remember { mutableStateOf<WebView?>(null) }
    DisposableEffect(Unit) { onDispose { position.stop() } }
    fun find(web: WebView) {
        if (!position.start()) { web.evaluateJavascript(ValleyMessage.place(null), null); return }
        stores.launch {
            var at: android.location.Location? = null
            for (step in 0 until 100) { delay(250); at = position.last ?: at; if (at != null && (at.accuracy <= 40 || step > 40)) break }
            position.stop()
            if (web.isAttachedToWindow) web.evaluateJavascript(ValleyMessage.place(at?.let { it.longitude to it.latitude }), null)
        }
    }
    val allow = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { answers ->
        val web = asking; asking = null
        if (web != null) { if (answers.values.any { it }) find(web) else web.evaluateJavascript(ValleyMessage.place(null), null) }
    }
    // The page gets shorter while the keyboard is up, so what a person types into stays in sight
    Box(Modifier.fillMaxSize().imePadding(), Alignment.Center) {
        problem?.let { words ->
            if (shown) Column(Modifier.padding(28.dp), Arrangement.spacedBy(14.dp), Alignment.CenterHorizontally) { Text(words); Primary("Try again") { problem = null; loading = true; tries += 1 }; if (screen.coopId == null) Note("Your field journal, under Me, works without a connection.") }
            return@Box
        }
        key(tries) {
            AndroidView({ here ->
                WebView(here).apply {
                    // Without a full size of its own the page is told its height is nothing
                    layoutParams = android.view.ViewGroup.LayoutParams(android.view.ViewGroup.LayoutParams.MATCH_PARENT, android.view.ViewGroup.LayoutParams.MATCH_PARENT)
                    setBackgroundColor(Paint.TRANSPARENT)
                    settings.javaScriptEnabled = true
                    settings.domStorageEnabled = true
                    settings.allowFileAccess = false
                    settings.allowContentAccess = false
                    isVerticalScrollBarEnabled = false
                    addJavascriptInterface(ValleyEar(this, stores, origin) { said ->
                        when (said) {
                            ValleyMessage.SignIn -> { stores.valleyAfterSignIn = screen.coopId to screen.name; if (screen.coopId != null) stores.navigator.close(screen); stores.navigator.go(Tab.Coops) }
                            is ValleyMessage.Invite -> stores.launch {
                                val coopId = said.coopId ?: screen.coopId
                                if (screen.coopId == null || stores.home.feed == null) stores.home.refresh()
                                val coops = stores.home.feed?.inviting?.filter { it.id == coopId }.orEmpty()
                                if (coops.isNotEmpty()) stores.navigator.open(InviteScreen(coops))
                                else shareText(context, "See the living path through our landscape, and where your land fits in it.\n${if (coopId == null) stores.service.page("landscape/") else stores.service.coopPage("landscape/", coopId)}")
                            }
                            is ValleyMessage.Share -> shareText(context, said.words)
                            ValleyMessage.WhereNow -> {
                                val may = listOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)
                                if (may.any { ContextCompat.checkSelfPermission(context, it) == PackageManager.PERMISSION_GRANTED }) find(this@apply) else { asking = this@apply; allow.launch(may.toTypedArray()) }
                            }
                            ValleyMessage.Cheer -> touch.performHapticFeedback(HapticFeedbackType.LongPress)
                            ValleyMessage.Neighbors -> { if (screen.coopId != null) stores.navigator.close(screen); stores.navigator.go(Tab.Home); stores.launch { stores.home.refresh() } }
                            is ValleyMessage.Ask -> Unit
                        }
                    }, "VergeApp")
                    webViewClient = object : WebViewClient() {
                        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                            val url = request.url.toString()
                            if (ValleyMessage.stays(url, origin)) return false
                            if (request.hasGesture()) { if (request.url.scheme == "mailto") sendMail(context, request.url.schemeSpecificPart.substringBefore('?')) else if (request.url.scheme == "https") openWeb(context, url) }
                            return true
                        }
                        // The page has its own words for a valley that is still coming
                        override fun onPageCommitVisible(view: WebView, url: String?) { loading = false }
                        override fun onPageFinished(view: WebView, url: String?) { loading = false }
                        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) { if (request.isForMainFrame) { loading = false; problem = "The landscape could not be loaded. Check your connection and try again." } }
                        override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, response: WebResourceResponse) {
                            if (request.isForMainFrame) { loading = false; problem = if (response.statusCode == 404) "This co-op’s landscape is not open to you. Ask its steward." else "The landscape could not be loaded. Try again in a moment." }
                        }
                        override fun onRenderProcessGone(view: WebView, detail: android.webkit.RenderProcessGoneDetail): Boolean { problem = "The landscape closed to save memory. Your choice is kept on this phone."; return true }
                    }
                    loadUrl(stores.service.page("landscape/", listOfNotNull(screen.coopId?.let { "coop" to it }, "app" to "1", if (screen.invited) "invited" to "1" else null)))
                }
            }, Modifier.fillMaxSize(), update = { it.visibility = if (shown) android.view.View.VISIBLE else android.view.View.INVISIBLE; if (shown) it.onResume() else { if (it.hasFocus()) { it.context.getSystemService(android.view.inputmethod.InputMethodManager::class.java)?.hideSoftInputFromWindow(it.windowToken, 0); it.clearFocus() }; it.onPause() } }, onRelease = { it.removeJavascriptInterface("VergeApp"); it.destroy() })
        }
        if (loading && shown) Working("Opening the landscape…")
    }
}

/** AB1: hears only VergeCommon's own page, and only what [ValleyMessage] can read. */
private class ValleyEar(private val web: WebView, private val stores: AppStores, private val origin: String, private val heard: (ValleyMessage) -> Unit) {
    @JavascriptInterface fun can() = ValleyMessage.CAN
    @JavascriptInterface fun ask(text: String) {
        val said = ValleyMessage.read(text, origin) ?: return
        web.post {
            if (!ValleyMessage.stays(web.url, origin)) return@post
            if (said !is ValleyMessage.Ask) { heard(said); return@post }
            stores.launch {
                val result = try { Http.send(said.request(stores.service, stores.account.socialClient().headers()), 1_000_000, 30_000) }
                catch (_: IOException) { HttpResult(0, null, ByteArray(0)) } catch (_: VergeException) { HttpResult(401, null, ByteArray(0)) }
                if (web.isAttachedToWindow) web.evaluateJavascript(said.reply(result.status, result.body), null)
            }
        }
    }
}
