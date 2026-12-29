package org.vergecommon.app.ui

import androidx.compose.foundation.lazy.items
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardCapitalization
import kotlinx.coroutines.delay
import org.vergecommon.app.Screen
import org.vergecommon.app.Tab
import org.vergecommon.app.core.*

class CoopScreen(val coop: PublicCoop) : Screen(coop.name)
class DiscoverScreen : Screen("Find a co-op")
class HiddenScreen : Screen("Hidden co-ops")
class ReceiptsScreen : Screen("Report receipts")

@Composable private fun MapYourLand(coopId: String) {
    val stores = LocalStores.current
    val context = LocalContext.current
    Body("Draw your woods and see how they could join this co-op’s corridor. No account needed.")
    Primary("Map your land") { openWeb(context, stores.service.coopPage("try/", coopId)) }
    Note("Opens the VergeCommon map in your browser. The sketch is worked out on your device and your land is not sent.")
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable fun DiscoverTab() {
    val stores = LocalStores.current
    val model = stores.community
    var query by rememberSaveable { mutableStateOf("") }
    LaunchedEffect(query) { delay(300); model.search(query) }
    val visible = PublicSafety.visible(model.coops, stores.hidden.hidden)
    PullToRefreshBox(model.loading && model.loaded, { stores.launch { model.refresh() } }) {
        Page {
            model.message?.let { message ->
                section("Unable to load communities") {
                    Problem(message)
                    Action("Try again", !model.loading) { stores.launch { model.retry() } }
                }
            }
            // While searching, the results come first.
            if (query.isEmpty()) { item { ValleyHeader("Your woods, joined to your neighbors’", "One piece of land at a time.", true) }; section { Body("The quickest way in is your own woods: find your town in the valley and tap your land."); Primary("Find my woods") { stores.navigator.go(Tab.Valley) } }; seasonSection(stores) }
            section("Co-ops near you") {
                Note("People caring for a place near you. Only information a co-op has made public appears here.")
                Field(query, { query = it }, "Name, region or conservation interest", capitals = KeyboardCapitalization.None)
            }
            if (model.loading && !model.loaded) item { Working("Loading communities…") }
            if (model.loaded && model.coops.isEmpty()) section(if (model.hasMore) "No matches in this portion" else if (query.isBlank()) "No public co-ops yet" else "No matching public co-ops") {
                Body(if (model.hasMore) "Load more communities to search the next part of the public directory, or try another name, region or conservation interest." else "Try a co-op name, region or conservation interest. Private co-ops are not listed; use their invitation to join.")
            }
            if (model.coops.isNotEmpty() && visible.isEmpty()) section { Body("The loaded co-ops are hidden on this device. Load more communities, or open Hidden co-ops to show them again.") }
            items(visible, { it.id }) { coop ->
                Block {
                    CoopTitle(coop.name, coop.region); Body(coop.summary)
                    Note(count(coop.memberCount, "member") + " · " + if (coop.isQuiet) "just getting started" else count(coop.projects.size, "public project"))
                    Action("Open ${coop.name}") { stores.navigator.open(CoopScreen(coop)) }
                }
            }
            if (model.loaded && query.isEmpty()) item { StartNearYou() }
            if (model.loaded) section {
                if (model.hasMore) Action("Load more communities", !model.loading) { stores.launch { model.loadMore() } }
                Quiet("Hidden co-ops on this device") { stores.navigator.open(HiddenScreen()) }
                WebLink("Browse the full network", stores.service.page("network/"))
            }
        }
    }
}
fun count(number: Int, noun: String) = "$number $noun${if (number == 1) "" else "s"}"

@Composable private fun ReportLink(coopId: String, kind: ReportKind, itemId: String?) {
    val stores = LocalStores.current
    Quiet("Report this ${kind.word}") { stores.navigator.open(ReportScreen(kind, coopId, itemId)) }
}
@Composable fun CoopDetail(screen: CoopScreen) {
    val stores = LocalStores.current
    val context = LocalContext.current
    val coop = screen.coop
    var hiding by remember { mutableStateOf(false) }
    Page {
        item { ValleyHeader(coop.name, listOf(coop.region, coop.country).filter { it.isNotEmpty() }.joinToString(" · ")) }
        section {
            Body(coop.summary); if (!coop.isQuiet) Note("${count(coop.memberCount, "neighbor")} so far")
            WebLink("See its page on the website", stores.service.coopPage("network/", coop.id))
        }
        coop.valley?.let { valley -> item { ValleyInvitation(coop.id, coop.name, valley) } }
        item { JoinCoop(coop) }
        if (coop.valley == null) section("Your woods and this co-op") { MapYourLand(coop.id) }
        if (coop.isQuiet) {
            section("Just getting started") {
                Body("${count(coop.memberCount, "neighbor")} so far, and nothing shared publicly yet. The people who join now shape what it does first.")
                Action("Tell a neighbor about it") { shareText(context, "Have a look at ${coop.name}, neighbors caring for the land around ${coop.region}: ${stores.service.coopPage("network/", coop.id)}") }
            }
            seasonSection(stores)
        } else {
        section("Public projects") {
            if (coop.projects.isEmpty()) Note("No public projects shared yet.")
            coop.projects.forEach { Name(it.name); Body(it.summary); Note(it.status); ReportLink(coop.id, ReportKind.Project, it.id) }
        }
        section("Community updates") {
            if (coop.updates.isEmpty()) Note("No public updates shared yet.")
            coop.updates.sortedByDescending { it.createdAt }.forEach { Body(it.text); it.photo?.let { photo -> PostPhoto(coop.id, it.id, photo.alt) }; Note(day(it.createdAt)); ReportLink(coop.id, ReportKind.Update, it.id) }
        }
        section("Events") {
            if (coop.events.isEmpty()) Note("No public events shared yet.")
            coop.events.sortedBy { it.startsAt }.forEach {
                Name(it.title); Body(it.summary); Body(moment(it.startsAt)); Note("Time shown in your device’s time zone · ${it.status}")
                ReportLink(coop.id, ReportKind.Event, it.id)
            }
        }
        }
        section("Safety") {
            ReportLink(coop.id, ReportKind.Coop, null)
            Note("Reports go directly to the project operator after you describe the concern and choose Send. Check their status in Support, at the top of Me, under Report receipts. For other help, write to ${PublicSafety.SUPPORT_EMAIL}.")
            Quiet("Hide this co-op on this device") { hiding = true }
            Note("Hiding affects the list of co-ops on this device only. Blocking a member is available inside your co-op.")
            stores.hidden.error?.let { Problem(it) }
        }
    }
    if (hiding) Confirm("Hide this co-op from the list?", "This does not block members or remove you from a co-op. Show it again from Hidden co-ops whenever you choose.", "Hide co-op", { hiding = false }) {
        if (stores.hidden.hide(coop)) stores.navigator.close(screen)
    }
}
@Composable fun HiddenCoops() {
    val store = LocalStores.current.hidden
    Page {
        section { Body("Hidden co-ops stay out of the list of co-ops on this device, including after you sign out or change accounts. This does not block a member, leave a co-op or change its public website.") }
        store.error?.let { error -> section { Problem(error); Action("Reload hidden co-ops") { store.reload() } } }
        section("Hidden on this device") {
            if (store.hidden.isEmpty()) Note("No co-ops hidden.")
            store.hidden.forEach { Name(it.name); Quiet("Show ${it.name} in the list") { store.unhide(it.id) } }
        }
    }
}

class ReportScreen(val kind: ReportKind, val coopId: String?, val targetId: String?) : Screen("Report a concern") {
    val prefix = if (kind == ReportKind.General && coopId != null) "Co-op ID: $coopId\n\n" else ""
    var category by mutableStateOf("other")
    var reason by mutableStateOf(prefix)
    var pending by mutableStateOf<ReportDraft?>(null)
    var sending by mutableStateOf(false)
    var complete by mutableStateOf(false)
    var message by mutableStateOf<String?>(null)
    override val busy get() = sending
    override val leaveWarning get() = if (pending != null && !complete) "The report may already have arrived. Check Report receipts before sending another. Closing discards the unsaved text and exact retry request; it does not withdraw a report." else null
    val ready get() = reason.removePrefix(prefix).trim().length >= 20 && reason.length <= 4000
}
private val categories = listOf("abuse" to "Harmful content or conduct", "privacy" to "Privacy or personal information", "access" to "Access or stewardship", "other" to "Other")

@Composable fun ReportForm(screen: ReportScreen) {
    val stores = LocalStores.current
    Page {
        if (screen.complete) section("Report received") {
            Body("The project operator received your report. A receipt is saved on this device; check its status in Support, at the top of Me, under Report receipts. Reporting does not automatically remove content.")
            Primary("Done") { stores.navigator.close(screen) }
        } else {
            section {
                Body("Send a concern directly to the VergeCommon operator, including concerns about a co-op’s steward. You do not need an email app or an account.")
                Note("This is separate from reports sent to co-op stewards. Your reason goes to the operator, not the reported person. This is not an emergency service.")
            }
            section("Concern") {
                if (screen.prefix.isNotEmpty()) Note("This co-op’s identifier is included so the operator can locate your concern. No private co-op records are attached.")
                Choice("Category", categories, categories.first { it.first == screen.category }, { it.second }, screen.pending == null) { screen.category = it.first }
                Field(screen.reason, { screen.reason = it }, "Describe what happened and where", screen.pending == null, lines = 6, maximum = 4000)
                Note("At least 20 characters. Do not include passwords, recovery codes, unnecessary personal details or emergency requests.")
            }
            section {
                Note("The app saves only a private lookup receipt and date on this device. Your report text is sent only after you choose Send.")
                screen.message?.let { Problem(it) }
                stores.receipts.error?.let { Problem(it); Action("Reload receipts", !screen.sending) { stores.receipts.reload() } }
                Primary(if (screen.pending == null) "Send report to project operator" else "Retry the same report", !screen.sending && screen.ready) {
                    stores.launch {
                        screen.sending = true; screen.message = null
                        try {
                            val draft = screen.pending ?: ReportDraft.create(screen.kind, screen.coopId.takeIf { screen.kind != ReportKind.General }, screen.targetId, screen.category, screen.reason).also { screen.pending = it }
                            // Lookup access first: a lost response must not strand an accepted report.
                            stores.receipts.save(draft)
                            ReportClient(stores.service).submit(draft)
                            screen.complete = true
                        } catch (error: VergeException) { screen.message = error.message } finally { screen.sending = false }
                    }
                }
                if (screen.sending) Working("Sending report…")
            }
        }
    }
}
@Composable fun Receipts() {
    val stores = LocalStores.current
    val store = stores.receipts
    var removing by remember { mutableStateOf<ReportReceipt?>(null) }
    val statuses = remember { mutableStateMapOf<String, String>() }
    Page {
        section { Body("Receipts stay on this device across sign-in changes. They contain no report text. Checking a receipt retrieves only the operator’s general status.") }
        store.error?.let { error -> section { Problem(error); Action("Reload receipts") { store.reload() } } }
        if (store.receipts.isEmpty()) section { Note("No report receipts saved on this device.") }
        items(store.receipts, { it.id }) { receipt ->
            Block(moment(receipt.createdAt.toDouble())) {
                Note("Report ${receipt.id.take(8)}"); statuses[receipt.id]?.let { Notice(it) }
                Action("Check report status") {
                    statuses[receipt.id] = "Checking status…"
                    stores.launch {
                        statuses[receipt.id] = try { ReportClient(stores.service).status(receipt).description }
                        catch (_: VergeException) { "Status could not be confirmed. The report may not have arrived or may no longer be retained. Try again or contact support before submitting a duplicate." }
                    }
                }
                Danger("Remove receipt") { removing = receipt }
            }
        }
    }
    removing?.let { receipt -> Confirm("Remove this receipt?", "You will lose the ability to check this report from the app. Removing a receipt does not withdraw or delete the report held by the operator.", "Remove receipt", { removing = null }) { store.remove(receipt.id) } }
}
