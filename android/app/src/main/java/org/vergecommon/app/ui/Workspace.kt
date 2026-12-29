package org.vergecommon.app.ui

import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.*
import org.vergecommon.app.AppStores
import org.vergecommon.app.Screen
import org.vergecommon.app.core.*

class WorkspaceScreen(val id: String, name: String) : Screen(name) {
    override val isPrivate get() = true
    var workspace by mutableStateOf<WorkspaceView?>(null)
    var loading by mutableStateOf(false)
    var message by mutableStateOf<String?>(null)
}
/** Shows the newest known state in every open view of the same co-op. */
fun AppStores.publish(updated: WorkspaceView) = navigator.screens.forEach { screen ->
    if (screen is WorkspaceScreen && screen.id == updated.state.id) { screen.workspace = updated; screen.message = null }
    if (screen is DiscussionScreen && screen.workspaceId == updated.state.id) screen.workspace = updated
}
/** Losing access clears private records already on screen. */
fun AppStores.accessLost(workspaceId: String) = navigator.screens.forEach { screen ->
    val notice = "Your current co-op access could not be confirmed. Refresh before continuing."
    if (screen is WorkspaceScreen && screen.id == workspaceId) { screen.workspace = null; screen.message = notice }
    if (screen is DiscussionScreen && screen.workspaceId == workspaceId) { screen.workspace = null; screen.message = notice }
}
suspend fun AppStores.refresh(screen: WorkspaceScreen) {
    if (screen.loading) return
    screen.loading = true; screen.message = null
    val session = account.session
    try { val latest = account.workspaceClient().detail(screen.id); if (account.session == session) publish(latest) }
    catch (error: VergeException) { 
        if (account.session == session) {
            // Losing access clears private records; a lost connection keeps what was last loaded.
            if (screen.workspace != null && error is WorkspaceException && !error.requiresAccessRefresh) screen.message = "Couldn’t refresh. This is what was last loaded. ${WorkspaceException.readMessage(error)}"
            else { screen.workspace = null; screen.message = WorkspaceException.readMessage(error) }
        }
    }
    finally { screen.loading = false }
}

/** One explicit change to a co-op: its request is kept for an exact retry until the outcome is known. */
abstract class CommandScreen(title: String, workspace: WorkspaceView) : Screen(title) {
    var workspace by mutableStateOf(workspace)
    var pending by mutableStateOf<WorkspaceCommand?>(null)
    /** An earlier attempt went unanswered, so it may have been saved. */
    private var uncertain = false
    var sending by mutableStateOf(false)
    var conflict by mutableStateOf(false)
    var complete by mutableStateOf(false)
    var message by mutableStateOf<String?>(null)
    override val isPrivate get() = true
    override val busy get() = sending
    override val leaveWarning get() = if (pending != null && !complete) "Your change may already have been saved. Check your co-op before entering it again." else null
    abstract fun compose(): WorkspaceCommand
    /** After a conflict the same request is confirmed again on the newest version. */
    open fun revise(latest: WorkspaceView) { pending = pending?.copy(version = latest.version) }

    suspend fun submit(stores: AppStores) {
        sending = true; message = null
        val account = stores.account
        val session = account.session
        try {
            val command = pending ?: compose().also { pending = it }
            val updated = account.workspaceClient().submit(command)
            if (account.session != session) return
            workspace = updated; complete = true; stores.publish(updated)
        } catch (error: VergeException) {
            if (account.session != session) return
            if (error is WorkspaceException && error.kind == WorkspaceException.Kind.Conflict) conflict = true
            // A first attempt that was refused saved nothing, so the person may correct it.
            else if (error is WorkspaceException && error.isDefiniteRefusal) { if (!uncertain) pending = null }
            else if (pending != null) uncertain = true
            message = error.message
        } finally { sending = false }
    }
    suspend fun resolve(stores: AppStores) {
        sending = true
        val account = stores.account
        val session = account.session
        try {
            val latest = account.workspaceClient().detail(workspace.state.id)
            if (account.session != session) return
            workspace = latest; revise(latest); conflict = false
            message = "The co-op is refreshed. Review your change, then confirm it again."
        } catch (error: VergeException) { if (account.session == session) message = error.message }
        finally { sending = false }
    }
}
@Composable private fun Submit(screen: CommandScreen, action: String, retry: String, ready: Boolean) {
    val stores = LocalStores.current
    screen.message?.let { Problem(it) }
    if (screen.conflict) Primary("Refresh before confirming again", !screen.sending) { stores.launch { screen.resolve(stores) } }
    else Primary(if (screen.pending == null) action else retry, !screen.sending && ready) { stores.launch { screen.submit(stores) } }
    if (screen.sending) Working("Saving…")
    if (screen.pending != null) Note("If the connection fails, keep this form open to retry the same request safely.")
}

class PostScreen(workspace: WorkspaceView, text: String = "") : CommandScreen("Member update", workspace) {
    /** Empty: the update is for the whole co-op. */
    var projectId by mutableStateOf("")
    var text by mutableStateOf(text)
    override fun compose() = WorkspaceCommand.postUpdate(projectId, text, workspace)
}
class SubmissionScreen(workspace: WorkspaceView) : CommandScreen("Submit field draft", workspace) {
    var draftId by mutableStateOf<String?>(null)
    var parcelId by mutableStateOf<String?>(null)
    var draft: FieldDraft? = null
    override fun compose(): WorkspaceCommand {
        val parcel = workspace.state.parcels.firstOrNull { it.id == parcelId }
        return WorkspaceCommand.observation(draft ?: throw WorkspaceException.invalid(), workspace, parcel ?: throw WorkspaceException.invalid())
    }
    /** The current boundary is checked again before a fresh confirmation. */
    override fun revise(latest: WorkspaceView) { pending = null }
}
enum class SafetyAction(val title: String) { ReportUpdate("Report update"), ReportReply("Report reply"), Block("Block member"), Unblock("Unblock member") }
class MemberSafetyScreen(workspace: WorkspaceView, val action: SafetyAction, val targetId: String, val name: String) : CommandScreen(action.title, workspace) {
    var reason by mutableStateOf("")
    val isReport get() = action == SafetyAction.ReportUpdate || action == SafetyAction.ReportReply
    override fun compose() = when (action) {
        SafetyAction.ReportUpdate -> WorkspaceCommand.reportUpdate(targetId, reason, workspace)
        SafetyAction.ReportReply -> WorkspaceCommand.reportComment(targetId, reason, workspace)
        SafetyAction.Block -> WorkspaceCommand.memberBlock(targetId, true, workspace)
        SafetyAction.Unblock -> WorkspaceCommand.memberBlock(targetId, false, workspace)
    }
}

@Composable fun WorkspaceDetail(screen: WorkspaceScreen) {
    val stores = LocalStores.current
    val navigator = stores.navigator
    LaunchedEffect(screen) { if (screen.workspace == null) stores.refresh(screen) }
    Page {
        if (screen.loading) item { Working("Loading co-op…") }
        screen.message?.let { message -> section { Problem(message) } }
        val workspace = screen.workspace
        if (workspace != null) {
            val state = workspace.state
            section {
                Body(state.summary); Note("Your role: ${workspace.role}")
                WebLink("Open complete workspace", stores.service.coopPage("workspace/", screen.id))
            }
            CoopMap.of(state)?.let { map -> section("The co-op map") { CoopMapView(map, stores.service.coopPage("workspace/", screen.id)) } }
            if (state.visibility != "archived") section("Take part") {
                val owner = stores.account.userId
                Primary("Post an update to members", workspace.canParticipate) { navigator.open(PostScreen(workspace)) }
                Action("Submit a field journal draft", workspace.canParticipate) { navigator.open(SubmissionScreen(workspace)) }
                Action("Prepare a photo or evidence file", workspace.canParticipate && state.projects.isNotEmpty() && owner != null) { owner?.let { navigator.open(EvidenceFormScreen(workspace, it)) } }
                Quiet("Open evidence queue") { navigator.open(EvidenceListScreen()) }
                Note("Submitted observations need steward review. Nothing is uploaded automatically.")
            }
            section("Projects") {
                if (state.projects.isEmpty()) Note("No projects yet.")
                state.projects.forEach { Name(it.name); Body(it.summary); Note(it.status) }
            }
            if (state.visibleUpdates.isEmpty()) section("Member updates") {
                Note("No updates to show.")
                if (state.visibility != "archived") {
                    val season = stores.season
                    val activity = stores.seasons.pick(season)
                    Body("Someone has to go first. Here is a start: ask who wants to ${activity.together}.")
                    Action("Write the first post", workspace.canParticipate) { navigator.open(PostScreen(workspace, activity.opening(season))) }
                    Note("You can change every word. Nothing is sent until you post it.")
                }
            }
            items(state.visibleUpdates, { "update-${it.id}" }) { update ->
                Block("Member update") {
                    Body(update.text); update.photo?.let { PostPhoto(screen.id, update.id, it.alt) }; Note("${update.author} · ${day(update.createdAt)}")
                    Action("Open discussion · ${replies(state.visibleComments(update.id).size)}") { navigator.open(DiscussionScreen(screen.id, update.id)) }
                    if (state.visibility != "archived") Quiet("Report update by ${update.author}") { navigator.open(MemberSafetyScreen(workspace, SafetyAction.ReportUpdate, update.id, update.author)) }
                }
            }
            section("Member safety") {
                Note("Blocking hides social updates between you and a member in this co-op and stops replies and event responses between you. It does not remove shared governance or land records.")
                if (state.visibility != "archived") {
                    if (state.blockableMembers.isNotEmpty()) Fold("Block a member") {
                        state.blockableMembers.forEach { member -> Quiet("Block ${member.name}") { navigator.open(MemberSafetyScreen(workspace, SafetyAction.Block, member.id, member.name)) } }
                    }
                    state.blocks.orEmpty().forEach { block -> block.memberId?.let { id -> Quiet("Unblock ${block.name}") { navigator.open(MemberSafetyScreen(workspace, SafetyAction.Unblock, id, block.name)) } } }
                }
                Quiet("Report a concern to the project operator") { navigator.open(ReportScreen(ReportKind.General, screen.id, null)) }
                Note("Use this separate route for complaints about a steward or concerns you cannot safely raise within this co-op.")
            }
            section("Tasks") {
                if (state.tasks.isEmpty()) Note("No tasks to show.")
                state.tasks.forEach { Body(it.title); Note(it.status) }
            }
            section("Observation review") {
                if (state.observations.isEmpty()) Note("No observations available to you yet.")
                state.observations.forEach { observation ->
                    Body(observation.finding)
                    Note(listOfNotNull(observation.observedDate, observation.observedTimeZone, observation.status).joinToString(" · "))
                }
            }
        }
        item { Action("Refresh co-op", !screen.loading) { stores.launch { stores.refresh(screen) } } }
    }
}
fun replies(count: Int) = if (count == 1) "1 reply" else "$count replies"

@Composable fun PostForm(screen: PostScreen) {
    val stores = LocalStores.current
    LaunchedEffect(screen.complete) { if (screen.complete) stores.navigator.close(screen) }
    val topics = listOf("" to "The whole co-op") + screen.workspace.state.projects.map { it.id to it.name }
    Page {
        section("Share with co-op members") {
            Choice("About", topics, topics.firstOrNull { it.first == screen.projectId }, { it.second }, screen.pending == null) { screen.projectId = it.first }
            Field(screen.text, { screen.text = it }, "Your update", screen.pending == null, lines = 5, maximum = 2000)
            Note("Shared with members only. Public publishing uses the website.")
        }
        section { Submit(screen, "Post to members", "Retry the same update", screen.text.isWithin(2000)) }
    }
}
@Composable fun SubmissionForm(screen: SubmissionScreen) {
    val stores = LocalStores.current
    val drafts = stores.journal.drafts
    val parcels = screen.workspace.state.parcels.filter { it.acceptsObservation }
    val draft = drafts.firstOrNull { it.id == screen.draftId }
    if (screen.pending == null) screen.draft = draft
    Page {
        if (screen.complete) section("Submitted for review") {
            Body("The observation is saved in this co-op for steward review. Your local journal draft is preserved. Submission does not verify a conservation outcome.")
            Primary("Done") { stores.navigator.close(screen) }
        } else {
            section("Choose the records") {
                if (drafts.isEmpty()) Body("Your journal has no drafts yet. Add an observation in your field journal first.")
                Choice("Field draft", drafts, draft, { "${it.place} · ${it.date}" }, screen.pending == null) { screen.draftId = it.id }
                if (parcels.isEmpty()) Body("You have no parcel with a reviewed boundary in this co-op. A steward can review boundaries on the website.")
                Choice("Co-op parcel", parcels, parcels.firstOrNull { it.id == screen.parcelId }, { it.name }, screen.pending == null) { screen.parcelId = it.id }
                Note("Only parcels you can access that have a reviewed current boundary are listed.")
            }
            screen.draft?.let {
                section("Review before sending") {
                    Name(it.place); Note("${it.date} · ${it.timeZone ?: "UTC (original draft)"}"); Body(it.method); Body(it.finding)
                    if (it.reference.isNotEmpty()) Note(it.reference)
                    Note("The parcel ties this observation to land. Check that it matches your visit. Sending uploads the date, method, finding and reference to your co-op.")
                }
            }
            section {
                Submit(screen, "Submit observation for steward review", "Retry the same submission", screen.draft != null && screen.parcelId != null)
                Note("A repeat of the exact same note for this parcel is checked against the original submission, even after restarting the app.")
            }
        }
    }
}
@Composable fun MemberSafetyForm(screen: MemberSafetyScreen) {
    val stores = LocalStores.current
    Page {
        if (screen.complete) section {
            Body(when (screen.action) {
                SafetyAction.Block -> "This member is blocked in this co-op. Your social feed has been updated."
                SafetyAction.Unblock -> "Your block has been removed. The other member’s own block, if any, still applies."
                else -> "Your report was saved for the co-op stewards. It is visible to you and the stewards. Reporting does not automatically remove the content."
            })
            Primary("Done") { stores.navigator.close(screen) }
        } else section {
            if (screen.isReport) {
                Body("Report the ${if (screen.action == SafetyAction.ReportReply) "reply" else "update"} by ${screen.name}.")
                Field(screen.reason, { screen.reason = it }, "Describe the concern", screen.pending == null, lines = 4, maximum = 2000)
                Note("Do not include passwords, private addresses or unnecessary personal details.")
            } else {
                Body("${if (screen.action == SafetyAction.Block) "Block" else "Unblock"} ${screen.name} in ${screen.workspace.state.name}?")
                Note("This affects social interaction in this co-op. Shared project, governance and land records remain available under existing permissions.")
            }
            Submit(screen, screen.action.title, "Retry the same request", !screen.isReport || screen.reason.isWithin(2000))
        }
    }
}
