package org.vergecommon.app.ui

import android.graphics.BitmapFactory
import android.net.Uri
import android.text.format.Formatter
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.vergecommon.app.EvidencePreparation
import org.vergecommon.app.Screen
import org.vergecommon.app.core.*

class EvidenceFormScreen(val workspace: WorkspaceView, val owner: String) : Screen("Prepare evidence") {
    var projectId by mutableStateOf<String?>(null)
    var heading by mutableStateOf("")
    var method by mutableStateOf("")
    var period by mutableStateOf("")
    var notes by mutableStateOf("")
    var prepared by mutableStateOf<PreparedFile?>(null)
    var preparing by mutableStateOf(false)
    var message by mutableStateOf<String?>(null)
    override val isPrivate get() = true
    override val busy get() = preparing
    override val leaveWarning get() = if (prepared != null) "This prepared copy has not been saved to your private queue. Your original file is unchanged." else null
    /** What is blank or too long, in the order of the form. */
    val missing get() = listOfNotNull(
        "project".takeIf { projectId == null }, "title".takeIf { !heading.isWithin(160) }, "method".takeIf { !method.isWithin(200) },
        "period covered".takeIf { !period.isWithin(80) }, "notes".takeIf { !notes.isWithin(2000) }, "a photo or file".takeIf { prepared == null },
    )
}
class EvidenceListScreen : Screen("Evidence queue")
class EvidenceDetailScreen(val id: String) : Screen("Prepared evidence") { override val isPrivate get() = true }

@Composable private fun Preview(bytes: ByteArray) {
    val image by produceState<androidx.compose.ui.graphics.ImageBitmap?>(null, bytes) {
        value = withContext(Dispatchers.Default) { BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = 2 })?.asImageBitmap() }
    }
    image?.let { Image(it, "Prepared photo preview", Modifier.fillMaxWidth().heightIn(max = 260.dp)) }
}
@Composable fun EvidenceForm(screen: EvidenceFormScreen) {
    val stores = LocalStores.current
    val context = LocalContext.current
    val projects = screen.workspace.state.projects.filter { it.status != "cancelled" }
    val prepare: (Uri?) -> Unit = { uri ->
        if (uri != null) stores.launch {
            screen.preparing = true; screen.message = null
            try { screen.prepared = withContext(Dispatchers.IO) { EvidencePreparation.read(context.applicationContext.contentResolver, uri) } }
            catch (error: VergeException) { screen.message = error.message } finally { screen.preparing = false }
        }
    }
    val photo = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia(), prepare)
    val document = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument(), prepare)
    Page {
        section("Destination") {
            Name(screen.workspace.state.name)
            Choice("Project", projects, projects.firstOrNull { it.id == screen.projectId }, { it.name }) { screen.projectId = it.id }
            Note("Only this signed-in account can resume the prepared item. Nothing is sent when you save it.")
        }
        section("Evidence details") {
            Field(screen.heading, { screen.heading = it }, "Title", maximum = 160)
            Field(screen.method, { screen.method = it }, "Method", maximum = 200)
            Field(screen.period, { screen.period = it }, "Period covered", maximum = 80)
            Field(screen.notes, { screen.notes = it }, "Notes for the steward", lines = 3, maximum = 2000)
            Note("All fields are required.")
        }
        section("Choose an existing file") {
            Action("Choose a photo", !screen.preparing) { photo.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }
            Action("Choose an image, PDF or text file", !screen.preparing) { document.launch(arrayOf("image/*", "application/pdf", "text/plain")) }
            Note("Photos become JPEGs of at most 2,048 pixels on the long side; image metadata, including location, is removed. Files must finish under 4 MB. PDF and text contents are unchanged: check them for personal details first.")
            if (screen.preparing) Working("Preparing private copy…")
            screen.prepared?.let {
                if (it.contentType.startsWith("image/")) Preview(it.bytes)
                Body("${it.filename} · ${Formatter.formatShortFileSize(context, it.bytes.size.toLong())}")
                Note("Your selected original stays where it was. The app stores only this prepared copy.")
            }
        }
        section {
            screen.message?.let { Problem(it) }
            if (screen.missing.isNotEmpty()) Note("Still needed: ${screen.missing.joinToString(", ")}.")
            Primary("Save to private queue", screen.missing.isEmpty() && !screen.preparing && !stores.evidence.busy) {
                stores.launch {
                    screen.preparing = true; screen.message = null
                    try {
                        val file = screen.prepared!!
                        if (stores.account.userId != screen.owner) throw EvidenceQueueException(EvidenceQueueException.Kind.Owner)
                        val item = EvidenceItem.prepare(screen.owner, screen.workspace, projects.first { it.id == screen.projectId }, screen.heading, screen.method, screen.period, screen.notes, file)
                        if (stores.evidence.save(item, file.bytes)) { stores.navigator.close(screen); stores.navigator.open(EvidenceDetailScreen(item.id)) }
                        else screen.message = stores.evidence.message
                    } catch (error: VergeException) { screen.message = error.message } finally { screen.preparing = false }
                }
            }
        }
    }
}
private fun status(item: EvidenceItem) = if (item.cancelRequested) "Cancellation needs confirmation" else when (item.phase) {
    EvidencePhase.Prepared -> "Saved locally · not sent"
    EvidencePhase.Uploading -> "Upload outcome needs confirmation"
    EvidencePhase.Uploaded -> "Uploaded · awaiting submission"
    EvidencePhase.Submitting -> "Submission outcome needs confirmation"
    EvidencePhase.Review -> "Co-op changed · review required"
    EvidencePhase.Discarding -> "Discard outcome needs confirmation"
    EvidencePhase.Complete -> "Submitted for steward review"
    EvidencePhase.Expired -> "Upload attempt expired or refused"
}
@Composable fun EvidenceList() {
    val stores = LocalStores.current
    val queue = stores.evidence
    val owner = stores.account.userId
    var erasing by remember { mutableStateOf(false) }
    Page {
        section { Body("Prepared copies are private to this app and left out of device backups. Nothing uploads in the background. Send only after checking the destination and contents.") }
        if (owner != null) {
            val visible = queue.items.filter { it.ownerId == owner }
            if (visible.isEmpty()) section { Note("No prepared evidence for this account. Open a co-op and choose Prepare a photo or evidence file.") }
            items(visible, { it.id }) { item ->
                Block(item.title) { Note("${item.workspaceName} · ${item.projectName}"); Body(status(item)); Action("Open ${item.title}") { stores.navigator.open(EvidenceDetailScreen(item.id)) } }
            }
        } else section { Body("Sign in to open your private evidence queue."); if (stores.account.connected) Action("Verify account") { stores.launch { stores.account.refresh() } } }
        section("This device") {
            queue.message?.let { Notice(it) }
            Quiet("Reload protected queue", !queue.busy) { queue.reload() }
            Danger("Erase all local evidence copies and receipts", !queue.busy) { erasing = true }
            Note("Works after sign-out or account deletion. This removes every account’s prepared copies on this device. It does not erase online evidence.")
        }
    }
    if (erasing) Confirm("Erase all local evidence copies and receipts?", "This cannot be undone. Unconfirmed retry records are lost. Submitted evidence remains in its co-op; unattached server uploads expire after 24 hours. Your original files are unchanged.", "Erase all local copies", { erasing = false }) { stores.launch { queue.eraseAllLocal() } }
}
@Composable fun EvidenceDetail(screen: EvidenceDetailScreen) {
    val stores = LocalStores.current
    val queue = stores.evidence
    val owner = stores.account.userId
    val item = queue.items.firstOrNull { it.id == screen.id && it.ownerId == owner }
    var discarding by remember { mutableStateOf(false) }
    var renewing by remember { mutableStateOf(false) }
    val bytes by produceState<ByteArray?>(null, item?.id, item?.phase == EvidencePhase.Complete) {
        value = if (item != null && owner != null && item.phase != EvidencePhase.Complete && item.contentType.startsWith("image/")) queue.preview(item.id, owner) else null
    }
    if (item == null || owner == null) return Page { section { queue.message?.let { Notice(it) }; Note("This item is no longer in the queue for this account.") } }
    Page {
        section("Review before sending") {
            Name(item.workspaceName); Body(item.projectName); Name(item.title); Note("Method: ${item.method}"); Note("Period: ${item.period}"); Body(item.notes)
            bytes?.let { Preview(it) }
            Note(item.filename); Name(status(item))
        }
        section(if (item.phase == EvidencePhase.Complete) "Submission receipt" else null) {
            when {
                item.phase == EvidencePhase.Complete -> {
                    Body("Saved for steward review. This does not approve evidence or create carbon credits."); Note("Request: ${item.requestId}")
                    Danger("Remove local receipt", !queue.busy) { discarding = true }
                }
                item.phase == EvidencePhase.Expired -> {
                    Note("The server refused this upload attempt. Review the co-op first. You can keep this prepared copy and start a new attempt.")
                    Primary("Prepare a new upload attempt", !queue.busy) { renewing = true }
                }
                item.phase == EvidencePhase.Review && !item.cancelRequested -> Primary("Check latest co-op before confirming", !queue.busy) { stores.launch { queue.review(item.id) } }
                else -> Primary(if (item.cancelRequested) "Retry cancellation" else if (item.phase == EvidencePhase.Prepared) "Send evidence for review" else "Retry the same request", !queue.busy) { stores.launch { queue.send(item.id) } }
            }
            if (item.phase != EvidencePhase.Complete) {
                val local = item.phase == EvidencePhase.Prepared || item.phase == EvidencePhase.Expired
                Danger(if (local) "Delete prepared copy" else "Cancel and discard unattached upload", !queue.busy && item.phase != EvidencePhase.Submitting) { discarding = true }
                if (item.phase == EvidencePhase.Submitting) Note("Retry first to confirm whether the evidence was attached. An attached file cannot be discarded here.")
            }
            if (queue.busy) Working("Checking and saving…")
            queue.message?.let { Notice(it) }
        }
    }
    if (discarding) Confirm("Remove this prepared copy?", "Your original file is unchanged. Submitted evidence remains in the co-op. Cancelling a pending upload must be confirmed online.", "Confirm removal", { discarding = false }) {
        stores.launch {
            if (item.phase in listOf(EvidencePhase.Prepared, EvidencePhase.Complete, EvidencePhase.Expired)) { if (queue.removeLocal(item.id, owner)) stores.navigator.close(screen) }
            else queue.send(item.id, discard = true)
        }
    }
    if (renewing) Confirm("Prepare a new upload attempt?", "Only use this after the previous attempt was refused. Nothing sends until you choose Send.", "Prepare new attempt", { renewing = false }) { stores.launch { queue.renew(item.id, owner) } }
}
