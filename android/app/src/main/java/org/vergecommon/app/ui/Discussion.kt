package org.vergecommon.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.unit.dp
import org.vergecommon.app.AppStores
import org.vergecommon.app.Screen
import org.vergecommon.app.core.*

class DiscussionScreen(val workspaceId: String, val updateId: String) : Screen("Discussion") {
    override val isPrivate get() = true
    var workspace by mutableStateOf<WorkspaceView?>(null)
    var text by mutableStateOf("")
    var loading by mutableStateOf(false)
    var message by mutableStateOf<String?>(null)
}
class RepliesScreen : Screen("Saved replies")

private suspend fun AppStores.refresh(screen: DiscussionScreen) {
    if (screen.loading || replies.busy) return
    screen.loading = true; screen.message = null
    val session = account.session
    try { val latest = account.workspaceClient().detail(screen.workspaceId); if (account.session == session) publish(latest) }
    catch (error: VergeException) {
        if (account.session == session) {
            if (error is WorkspaceException && error.requiresAccessRefresh) accessLost(screen.workspaceId)
            screen.workspace = null; screen.message = WorkspaceException.readMessage(error)
        }
    } finally { screen.loading = false }
}
private suspend fun AppStores.send(screen: DiscussionScreen, workspace: WorkspaceView, pending: QueuedReply?) {
    val session = account.session
    try {
        val updated = replies.send(workspace, screen.updateId, screen.text, pending?.id)
        if (account.session != session) return
        if (updated != null) { screen.text = ""; publish(updated) }
        else replies.items.firstOrNull { it.workspaceId == screen.workspaceId && it.updateId == screen.updateId && it.phase == ReplyPhase.Rejected }?.let { screen.text = it.text.orEmpty() }
    } catch (_: WorkspaceException) { if (account.session == session) accessLost(screen.workspaceId) }
}

@Composable fun Discussion(screen: DiscussionScreen) {
    val stores = LocalStores.current
    val queue = stores.replies
    val busy = queue.busy || screen.loading
    val pending = if (queue.isVerified) queue.items.firstOrNull { it.workspaceId == screen.workspaceId && it.updateId == screen.updateId && it.phase != ReplyPhase.Complete } else null
    LaunchedEffect(screen) {
        stores.launch {
            if (screen.workspace == null) stores.refresh(screen)
            if (!queue.isVerified) queue.open()
            queue.items.firstOrNull { it.updateId == screen.updateId && it.phase == ReplyPhase.Rejected }?.let { if (screen.text.isEmpty()) screen.text = it.text.orEmpty() }
        }
    }
    Page {
        if (screen.loading) item { Working("Refreshing discussion…") }
        screen.message?.let { message -> section { Problem(message) } }
        val workspace = screen.workspace
        val update = workspace?.state?.visibleUpdates?.firstOrNull { it.id == screen.updateId }
        if (workspace != null && update != null) {
            section("Member discussion") {
                Body(update.text); Note("${update.author} · ${day(update.createdAt)}")
                Note("Replies are shared with co-op members. Refresh to check for new replies.")
            }
            val comments = workspace.state.visibleComments(screen.updateId)
            if (comments.isEmpty()) section { Note("No replies to show yet.") }
            items(comments, { it.id }) { comment ->
                Block {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) { Face(comment.author, 28.dp); Note("${comment.author}${if (comment.isYou == true) " · You" else ""} · ${day(comment.createdAt)}") }
                    Body(comment.text)
                    if (comment.isYou != true) Quiet("Report reply by ${comment.author}") { stores.navigator.open(MemberSafetyScreen(workspace, SafetyAction.ReportReply, comment.id, comment.author)) }
                }
            }
            if (pending != null) section("Your saved reply") {
                if (pending.phase == ReplyPhase.Rejected) {
                    Field(screen.text, { screen.text = it }, "Correct your reply", !busy, lines = 3, maximum = 2000)
                    Note("The first attempt was refused. Edit this reply, then send it as a new request.")
                } else {
                    Body(pending.text.orEmpty())
                    Note("Saved privately on this device. After a lost response it may already be posted; a retry repeats the original request and will not create a second reply.")
                }
                if (pending.phase == ReplyPhase.Review) Primary("Refresh before confirming again", !busy) { stores.launch { queue.review(pending)?.let { stores.publish(it) } } }
                else Primary(
                    when (pending.phase) { ReplyPhase.Rejected -> "Send corrected reply"; ReplyPhase.Prepared -> "Send saved reply"; else -> "Retry the same reply" },
                    !busy && (pending.phase != ReplyPhase.Rejected || screen.text.isWithin(2000)),
                ) { stores.launch { stores.send(screen, workspace, pending) } }
            } else if (workspace.canParticipate) section("Reply to members") {
                Field(screen.text, { screen.text = it }, "Your reply", !busy, lines = 3, maximum = 2000)
                Primary("Send reply", !busy && queue.isVerified && screen.text.isWithin(2000)) { stores.launch { stores.send(screen, workspace, null) } }
            }
        } else if (!screen.loading) section {
            Note("This discussion is unavailable. Refresh to check your access. Hidden or blocked discussions are not shown.")
            if (pending != null) Note("Your pending reply is preserved. If this discussion becomes available again, retry it to check the original result.")
        }
        section {
            if (queue.busy) Working("Checking saved reply…")
            queue.message?.let { Notice(it) }
            if (!queue.isVerified) Action("Reload protected reply queue", !busy) { queue.reload(); stores.launch { queue.open() } }
            Action("Refresh discussion", !busy) { stores.launch { stores.refresh(screen) } }
        }
    }
}
@Composable fun Replies() {
    val stores = LocalStores.current
    val account = stores.account
    val queue = stores.replies
    var erasing by remember { mutableStateOf(false) }
    LaunchedEffect(account.session) { if (account.connected && !queue.isVerified) stores.launch { queue.open() } }
    Page {
        section { Body("Replies are saved privately before sending. Nothing sends in the background. Saved text is removed after a confirmed reply; receipts are kept until you remove them.") }
        if (queue.busy) item { Working("Checking access…") }
        queue.message?.let { message -> section { Notice(message) } }
        if (queue.isVerified) {
            if (queue.items.isEmpty()) section { Note("No saved replies or receipts.") }
            items(queue.items, { it.id }) { item ->
                Block(account.workspaces.firstOrNull { it.id == item.workspaceId }?.name ?: "Co-op no longer listed") {
                    if (item.phase == ReplyPhase.Complete) {
                        Body("Reply confirmed"); item.completedAt?.let { Note(day(it.toDouble())) }
                        Danger("Remove local receipt", !queue.busy) { queue.removeReceipt(item.id) }
                    } else {
                        Body(item.text.orEmpty())
                        Note(when (item.phase) { ReplyPhase.Submitting -> "Awaiting confirmation"; ReplyPhase.Review -> "Discussion changed; review required"; ReplyPhase.Rejected -> "Reply refused; correction available"; else -> "Ready to send" })
                        Action("Open discussion and resume reply") { stores.navigator.open(DiscussionScreen(item.workspaceId, item.updateId)) }
                    }
                }
            }
        } else section { Note("Sign in to see the replies saved for your account."); if (account.connected) Action("Verify account and refresh replies", !queue.busy) { queue.reload(); stores.launch { queue.open() } } }
        section("Remove local copies") {
            Danger("Erase all local replies and receipts", !queue.busy) { erasing = true }
            Note("Works after sign-out or account deletion. It removes every account’s local replies on this device, without deleting posted replies.")
        }
    }
    if (erasing) Confirm("Erase all local replies and receipts?", "Unconfirmed replies may already be posted. Erasing their retry information can make a later reply duplicate an earlier one. Nothing online will be deleted.", "Erase local copies", { erasing = false }) { queue.eraseAllLocal() }
}
