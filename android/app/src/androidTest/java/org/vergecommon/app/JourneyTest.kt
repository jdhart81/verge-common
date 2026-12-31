package org.vergecommon.app

import android.graphics.Bitmap
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.lifecycle.ViewModelProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.test.uiautomator.By
import androidx.test.uiautomator.UiDevice
import androidx.test.uiautomator.Until
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.UUID
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.FixMethodOrder
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.MethodSorters
import org.json.JSONObject
import org.vergecommon.app.ui.ComposeScreen
import org.vergecommon.app.ui.EvidenceFormScreen

/**
 * Walks the app as a person would, against a local test server filled by
 * scripts/mobile-demo.mjs. See android/README.md for the command.
 */
@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
@FixMethodOrder(MethodSorters.NAME_ASCENDING)
class JourneyTest {
    @get:Rule val app = createAndroidComposeRule<MainActivity>()
    private val arguments = InstrumentationRegistry.getArguments()
    private val username get() = arguments.getString("username").orEmpty()
    private val password get() = arguments.getString("password").orEmpty()

    private fun picture(name: String) {
        app.waitForIdle(); Thread.sleep(400)
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val file = File(instrumentation.targetContext.getExternalFilesDir("pictures"), "$name.png")
        val image = instrumentation.uiAutomation.takeScreenshot() ?: return
        file.outputStream().use { image.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }
    private fun see(text: String, timeout: Long = 15_000) = app.waitUntil(timeout) {
        app.onAllNodesWithText(text, substring = true).fetchSemanticsNodes().isNotEmpty()
    }
    private val list get() = app.onAllNodes(hasScrollToNodeAction()).onFirst()
    private fun reveal(text: String) { list.performScrollToNode(hasText(text, substring = true)); app.waitForIdle() }
    private fun press(text: String) {
        reveal(text)
        try { app.waitUntil(15_000) { app.onAllNodes(hasText(text) and hasClickAction() and isEnabled()).fetchSemanticsNodes().isNotEmpty() } }
        catch (error: ComposeTimeoutException) { picture("99-could-not-press"); throw error }
        app.onAllNodes(hasText(text) and hasClickAction()).onFirst().performScrollTo().assertIsEnabled().performClick()
        app.waitForIdle()
    }
    private fun type(label: String, text: String) {
        reveal(label)
        app.onAllNodes(hasText(label) and hasSetTextAction()).onFirst().performScrollTo().performTextInput(text)
        app.waitForIdle()
    }
    private fun choose(label: String, option: String) {
        reveal(label)
        app.onAllNodes(hasText(label, substring = true) and hasClickAction()).onFirst().performScrollTo().performClick(); app.waitForIdle()
        app.onNode(hasText(option, substring = true) and hasAnyAncestor(isPopup())).performClick(); app.waitForIdle()
    }
    private fun bottom(name: String) { app.onNode(hasText(name) and isSelectable()).performClick(); app.waitForIdle() }
    /** Three tabs, and the pages one step inside them. */
    private fun tab(name: String) {
        val (tab, page) = when (name) { "Home" -> "Neighbors" to null; "My co-ops" -> "Me" to null; "Map" -> "Me" to "Map of my land"; "Journal" -> "Me" to "Field journal"; "Discover" -> "Neighbors" to "co-ops"; else -> name to null }
        if (page == null) { bottom(tab); if (app.onAllNodesWithContentDescription("Back").fetchSemanticsNodes().isNotEmpty() && name != "Home") bottom(tab); return }
        bottom(tab); bottom(tab)
        if (page == "co-ops") { app.waitUntil(20_000) { listOf("Look at the co-ops", "Look at other co-ops").any { words -> runCatching { reveal(words) }.isSuccess } }; press(if (shows("Look at the co-ops")) "Look at the co-ops" else "Look at other co-ops") }
        else press(page)
    }

    /** Stop before anything is sent unless this really is the sample server. */
    @Before fun onlyTheSampleServer() { check(BuildConfig.ORIGIN.startsWith("http://127.0.0.1:")) { "Build with -PvergeOrigin" } }

    @Test fun a_discoverAndReport() {
        tab("Discover"); see("Find my land"); reveal("Co-ops near you"); app.waitUntil(15_000) { runCatching { reveal("Open Cedar Brook Woods") }.isSuccess }
        picture("1-discover")
        press("Open Cedar Brook Woods")
        picture("2-coop"); reveal("Brookside corridor")
        reveal("Bank planting morning")
        press("Report this co-op"); see("Send a concern directly")
        type("Describe what happened and where", "Synthetic concern from the device journey test.")
        press("Send report to project operator"); see("The project operator received your report")
        press("Done")
        tab("Home"); support(); press("Report receipts"); press("Check report status"); see("Received by the project operator")
    }
    @Test fun b_writeANoteThenSendIt() {
        assumeTrue(username.isNotEmpty())
        tab("Journal"); press("Add observation")
        type("Place name", "Lower crossing")
        type("Method, sampling locations and units", "Walked both banks, 200 m, one photo point")
        type("Findings, measurements and uncertainty", "Three new seeps above the crossing. Hemlock seedlings on the north bank, about 40, counted once.")
        picture("4-observation")
        press("Save on this device"); see("Lower crossing"); picture("5-journal")

        tab("My co-ops"); type("Username", username); type("Password", password); press("Sign in"); see("Your co-ops")
        press("Open Cedar Brook Woods"); see("Your role: member"); reveal("side by side"); picture("3-workspace")

        press("Post an update to members"); choose("About", "Brookside corridor")
        val update = "Checked the lower crossing today ${UUID.randomUUID().toString().take(4)}"
        type("Your update", update); press("Post to members"); see("Post an update to members"); reveal(update)

        reveal("Take part"); press("Submit a field journal draft")
        choose("Field draft", "Lower crossing"); choose("Co-op parcel", "Lower woodlot")
        press("Submit observation for steward review"); see("The observation is saved in this co-op"); press("Done")
        reveal("Three new seeps")

        reveal("Two hemlocks came down"); press("Open discussion · 1 reply"); see("hold gravel for the trout")
        type("Your reply", "Agreed, leaving them in place.")
        app.waitUntil(15_000) { app.onAllNodes(hasText("Send reply") and isEnabled()).fetchSemanticsNodes().isNotEmpty() }
        press("Send reply"); see("Reply saved for co-op members"); reveal("Agreed, leaving them in place."); picture("6-discussion")
        app.activityRule.scenario.recreate(); see("Discussion")

        tab("My co-ops"); tab("My co-ops"); press("Sign out"); see("Join your conservation community")
    }
    @Test fun c_makeAndDeleteAnAccount() {
        val name = "device_${UUID.randomUUID().toString().take(8)}"
        val secret = UUID.randomUUID().toString()
        tab("My co-ops"); press("I’m new here")
        type("Username", name); type("Display name", "Device test"); type("Password", secret)
        press("Agree and create account"); see("Save your recovery code")
        press("I have saved my recovery code"); press("Continue to my co-ops"); see("No co-ops to show")
        press("Delete account"); see("Permanently delete your account")
        type("Current password", secret); type("Type DELETE", "DELETE")
        press("Permanently delete account"); see("Your online account has been deleted", 30_000)
    }
    /** Home: thanks, an answer to an event, a post with a photo, and taking it back. */
    @Test fun q_homeFromThanksToAPost() {
        argument("steward"); signIn(); tab("Home"); see("Your next step"); picture("120-home")
        press("I’m going"); see("1 going")
        reveal("Two hemlocks came down"); describe("Say thanks").performScrollTo().performClick()
        press(if (shows("2 replies")) "2 replies" else "1 reply"); see("hold gravel for the trout"); app.onNodeWithContentDescription("Back").performClick(); arrives("Two hemlocks came down")
        app.waitUntil(15_000) { app.onAllNodes(hasContentDescription("Take back thanks", substring = true)).fetchSemanticsNodes().isNotEmpty() }; picture("121-thanked")
        press("Share something you saw")
        val words = "A vernal pool ${UUID.randomUUID().toString().take(4)}"
        type("What did you see or do on your land?", words)
        val shot = Bitmap.createBitmap(1200, 900, Bitmap.Config.ARGB_8888).apply { eraseColor(0xFF7FA36B.toInt()) }.run { java.io.ByteArrayOutputStream().also { compress(Bitmap.CompressFormat.JPEG, 90, it) }.toByteArray() }
        app.runOnUiThread { (ViewModelProvider(app.activity)[AppModel::class.java].stores.navigator.top as ComposeScreen).photo = EvidencePreparation.postPhoto(shot) }
        type("What does it show? (optional)", "A pool"); picture("122-compose"); bar("Post"); arrives(words)
        app.waitUntil(20_000) { app.onAllNodes(hasContentDescription("Photo: A pool")).fetchSemanticsNodes().isNotEmpty() }; Thread.sleep(1500); picture("123-posted")
        list("updates").filter { it.optString("text") == words }.let { check(it.size == 1 && it[0].has("photo")) { "$it" } }
        describe("Options for your post").performScrollTo().performClick(); app.onNodeWithText("Remove my post").performClick(); app.onNode(hasText("Remove my post") and hasAnyAncestor(isDialog())).performClick()
        app.waitUntil(20_000) { !shows(words) }; check(copies(words) == 0)   // stays signed in: the service allows 12 sign-ins in 15 minutes
    }
    /** A button in the bar at the top, which does not scroll. */
    private fun bar(text: String) {
        app.waitUntil(15_000) { app.onAllNodes(hasText(text) and hasClickAction() and isEnabled()).fetchSemanticsNodes().isNotEmpty() }
        app.onNode(hasText(text) and hasClickAction()).performClick(); app.waitForIdle()
    }
    /** Back on Home, once its newest page has come. */
    private fun arrives(words: String) = app.waitUntil(40_000) { runCatching { reveal(words) }.isSuccess }
    private fun describe(words: String) = app.onAllNodes(hasContentDescription(words, substring = true) and hasClickAction()).onFirst()
    @Test fun r_aPostFromHomeIsNeverSentTwice() {
        argument("steward"); signIn(); tab("Home"); see("Your next step"); press("Share something you saw")
        val words = "Snow on the bridge ${UUID.randomUUID().toString().take(4)}"
        type("What did you see or do on your land?", words); relay("lose-reply"); bar("Post"); see("this may already be posted", 40_000); picture("124-no-answer"); check(copies(words) == 1)
        bar("Try again"); arrives(words); check(copies(words) == 1)
    }
    /** Joining a co-op and inviting a neighbor, without the website. */
    @Test fun s_joinAndInviteInTheApp() {
        argument("steward"); signIn(); tab("Discover"); app.waitUntil(15_000) { runCatching { reveal("Open North Ridge Commons") }.isSuccess }
        press("Open North Ridge Commons"); reveal("Ask to join"); picture("125-join"); press("Ask to join"); see("Request sent. A steward will answer.")
        tab("Home"); reveal("You asked to join North Ridge Commons"); press("Invite a neighbor"); see("What you send"); see("a steward approves each request"); picture("126-invite")
        app.runOnUiThread { ViewModelProvider(app.activity)[AppModel::class.java].stores.navigator.back() }; signOut()
    }
    private fun spot(x: Float, y: Float) { app.onNodeWithTag("land-map").performTouchInput { click(percentOffset(x, y)) }; Thread.sleep(900); app.waitForIdle() }
    private fun lands(name: String) = http("${BuildConfig.ORIGIN}/api/map", argument("steward")).getJSONArray("land").let { all -> (0 until all.length()).count { all.getJSONObject(it).getString("name") == name } }
    private fun tapText(text: String) { app.waitUntil(20_000) { app.onAllNodes(hasText(text) and hasClickAction() and isEnabled()).fetchSemanticsNodes().isNotEmpty() }; app.onAllNodes(hasText(text) and hasClickAction()).onFirst().performClick(); app.waitForIdle() }
    /** The land map: what is on it, drawing by tapping, and walking the edge with positions the test supplies. */
    @Test fun t_theLandMap() {
        argument("steward"); signIn(); tab("Map"); see("Map pictures load from OpenFreeMap"); picture("130-map-ask"); press("Show the map")
        see("Draw my land"); repeat(4) { Thread.sleep(2000); app.waitForIdle() }; picture("131-map"); spot(0.35f, 0.5f); picture("132-picked")
        app.onNodeWithContentDescription("On the map").performClick(); see("shown with their agreement"); picture("133-list"); press("Show Lower woodlot on the map"); see("Lower woodlot"); Thread.sleep(1500)
        tapText("Aerial photo"); Thread.sleep(5000); picture("134-photo"); tapText("Street map")
        tapText("Draw my land"); for ((x, y) in listOf(0.2f to 0.08f, 0.55f to 0.08f, 0.55f to 0.22f, 0.2f to 0.22f)) spot(x, y)
        see("4 corners, about"); picture("135-drawn"); spot(0.55f, 0.22f); see("Tap its new place"); spot(0.62f, 0.26f); see("4 corners, about")
        val name = "Tapped ${UUID.randomUUID().toString().take(4)}"
        tapText("Use this outline"); type("What do you call it?", name); choose("What is it today?", "Mostly woods"); choose("Which co-op?", "Cedar Brook Woods"); reveal("Still needed: your confirmation"); picture("136-form")
        app.onNode(hasText("Save my land") and hasClickAction()).assertIsNotEnabled()
        press("This is my land, or I have the owner’s permission to plan it.")
        relay("lose-reply"); press("Save my land"); see("may already be saved", 60_000); picture("137-no-answer"); press("Try again")
        see("Your land is saved.", 40_000); Thread.sleep(2000); picture("138-saved"); check(lands(name) == 1) { "saved once" }
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        for (permission in listOf("FINE", "COARSE")) instrumentation.uiAutomation.grantRuntimePermission(instrumentation.targetContext.packageName, "android.permission.ACCESS_${permission}_LOCATION")
        tapText("Walk the edge"); see("Waiting for a better position")
        val position = ViewModelProvider(app.activity)[AppModel::class.java].stores.position
        listOf(0 to 0, 20 to 0, 40 to 0, 60 to 0, 60 to 20, 60 to 40, 40 to 40, 20 to 40, 0 to 40, 0 to 20, 0 to 4).forEachIndexed { i, (x, y) ->
            app.runOnUiThread { position.onLocationChanged(android.location.Location("test").apply { latitude = 44.41 + y / 111_195.0; longitude = -73.2 + x / 79_400.0; accuracy = 5f; time = 1_800_000_000_000L + i * 15_000L }) }
            app.waitForIdle(); Thread.sleep(400)
        }
        see("m walked"); tab("Journal"); check(!position.on) { "leaving the map stops the position" }; tab("Map"); see("m walked"); check(position.on) { "the walk goes on" }; picture("139-walk"); tapText("I’m back at the start"); see("corners, about"); Thread.sleep(1200); picture("140-walked"); check(!position.on) { "the position stops with the walk" }; tapText("Cancel")
    }
    private val access by lazy { http("${BuildConfig.ORIGIN}/auth/native/login", body = JSONObject().put("username", argument("username")).put("password", argument("password")).toString()).getString("token") }
    private fun marks() = http("${BuildConfig.ORIGIN}/api/marks", access).getJSONArray("marks").let { all -> (0 until all.length()).map { all.getJSONObject(it) } }
    private fun stand(x: Int, y: Int, at: Long = System.currentTimeMillis()) { app.runOnUiThread { ViewModelProvider(app.activity)[AppModel::class.java].stores.position.onLocationChanged(android.location.Location("test").apply { latitude = 44.401 + y / 111_195.0; longitude = -73.199 + x / 79_400.0; accuracy = 5f; time = at }) }; app.waitForIdle(); Thread.sleep(300) }
    private fun markA(kind: String) { tapText("Mark…"); app.onNode(hasText(kind) and hasAnyAncestor(isPopup())).performClick(); app.waitForIdle() }
    /** LT1 to LT7: slope and water are read once, after a press that says who is asked, and then draw with no signal. */
    @Test fun w_slopeAndWater() {
        argument("steward"); signIn(); tab("Map"); app.waitUntil(20_000) { shows("Show the map") || shows("Draw my land") }; if (shows("Show the map")) press("Show the map"); see("Draw my land"); repeat(3) { Thread.sleep(1500); app.waitForIdle() }
        tapText("Slope and water"); see("Your name and outline are not sent"); picture("170-ask"); app.onNode(hasText("Read the ground") and hasAnyAncestor(isDialog())).performClick(); app.waitForIdle()
        see("Average slope", 40_000); Thread.sleep(2500); picture("171-ground"); tapText("Hide slope and water"); see("Slope and water"); check(!shows("Average slope"))
        relay("down")
        try { app.activityRule.scenario.recreate(); see("Draw my land"); tapText("Slope and water"); see("Average slope"); Thread.sleep(1500); picture("172-no-signal") } finally { relay("normal") }
        app.onNodeWithContentDescription("On the map").performClick(); app.waitForIdle(); reveal("not a survey"); picture("173-list")
    }
    /** OA1 to OA3: a saved area draws with no internet at all, street map and photo, after a restart and with the ordinary cache emptied. */
    @Test fun v_aSavedAreaWithNoInternet() {
        argument("steward"); signIn(); tab("Map"); app.waitUntil(20_000) { shows("Show the map") || shows("Draw my land") }; if (shows("Show the map")) press("Show the map"); see("Draw my land"); repeat(3) { Thread.sleep(1500); app.waitForIdle() }
        val instrumentation = InstrumentationRegistry.getInstrumentation(); val areas = ViewModelProvider(app.activity)[AppModel::class.java].stores.areas
        fun shell(line: String) { android.os.ParcelFileDescriptor.AutoCloseInputStream(instrumentation.uiAutomation.executeShellCommand(line)).use { it.readBytes() }; Thread.sleep(2500) }
        tapText("Save this area"); app.waitUntil(90_000) { areas.list.any { it.done } }
        val cleared = java.util.concurrent.CountDownLatch(1)
        app.runOnUiThread { org.maplibre.android.offline.OfflineManager.getInstance(app.activity).clearAmbientCache(object : org.maplibre.android.offline.OfflineManager.FileSourceCallback { override fun onSuccess() = cleared.countDown(); override fun onError(message: String) = Unit }) }
        check(cleared.await(20, java.util.concurrent.TimeUnit.SECONDS))
        try {
            shell("cmd connectivity airplane-mode enable"); app.activityRule.scenario.recreate(); see("Draw my land"); Thread.sleep(5000); picture("160-saved-street")
            tapText("Aerial photo"); Thread.sleep(5000); app.waitForIdle(); picture("161-saved-photo")
        } finally { shell("cmd connectivity airplane-mode disable"); Thread.sleep(6000) }
    }
    /** The field kit: a saved map area, then a tree marked with no signal by standing next to it, kept through a restart, and sent once. */
    @Test fun u_markATreeWithNoSignal() {
        argument("steward"); signIn(); tab("Map"); app.waitUntil(20_000) { shows("Show the map") || shows("Draw my land") }; if (shows("Show the map")) press("Show the map"); see("Draw my land"); repeat(3) { Thread.sleep(1500); app.waitForIdle() }
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        for (permission in listOf("FINE", "COARSE")) instrumentation.uiAutomation.grantRuntimePermission(instrumentation.targetContext.packageName, "android.permission.ACCESS_${permission}_LOCATION")
        tapText("Save this area"); picture("150-saving"); val areas = ViewModelProvider(app.activity)[AppModel::class.java].stores.areas
        app.waitUntil(90_000) { areas.list.singleOrNull()?.done == true }; check(areas.list.single().bytes in 10_000..50_000_000) { "${areas.list.single().bytes}" }
        relay("down"); val name = "Maple ${UUID.randomUUID().toString().take(4)}"
        try {
            markA("Tree"); see("stand by it and use your position"); tapText("Use my position"); see("Waiting for a better position"); stand(10, 10); see("Tap again to move it."); tapText("Next")
            type("Name (optional)", name); type("Kind of tree (optional)", "Sugar maple"); type("Trunk width in cm, at chest height (optional)", "81,3"); picture("151-tree"); press("Save my mark")
            see("Saved on this phone", 40_000); see("Send 1 change", 40_000); Thread.sleep(1500); picture("152-waiting")
            app.activityRule.scenario.recreate(); see(name); see("Send 1 change")
            tapText("Send 1 change"); see("Your marks are safe on this phone", 60_000)
        } finally { relay("normal") }
        check(marks().none { it.getString("name") == name }) { "nothing left the phone" }
        relay("lose-reply"); tapText("Send 1 change"); see("Your marks are safe on this phone", 60_000); tapText("Send 1 change"); app.waitUntil(30_000) { !shows("Send 1 change") && !shows("Sending your marks") }; picture("153-sent")
        val sent = marks().filter { it.getString("name") == name }; check(sent.size == 1 && sent[0].getDouble("trunkCm") == 81.3) { "$sent" }
        // a wall, walked
        tapText("Done"); markA("Line"); tapText("Walk it instead"); val start = System.currentTimeMillis(); listOf(0 to 0, 20 to 0, 40 to 5, 60 to 10).forEachIndexed { i, (x, y) -> stand(x, y, start + i * 15_000L) }
        tapText("I’m at the end"); see("feet"); Thread.sleep(900); picture("154-line"); tapText("Next"); type("Name (optional)", "Old wall"); press("Save my mark"); app.waitUntil(30_000) { marks().any { it.getString("name") == "Old wall" } }
        app.onNodeWithContentDescription("On the map").performClick(); app.waitForIdle(); reveal("Your marks"); reveal("Maps saved for no signal"); picture("155-list"); press("Remove $name"); app.onNode(hasText("Remove mark") and hasAnyAncestor(isDialog())).performClick(); app.waitForIdle()
        app.waitUntil(30_000) { marks().none { it.getString("name") == name } }
    }
    private fun support() { app.onNodeWithContentDescription("Support").performClick(); app.waitForIdle() }
    @Test fun d_support() { tab("My co-ops"); support(); see("Journal backup"); picture("7-support") }

    // --- Awkward cases. These need scripts/mobile-fault-proxy.mjs and the sample co-op's details. ---

    private fun argument(name: String) = arguments.getString(name).orEmpty().also { assumeTrue("Needs $name", it.isNotEmpty()) }
    private fun http(address: String, token: String? = null, body: String? = null): JSONObject {
        val connection = URL(address).openConnection() as HttpURLConnection
        connection.setRequestProperty("Origin", BuildConfig.ORIGIN)
        token?.let { connection.setRequestProperty("Authorization", "Bearer $it") }
        if (body != null) { connection.requestMethod = "POST"; connection.doOutput = true; connection.setRequestProperty("Content-Type", "application/json"); connection.outputStream.use { it.write(body.encodeToByteArray()) } }
        val stream = if (connection.responseCode < 400) connection.inputStream else connection.errorStream
        val text = stream?.use { it.readBytes().decodeToString() }.orEmpty()
        return if (text.startsWith("{")) JSONObject(text) else JSONObject()
    }
    private fun relay(mode: String) { http("http://127.0.0.1:3199/$mode", body = "") }
    private fun coop() = http("${BuildConfig.ORIGIN}/api/workspaces?id=${argument("coopId")}", argument("steward"))
    private fun act(op: String, payload: JSONObject) {
        val body = JSONObject().put("id", argument("coopId")).put("version", coop().getInt("version")).put("op", op).put("payload", payload).put("requestId", UUID.randomUUID().toString())
        val answer = http("${BuildConfig.ORIGIN}/api/workspaces", argument("steward"), body.toString()); check(!answer.has("error")) { "$op: $answer" }
    }
    private fun list(name: String) = coop().getJSONObject("state").optJSONArray(name).let { found -> (0 until (found?.length() ?: 0)).map { found!!.getJSONObject(it) } }
    private fun copies(text: String) = list("updates").count { it.optString("text") == text }
    private fun shows(text: String) = app.onAllNodesWithText(text, substring = true).fetchSemanticsNodes().isNotEmpty()
    private fun signIn() {
        tab("My co-ops")
        if (shows("Join your conservation community").not() && shows("Your co-ops")) return
        type("Username", argument("username")); type("Password", argument("password")); press("Sign in"); see("Your co-ops")
    }
    private fun openCoop() { see("Open Cedar Brook Woods"); press("Open Cedar Brook Woods"); see("Your role") }
    private fun signOut() { tab("My co-ops"); tab("My co-ops"); press("Sign out"); see("Join your conservation community") }

    @Test fun e_anAccountIsRecoveredThenDeleted() {
        argument("steward")
        val name = "device_${UUID.randomUUID().toString().take(8)}"
        val first = UUID.randomUUID().toString()
        val second = UUID.randomUUID().toString()
        tab("My co-ops"); press("I’m new here"); type("Username", name); type("Display name", "Device test"); type("Password", "short")
        press("Agree and create account"); see("Use a password of 12 to 128 characters")
        type("Password", first); press("Agree and create account"); see("Save your recovery code")
        val pattern = Regex("^([A-Za-z0-9_-]{4} ){10}[A-Za-z0-9_-]{3}$")
        fun code() = app.onAllNodes(SemanticsMatcher("a recovery code") { node -> node.config.getOrNull(SemanticsProperties.Text)?.any { pattern.matches(it.text) } == true }).onFirst().fetchSemanticsNode().config[SemanticsProperties.Text].first().text
        val saved = code(); press("Copy code"); see("Code copied")
        press("I have saved my recovery code"); press("Continue to my co-ops"); see("No co-ops to show"); press("Sign out"); see("Join your conservation community")
        type("Username", name); type("Password", "not-the-password-1"); press("Sign in"); reveal("Username or password is incorrect")
        press("I forgot my password"); type("Saved recovery code", saved); type("New password", second); press("Recover account"); see("Save your recovery code")
        check(code() != saved) { "Recovery must replace the code" }
        press("I have saved my recovery code"); press("Continue to my co-ops"); see("No co-ops to show")
        press("Delete account"); type("Current password", first); type("Type DELETE", "DELETE"); press("Permanently delete account"); reveal("incorrect")
        type("Current password", second); press("Permanently delete account"); see("Your online account has been deleted", 30_000)
    }
    /** The website's sign-in page is in the phone's browser, outside the app. */
    private fun onTheWebsite(button: String, terms: Boolean = false, name: String) {
        val phone = UiDevice.getInstance(InstrumentationRegistry.getInstrumentation())
        val press = phone.wait(Until.findObject(By.text(button)), 30_000)
        if (press == null) { picture("99-$name"); error("The website did not show: $button") }
        if (terms) {
            // Chrome does not always list the box itself; its words work too, left of the links.
            val box = phone.wait(Until.findObject(By.clazz("android.widget.CheckBox")), 5_000)
            if (box != null) box.click() else phone.findObject(By.textStartsWith("I agree to the")).click()
            Thread.sleep(500)
        }
        picture(name); phone.findObject(By.text(button)).click()
        check(inFront(phone, 30_000)) { "The website did not open the app" }
    }
    private fun inFront(phone: UiDevice, timeout: Long) = phone.wait(Until.hasObject(By.pkg(BuildConfig.APPLICATION_ID).depth(0)), timeout) == true
    @Test fun p_signingInWithGoogle() {
        assumeTrue("Needs scripts/mobile-sign-in-demo.mjs", arguments.getString("social") != null)
        tab("My co-ops"); if (shows("Your co-ops")) signOut()
        picture("70-sign-in")
        // Coming back without finishing leaves the form as it was.
        press("Continue with Apple"); val phone = UiDevice.getInstance(InstrumentationRegistry.getInstrumentation())
        phone.wait(Until.findObject(By.text("Continue to the app")), 30_000); picture("69-browser")
        for (i in 1..3) { if (inFront(phone, 3_000)) break; phone.pressBack() }
        check(inFront(phone, 10_000)) { "The browser did not close" }; see("Join your conservation community")
        press("Continue with Google"); onTheWebsite("Continue to the app", terms = true, name = "71-website")
        see("Save your recovery code", 30_000); press("I have saved my recovery code"); press("Continue to my co-ops"); see("No co-ops to show")
        press("Sign out"); see("Join your conservation community")
        press("Continue with Google"); onTheWebsite("Continue to the app", name = "72-coming-back"); see("No co-ops to show", 30_000)
        press("Delete account"); reveal("Verify with Google and delete account"); check(!shows("Current password")) { "This account has no password" }
        type("Type DELETE", "DELETE"); picture("73-delete"); press("Verify with Google and delete account")
        onTheWebsite("Delete my account in the app", name = "74-verify"); see("Your online account has been deleted", 30_000)
    }
    @Test fun f_aRefusedPostCanBeCorrected() {
        argument("steward"); signIn(); openCoop(); press("Post an update to members")
        type("Your update", "You are worthless"); press("Post to members"); see("Remove threats or personal attacks"); picture("30-refused")
        app.onAllNodes(hasText("Your update") and hasSetTextAction()).onFirst().assertIsEnabled().performTextClearance()
        val kind = "Thank you all ${UUID.randomUUID().toString().take(4)}"
        type("Your update", kind); press("Post to members"); see("Post an update to members"); reveal(kind); check(copies(kind) == 1); signOut()
    }
    @Test fun g_aLostReplyNeverPostsTwice() {
        argument("steward"); signIn(); openCoop(); press("Post an update to members")
        val update = "Bridge walked ${UUID.randomUUID().toString().take(4)}"
        type("Your update", update); relay("lose-reply"); press("Post to members"); see("Your change may have arrived", 40_000); picture("31-lost-reply"); check(copies(update) == 1)
        press("Retry the same update"); see("Post an update to members"); reveal(update); check(copies(update) == 1); signOut()
    }
    @Test fun h_withNoConnection() {
        argument("steward"); signIn(); see("Cedar Brook Woods")
        relay("down")
        try {
            press("Refresh"); reveal("Couldn’t reach the community service"); picture("32-offline-list")
            check(!shows("No co-ops to show")) { "Offline must not read as having no co-ops" }; reveal("Cedar Brook Woods")
            tab("Journal"); press("Add observation"); type("Place name", "Offline spot"); type("Method, sampling locations and units", "Walked"); type("Findings, measurements and uncertainty", "Works without a connection")
            press("Save on this device"); reveal("Offline spot")
        } finally { relay("normal") }
        tab("My co-ops"); press("Refresh"); app.waitUntil(20_000) { !shows("Couldn’t reach the community service") }; signOut()
    }
    @Test fun i_blockReportAndUnblock() {
        argument("steward"); signIn(); openCoop(); press("Report update by Theo"); type("Describe the concern", "Synthetic report from the device test"); press("Report update"); see("Your report was saved for the co-op stewards"); press("Done")
        press("Block a member ▾"); press("Block Theo"); see("Block Theo in Cedar Brook Woods?"); press("Block member"); see("This member is blocked"); press("Done")
        app.waitForIdle(); check(app.onAllNodes(hasScrollToNodeAction()).onFirst().let { list -> runCatching { list.performScrollToNode(hasText("Two hemlocks came down", substring = true)) }.isFailure }) { "A blocked member's update is still shown" }
        press("Unblock Theo"); press("Unblock member"); see("Your block has been removed"); press("Done"); reveal("Two hemlocks came down"); signOut()
    }
    @Test fun j_aPhotoGoesToReview() {
        argument("steward"); signIn(); openCoop(); press("Prepare a photo or evidence file"); reveal("Still needed: project, title"); choose("Project", "Brookside corridor")
        // The system photo picker belongs to Android, so the prepared copy is handed to the form directly.
        val picture = Bitmap.createBitmap(1200, 900, Bitmap.Config.ARGB_8888).run { java.io.ByteArrayOutputStream().also { compress(Bitmap.CompressFormat.JPEG, 90, it) }.toByteArray() }
        app.runOnUiThread {
            val stores = ViewModelProvider(app.activity)[AppModel::class.java].stores
            (stores.navigator.top as EvidenceFormScreen).prepared = EvidencePreparation.image(picture)
        }
        type("Title", "Crossing photo"); type("Method", "Phone photo"); type("Period covered", "December 2026"); type("Notes for the steward", "Synthetic")
        press("Save to private queue"); see("Saved locally"); press("Send evidence for review"); see("Submitted for steward review", 40_000); picture("53-sent")
        check(list("evidence").count { it.optString("title") == "Crossing photo" } == 1); signOut()
    }
    @Test fun k_findHideAndShowACoop() { tab("Discover");
        type("Name, region or conservation interest", "Mill Pond"); see("Mill Pond Stewards"); app.waitUntil(15_000) { !shows("North Ridge Commons") }
        press("Open Mill Pond Stewards"); press("Hide this co-op on this device"); app.onNode(hasText("Hide co-op") and hasClickAction()).performClick(); see("The loaded co-ops are hidden")
        press("Hidden co-ops on this device"); press("Show Mill Pond Stewards in the list"); see("No co-ops hidden"); app.onNodeWithContentDescription("Back").performClick(); reveal("Open Mill Pond Stewards")
    }
    @Test fun l_leavingANoteAsksFirst() {
        tab("Journal"); press("Add observation"); press("Save on this device"); see("Still needed: the place name"); picture("70-empty-note"); type("Place name", "Unsaved"); app.onNodeWithContentDescription("Back").performClick(); see("have not been saved"); picture("71-leave-note")
    }
    @Test fun m_losingAccess() {
        argument("steward"); signIn(); openCoop()
        val rowan = list("members").first { it.optString("name") == "Rowan" }.getString("id")
        act("member_status", JSONObject().put("id", rowan).put("status", "removed"))
        try {
            press("Post an update to members"); type("Your update", "After removal"); press("Post to members"); Thread.sleep(3000); picture("80-removed-post"); check(copies("After removal") == 0)
            app.onNodeWithContentDescription("Back").performClick(); app.waitForIdle(); press("Refresh co-op"); see("Your membership is"); picture("81-removed"); check(!shows("Post an update to members"))
        } finally { act("member_status", JSONObject().put("id", rowan).put("status", "active")) }
        signOut()
    }
    /** A newcomer with no account, no co-op and no signal still has something real to do. */
    @Test fun n_thingsToDoAlone() {
        argument("steward"); tab("Discover"); see("on your land"); relay("down")
        try {
            press("More things to do"); picture("100-things-to-do"); choose("Season where you are", "Spring")
            press("Open Listen for ten minutes at dawn"); see("What to do"); picture("101-activity")
            press("Start a note"); type("Place name", "Back step"); reveal("Sat still for 10 minutes"); type("Findings, measurements and uncertainty", "Four songs, one of them a robin")
            press("Save on this device"); reveal("Saved in your Journal"); picture("102-saved")
        } finally { relay("normal") }
        tab("Journal"); see("Back step")
    }
    /** A co-op that has just started says so, and helps with the first post. */
    @Test fun o_aQuietCoop() {
        tab("Discover")
        app.waitUntil(15_000) { runCatching { reveal("Open New Meadow Neighbors") }.isSuccess }; press("Open New Meadow Neighbors"); reveal("Just getting started"); see("1 neighbor so far"); check(!shows("No public projects")); picture("110-quiet-coop")
        val member = http("${BuildConfig.ORIGIN}/auth/native/login", body = JSONObject().put("username", argument("username")).put("password", argument("password")).toString()).getString("token")
        val words = JSONObject().put("name", "Hollow Lane").put("region", "Hollow Lane (sample)").put("summary", "Two gardens and a hedge.").put("displayName", "Rowan")
        http("${BuildConfig.ORIGIN}/api/workspaces", member, JSONObject().put("op", "create").put("requestId", UUID.randomUUID().toString()).put("payload", words).toString())
        signIn(); see("Open Hollow Lane"); press("Open Hollow Lane"); see("Your role")
        press("Write the first post"); see("Share with co-op members"); picture("111-first-post"); press("Post to members"); reveal("Hello neighbors"); picture("112-posted")
        app.onNodeWithContentDescription("Back").performClick(); signOut()
    }

    private fun open(path: String) = app.runOnUiThread { InstrumentationRegistry.getInstrumentation().targetContext.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(BuildConfig.ORIGIN + path)).setClass(app.activity, MainActivity::class.java).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)) }
    /** AL1: a co-op's short link and its page open that co-op here, and a link that no longer works says so. */
    @Test fun x_aLinkOpensTheCoop() {
        argument("steward"); tab("Discover"); see("Find my land")
        val device = androidx.test.uiautomator.UiDevice.getInstance(InstrumentationRegistry.getInstrumentation())
        // SN1: the landscape first, with the co-op's page one step back
        open("/v/cedar-brook"); app.waitUntil(60_000) { device.hasObject(By.textContains("You are invited to Cedar Brook")) }; picture("180-link")   // waitUntil keeps the app's own screens moving
        Thread.sleep(4000)
        app.waitUntil(30_000) { if (!device.hasObject(By.textContains("Tap your land"))) { fresh(); try { device.findObject(By.text("Add my land"))?.click() } catch (_: androidx.test.uiautomator.StaleObjectException) { }; Thread.sleep(3000) }; device.hasObject(By.textContains("Tap your land")) }; Thread.sleep(5000); picture("180-tap")
        app.onNodeWithContentDescription("Back").performClick(); app.waitForIdle(); reveal("Brookside corridor"); app.onNodeWithContentDescription("Back").performClick(); app.waitForIdle()
        open("/network/?coop=${argument("coopId")}"); see("Cedar Brook valley (sample)", 30_000); app.onNodeWithContentDescription("Back").performClick(); app.waitForIdle()
        open("/v/no-such-place"); see("public page is not available", 30_000); picture("181-gone")
    }
    /** NT1 to NT5: off at first; tells one new post once, never its words; opens it; and goes with the sign-in. */
    @Test fun y_toldWhatIsNew() {
        argument("steward"); signIn(); tab("Home"); arrives("Tell me what’s new")
        val instrumentation = InstrumentationRegistry.getInstrumentation(); val context = instrumentation.targetContext
        val stores = ViewModelProvider(app.activity)[AppModel::class.java].stores; val board = context.getSystemService(android.app.NotificationManager::class.java)
        check(!stores.news.on) { "off until asked for" }; if (android.os.Build.VERSION.SDK_INT >= 33) instrumentation.uiAutomation.grantRuntimePermission(context.packageName, "android.permission.POST_NOTIFICATIONS")
        press("Tell me what’s new"); app.waitUntil(10_000) { stores.news.on }; picture("182-news-on")
        check(context.getSystemService(android.app.job.JobScheduler::class.java).getPendingJob(NewsWatch.JOB) != null) { "the check is arranged" }
        val words = "Otter tracks ${UUID.randomUUID().toString().take(4)}"
        act("post_update", JSONObject().put("projectId", list("projects").first().getString("id")).put("text", words).put("visibility", "members"))
        fun look() { kotlinx.coroutines.runBlocking { NewsWatch.check(context) }; Thread.sleep(1500) }
        look(); val told = board.activeNotifications.single().notification
        check(told.extras.getString("android.title").orEmpty().endsWith(" posted") && told.extras.getString("android.text") == "Cedar Brook Woods") { told.extras.toString() }
        instrumentation.uiAutomation.performGlobalAction(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_NOTIFICATIONS); Thread.sleep(2000); picture("183-news"); instrumentation.uiAutomation.performGlobalAction(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_BACK); Thread.sleep(1000)
        board.cancelAll(); Thread.sleep(500); look(); check(board.activeNotifications.isEmpty()) { "told once" }
        told.contentIntent.send(); see(words, 20_000); picture("184-opened"); app.onNodeWithContentDescription("Back").performClick()
        act("post_update", JSONObject().put("projectId", list("projects").first().getString("id")).put("text", "$words again").put("visibility", "members")); look(); check(board.activeNotifications.size == 1)
        signOut(); check(!stores.news.on && board.activeNotifications.isEmpty()) { "it goes with the sign-in" }; look(); check(board.activeNotifications.isEmpty())
    }
    /** The picture of the co-op's progress, and the sides the corridor runs on past, each leading to an invitation. */
    @Test fun z_shareProgressAndAskNextDoor() {
        argument("steward"); signIn(); tab("Home"); press("Share our progress"); see("Share this picture", 20_000); see("with no names or land on it"); picture("185-progress")
        press("Share this picture"); Thread.sleep(2500); picture("186-share"); InstrumentationRegistry.getInstrumentation().uiAutomation.performGlobalAction(android.accessibilityservice.AccessibilityService.GLOBAL_ACTION_BACK); Thread.sleep(1000); app.onNodeWithContentDescription("Back").performClick()
        tab("Map"); app.waitUntil(20_000) { shows("Show the map") || shows("Draw my land") }; if (shows("Show the map")) press("Show the map"); see("Draw my land")
        app.onNodeWithContentDescription("On the map").performClick(); app.waitForIdle(); press("Show Lower woodlot on the map"); see("past the north, east and west sides of your land"); Thread.sleep(2500); picture("187-sides")
        tapText("Invite that neighbor"); see("What you send", 20_000); check(!shows("north")) { "the invitation does not say whose land is next" }; picture("188-ask")
    }
    /** The test's own reader keeps a copy of a web page that can go stale; setting its service info again drops the copy. */
    private fun fresh() { val reader = InstrumentationRegistry.getInstrumentation().uiAutomation; reader.serviceInfo = reader.serviceInfo; Thread.sleep(300) }
    /** FD1, FD3: the app opens on the valley, with no sign-in, and its one button asks for a town. */
    @Test fun zb_theFrontDoor() {
        argument("steward"); val device = androidx.test.uiautomator.UiDevice.getInstance(InstrumentationRegistry.getInstrumentation())
        // the words on a web page are only read again while the app is kept moving, so waitUntil rather than device.wait
        fun wait(words: String): androidx.test.uiautomator.UiObject2 {
            try { app.waitUntil(60_000) { fresh(); device.hasObject(By.textContains(words)) } } catch (_: androidx.compose.ui.test.ComposeTimeoutException) { picture("209-stopped"); error("Missing at the front door: $words") }
            return checkNotNull(device.findObject(By.textContains(words))) { "$words went away" }
        }
        // the page can draw a button again between finding it and pressing it
        fun tap(words: String) { for (i in 0..4) try { app.waitUntil(20_000) { fresh(); device.hasObject(By.text(words)) }; checkNotNull(device.findObject(By.text(words))) { "$words went away" }.click(); return } catch (_: androidx.test.uiautomator.StaleObjectException) { Thread.sleep(500) }; error("$words never held still") }
        wait("One landscape, one living path"); Thread.sleep(9000); picture("200-front-door")
        wait("Find my land") // TL: the main button shows without scrolling, on every layer
        for (layer in listOf("The land", "Growing", "The plan")) { tap(layer); Thread.sleep(2500); wait("Find my land") }
        // AN4: the same place on the flat map, and back
        tap("Map"); wait("Streets"); Thread.sleep(5000); picture("205-map"); tap("Photo"); Thread.sleep(4000); picture("206-photo"); tap("3D"); Thread.sleep(6000)
        tap("Find my land"); wait("Where is your land?"); Thread.sleep(1500); picture("201-find")
        bottom("Neighbors"); see("Look at the co-ops"); bottom("Me"); picture("202-me"); reveal("Map of my land"); bottom("Landscape"); wait("Where is your land?")
        relay("down"); try { app.activityRule.scenario.recreate(); wait("could not be loaded"); picture("203-no-signal"); bottom("Me"); press("Field journal"); see("Add observation") } finally { relay("normal") }
        bottom("Landscape"); tap("Try again"); Thread.sleep(500); app.waitForIdle(); wait("One landscape, one living path")
        // AN2: a town that cannot be drawn is no dead end. The map alone is there
        tap("Find my land"); wait("Where is your land?"); checkNotNull(device.findObject(By.clazz("android.widget.EditText"))) { "the town box" }.text = "honolulu"
        wait("Hawaii").click(); wait("Be the first in Honolulu"); Thread.sleep(6000); picture("207-no-drawing"); wait("the map works without the drawing")
    }
    /** OD1 to OD4 (docs/OPEN_DOOR.md): a stranger looks around, stands on their land, and joins with no land at all. */
    @Test fun ze_newPerson() {
        argument("steward"); val device = androidx.test.uiautomator.UiDevice.getInstance(InstrumentationRegistry.getInstrumentation())
        fun find(words: String): androidx.test.uiautomator.UiObject2 {
            var down = 0L
            try { app.waitUntil(60_000) { fresh(); device.hasObject(By.textContains(words)) || run { if (System.currentTimeMillis() - down > 2500) { down = System.currentTimeMillis(); device.swipe(device.displayWidth / 2, device.displayHeight * 86 / 100, device.displayWidth / 2, device.displayHeight * 74 / 100, 12) }; false } } }
            catch (_: ComposeTimeoutException) { picture("219-stopped"); error("Missing for a new person: $words") }
            return checkNotNull(device.findObject(By.textContains(words))) { "$words went away" }
        }
        fun tap(words: String) { for (i in 0..4) try { find(words).click(); return } catch (_: androidx.test.uiautomator.StaleObjectException) { Thread.sleep(500) }; error("$words never held still") }
        tab("Home"); app.waitUntil(30_000) { runCatching { reveal("Bank planting morning") }.isSuccess }; picture("210-happening")
        app.onAllNodesWithText("Bank planting morning").onFirst().performClick(); see("Cedar Brook valley (sample)", 30_000); picture("211-from-the-feed"); app.onNodeWithContentDescription("Back").performClick(); app.waitForIdle()
        open("/v/cedar-brook"); find("You are invited to Cedar Brook"); Thread.sleep(8000); tap("I am on my land now")
        device.wait(Until.findObject(By.textContains("While using")), 8000)?.click()
        find("Is your land here?"); Thread.sleep(4000); picture("212-where-i-am")
        tap("Whole landscape"); tap("No land here? Join in anyway"); find("You do not need land to help"); picture("213-no-land"); tap("Sign in or create an account")
        see("Join your conservation community"); press("I’m new here"); picture("214-new-here")
        type("Username", "device_${UUID.randomUUID().toString().take(8)}"); type("Display name", "Kay"); type("Password", UUID.randomUUID().toString())
        press("Agree and create account"); see("Save your recovery code", 30_000); press("I have saved my recovery code"); press("Continue to my co-ops")
        // straight back to what they were about to do
        find("You do not need land to help"); find("Your name in"); app.waitUntil(20_000) { fresh(); device.hasObject(By.clazz("android.widget.EditText")) }; checkNotNull(device.findObject(By.clazz("android.widget.EditText"))).text = "Kay"; tap("Ask to join")
        find("Your request is with a steward"); picture("215-asked"); app.onNodeWithContentDescription("Back").performClick(); tab("Home"); see("You asked to join Cedar Brook Woods", 30_000); reveal("Happening now"); picture("216-waiting")
    }
    /** SN3: a steward hears who added a part. Run with a steward's sign-in and `grown` set, after a member has added one. */
    @Test fun zd_grown() {
        argument("grown")
        signIn(); tab("Home"); arrives("added a part"); picture("199-grew"); press("See the landscape"); Thread.sleep(6000); picture("199-landscape")
    }
    /** Pick your part (docs/PICK_YOUR_PART.md): added from the app, seen on the server, taken back, and looked at signed out. */
    @Test fun za_pickYourPart() {
        argument("steward"); val device = androidx.test.uiautomator.UiDevice.getInstance(InstrumentationRegistry.getInstrumentation())
        fun find(words: String, wait: Long = 40_000): androidx.test.uiautomator.UiObject2 {
            val by = androidx.test.uiautomator.By.textContains(words); val until = System.currentTimeMillis() + wait
            while (System.currentTimeMillis() < until) {
                device.findObject(by)?.let { return it }
                Thread.sleep(400); if (System.currentTimeMillis() > until - wait * 2 / 3) device.swipe(device.displayWidth / 2, device.displayHeight * 8 / 10, device.displayWidth / 2, device.displayHeight * 65 / 100, 20)
            }
            picture("199-stopped"); error("Missing on the landscape page: $words")
        }
        fun tap(words: String) {
            // the page's own button can lie over the end of the panel, so bring the words up first
            if (words != "Add my part") for (i in 0..5) { if (find(words).visibleCenter.y < device.displayHeight * 78 / 100) break; device.swipe(device.displayWidth / 2, device.displayHeight * 74 / 100, device.displayWidth / 2, device.displayHeight * 62 / 100, 20); Thread.sleep(500) }
            find(words).click(); Thread.sleep(600)
        }
        val member = http("${BuildConfig.ORIGIN}/auth/native/login", body = JSONObject().put("username", argument("username")).put("password", argument("password")).toString()).getString("token")
        fun part(): JSONObject? { val mine = http("${BuildConfig.ORIGIN}/api/valley?coop=${argument("coopId")}", member).getJSONArray("mine"); return (0 until mine.length()).map(mine::getJSONObject).first { it.getString("name") == "Lower woodlot" }.optJSONObject("part") }
        signIn(); tab("Home"); reveal("Find your part of the path"); picture("190-valley-card"); press("See the landscape")
        find("One landscape, one living path", 60_000); Thread.sleep(12_000); picture("191-valley")
        tap("Open Lower woodlot"); find("The path runs through your land"); Thread.sleep(6000); picture("192-your-land")
        tap("Smallest part that joins up"); find("still carries the path across your land"); Thread.sleep(1500); picture("193-smallest")
        tap("All of it"); find("every piece of the path"); Thread.sleep(1500); picture("194-all")
        val years = androidx.test.uiautomator.By.clazz("android.widget.SeekBar")
        for (i in 0..5) { if ((device.findObject(years)?.visibleCenter?.y ?: Int.MAX_VALUE) < device.displayHeight * 78 / 100) break; device.swipe(20, device.displayHeight * 74 / 100, 20, device.displayHeight * 62 / 100, 20); Thread.sleep(500) }
        device.findObject(years)?.click(); Thread.sleep(2500); picture("189-years-on")
        tap("Add my part"); find("You joined the path"); Thread.sleep(5000); picture("195-added"); check(part() != null) { "kept on the server" }
        tap("Ask that neighbor"); see("What you send", 20_000); picture("196-ask"); app.onNodeWithContentDescription("Back").performClick(); app.waitForIdle()
        find("See my part of Lower woodlot", 60_000).click(); tap("Take it back"); find("Your part is taken back"); check(part() == null) { "taken back" }
        app.onNodeWithContentDescription("Back").performClick(); app.waitForIdle(); signOut()
        tab("Discover"); app.waitUntil(20_000) { runCatching { reveal("Open Cedar Brook Woods") }.isSuccess }; press("Open Cedar Brook Woods"); press("See the landscape"); find("Live here? Tap your land", 60_000)
        check(device.findObject(androidx.test.uiautomator.By.textContains("Lower woodlot")) == null) { "nobody's land shows signed out" }; picture("198-signed-out")
        app.onNodeWithContentDescription("Back").performClick(); app.waitForIdle()
    }
}
