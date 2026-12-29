package org.vergecommon.app.ui

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import java.io.IOException
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.TimeZone
import org.vergecommon.app.Screen
import org.vergecommon.app.core.*

class DraftScreen(draft: FieldDraft) : Screen("Field observation") {
    private val original = draft
    var draft by mutableStateOf(draft)
    var message by mutableStateOf<String?>(null)
    override val leaveWarning get() = if (draft != original) "Your changes to this note have not been saved." else null
}

/** Asks where to save, then writes there. Nothing else receives the file. */
@Composable fun rememberExport(): (String, () -> ByteArray) -> Unit {
    val stores = LocalStores.current
    val context = LocalContext.current
    var waiting by remember { mutableStateOf<(() -> ByteArray)?>(null) }
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri: Uri? ->
        val content = waiting; waiting = null
        if (uri != null && content != null) try {
            (context.contentResolver.openOutputStream(uri, "wt") ?: throw IOException()).use { it.write(content()) }
        } catch (error: VergeException) { stores.journal.message = error.message } catch (_: IOException) { stores.journal.message = "The file could not be saved. Choose another place and try again." }
    }
    return { name, content -> waiting = content; launcher.launch(name) }
}

class JournalScreen : Screen("Field journal")

@Composable fun JournalTab() {
    val stores = LocalStores.current
    val store = stores.journal
    val export = rememberExport()
    var removing by remember { mutableStateOf<FieldDraft?>(null) }
    Page {
        section {
            Body("Keep field observations on this device, even without a connection. Submit a draft from Me, or export it, when you’re ready.")
            Primary("Add observation") { stores.navigator.open(DraftScreen(FieldDraft.blank())) }
        }
        if (store.drafts.isEmpty()) { section("Your first field visit") { Body("Add a place, describe how you checked it, and record what you found.") }; seasonSection(stores) }
        items(store.drafts, { it.id }) { draft ->
            Block {
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                    runCatching { LocalDate.parse(draft.date) }.getOrNull()?.let { DateTile(it.atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli().toDouble(), TimeZone.getTimeZone("UTC")) }
                    Column(Modifier.weight(1f)) { Text(draft.place, Modifier.semantics { heading() }, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary); Note(draft.date) }
                }
                Text(draft.finding, maxLines = 3)
                Note("Local draft · Check your co-op for submission status")
                Action("Edit") { stores.navigator.open(DraftScreen(draft)) }
                Quiet("Export") { export("verge-field-draft.json") { FieldExport.data(draft) } }
                Danger("Delete") { removing = draft }
            }
        }
    }
    removing?.let { draft -> Confirm("Delete this local draft?", "Export a copy first if you need to keep it.", "Delete draft", { removing = null }) { store.remove(draft.id) } }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable fun DraftEditor(screen: DraftScreen) {
    val stores = LocalStores.current
    val draft = screen.draft
    var choosing by remember { mutableStateOf(false) }
    Page {
        section("Place and date") {
            Field(draft.place, { screen.draft = screen.draft.copy(place = it) }, "Place name", maximum = 200)
            Action("Observation date: ${draft.date}") { choosing = true }
            Note("Time zone: ${draft.timeZone ?: "UTC (original draft)"}. The date stays with this note when you travel.")
        }
        section("How did you check?") { Field(draft.method, { screen.draft = screen.draft.copy(method = it) }, "Method, sampling locations and units", lines = 3, maximum = 1000) }
        section("What did you find?") { Field(draft.finding, { screen.draft = screen.draft.copy(finding = it) }, "Findings, measurements and uncertainty", lines = 5, maximum = 2000) }
        section("Optional reference") { Field(draft.reference, { screen.draft = screen.draft.copy(reference = it) }, "https://…", keyboard = KeyboardType.Uri, capitals = KeyboardCapitalization.None) }
        section {
            screen.message?.let { Problem(it) }
            Primary("Save on this device") { val missing = screen.draft.missing; if (missing != null) screen.message = missing else try { stores.journal.save(screen.draft); stores.navigator.close(screen) } catch (error: VergeException) { screen.message = error.message } }
            Note("A co-op steward must review any observation you submit.")
        }
    }
    if (choosing) {
        val initial = try { LocalDate.parse(draft.date).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli() } catch (_: java.time.DateTimeException) { null }
        val state = rememberDatePickerState(initial)
        DatePickerDialog({ choosing = false }, {
            TextButton({
                state.selectedDateMillis?.let { screen.draft = screen.draft.copy(date = Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate().toString()) }
                choosing = false
            }) { Text("Choose") }
        }) { DatePicker(state) }
    }
}

class SupportScreen : Screen("Support & tools")
@Composable fun SupportPage() {
    val stores = LocalStores.current
    val context = LocalContext.current
    val store = stores.journal
    val export = rememberExport()
    var removingAll by remember { mutableStateOf(false) }
    val import = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri: Uri? ->
        if (uri != null) try {
            val data = context.contentResolver.openInputStream(uri)?.use { DiskFiles.readBounded(it, JournalRepository.MAXIMUM_BYTES) }
            if (data == null) store.message = DraftException.Kind.Capacity.text else store.restore(data)
        } catch (_: IOException) { store.message = DraftException.Kind.Unsupported.text }
    }
    Page {
        section("Your community") {
            WebLink("Open my co-op workspace", stores.service.page("workspace/"))
            Note("The website has mapping, governance, invitations and other detailed tools. Sign in from Me to take part directly in the app.")
        }
        section("Journal backup") {
            Action("Export all drafts") { export("verge-journal-backup.json") { store.backup() } }
            Action("Import journal backup") { import.launch(arrayOf("application/json", "text/plain", "application/octet-stream")) }
            Quiet("Reload journal") { store.reload() }
            Danger("Delete all local drafts", store.drafts.isNotEmpty()) { removingAll = true }
            Note("Works with backups from the iPhone app. Import adds missing notes and skips identical copies. Conflicting edits cancel the import. Store backups privately; they contain all your field notes.")
        }
        section("Your records") {
            Body("Drafts stay in this app’s storage until you export or delete them. Your device backup settings may include them. Removing the app may remove its drafts.")
            Body("The map uses your position only while you ask it to, and keeps it only as a mark you save. There are no analytics or advertising identifiers. Posts, replies, reports, photos, files and observations are sent only when you confirm them. Nothing uploads in the background.")
            WebLink("Privacy and your records", stores.service.page("privacy/"))
            WebLink("Terms of Use", stores.service.page("terms/"))
        }
        section("Help and safety") {
            WebLink("Support and safety", stores.service.page("support/"))
            Quiet("Email support") { sendMail(context, PublicSafety.SUPPORT_EMAIL) }
            Quiet("Report a concern to the project operator") { stores.navigator.open(ReportScreen(ReportKind.General, null, null)) }
            Quiet("Report receipts") { stores.navigator.open(ReceiptsScreen()) }
            WebLink("Open-source project", "https://github.com/jdhart81/verge-common")
        }
    }
    if (removingAll) Confirm("Delete all local drafts from this device?", "This cannot be undone. Export a backup first if you want to keep them. This does not delete submitted co-op records, exported files or copies in device backups.", "Delete all local drafts", { removingAll = false }) { store.removeAll() }
}
