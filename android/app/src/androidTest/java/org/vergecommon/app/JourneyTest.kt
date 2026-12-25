package org.vergecommon.app

import android.graphics.Bitmap
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import java.util.UUID
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.FixMethodOrder
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.MethodSorters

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
        app.waitUntil(15_000) { app.onAllNodes(hasText(text) and hasClickAction() and isEnabled()).fetchSemanticsNodes().isNotEmpty() }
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
    private fun tab(name: String) { app.onNode(hasText(name) and isSelectable()).performClick(); app.waitForIdle() }

    /** Stop before anything is sent unless this really is the sample server. */
    @Before fun onlyTheSampleServer() { check(BuildConfig.ORIGIN.startsWith("http://127.0.0.1:")) { "Build with -PvergeOrigin" } }

    @Test fun a_discoverAndReport() {
        see("Map your land"); see("Cedar Brook Woods")
        picture("1-discover")
        press("Open Cedar Brook Woods")
        see("Brookside corridor"); picture("2-coop")
        reveal("Bank planting morning")
        press("Report this co-op"); see("Send a concern directly")
        type("Describe what happened and where", "Synthetic concern from the device journey test.")
        press("Send report to project operator"); see("The project operator received your report")
        press("Done")
        tab("Support"); press("Report receipts"); press("Check report status"); see("Received by the project operator")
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
        press("Open Cedar Brook Woods"); see("Your role: member"); reveal("Two of them sit side by side"); picture("3-workspace")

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
        tab("My co-ops"); choose("Account action", "Create account")
        type("Username", name); type("Display name", "Device test"); type("Password", secret)
        press("Agree and create account"); see("Save your recovery code")
        press("I have saved my recovery code"); press("Continue to my co-ops"); see("No co-ops to show")
        press("Delete account"); see("Permanently delete your account")
        type("Current password", secret); type("Type DELETE", "DELETE")
        press("Permanently delete account"); see("Your online account has been deleted", 30_000)
    }
    @Test fun d_support() { tab("Support"); see("Journal backup"); picture("7-support") }
}
