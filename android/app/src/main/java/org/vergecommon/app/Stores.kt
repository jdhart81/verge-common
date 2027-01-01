package org.vergecommon.app

import android.content.Context
import android.graphics.BitmapFactory
import android.util.LruCache
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import java.io.File
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.vergecommon.app.core.*

private suspend fun <T> io(work: () -> T): T = withContext(Dispatchers.IO) { work() }

class JournalStore(private val file: File) {
    private var repository: JournalRepository? = null
    var drafts by mutableStateOf(emptyList<FieldDraft>()); private set
    var message by mutableStateOf<String?>(null)
    init { reload() }
    fun reload() {
        try { repository = JournalRepository(file); drafts = repository!!.drafts; message = null }
        catch (error: VergeException) { repository = null; message = "Your saved journal could not be opened. It has not been replaced. Try Reload journal. ${error.message}" }
    }
    private fun ready() = repository ?: throw DraftException(DraftException.Kind.Unsupported)
    fun save(draft: FieldDraft) { ready().save(draft); drafts = ready().drafts }
    fun remove(id: String) = attempt { ready().remove(id); drafts = ready().drafts }
    fun removeAll() = attempt { ready().removeAll(); drafts = ready().drafts }
    fun backup(): ByteArray = ready().backup()
    fun restore(data: ByteArray) = attempt {
        val count = ready().merge(JournalRepository.decode(data)); drafts = ready().drafts
        message = "Imported $count new draft(s). Existing notes were preserved."
    }
    private fun attempt(work: () -> Unit) { try { message = null; work() } catch (error: VergeException) { message = error.message } }
}

class HiddenStore(private val file: File) {
    private var repository: HiddenCoopRepository? = null
    var hidden by mutableStateOf(emptyList<HiddenCoop>()); private set
    var error by mutableStateOf<String?>(null); private set
    init { reload() }
    fun reload() {
        try { repository = HiddenCoopRepository(file); hidden = repository!!.hidden; error = null }
        catch (failure: VergeException) { repository = null; error = failure.message }
    }
    private fun change(work: (HiddenCoopRepository) -> Unit): Boolean = try {
        val repo = repository ?: throw SafetyException(SafetyException.Kind.HiddenList)
        work(repo); hidden = repo.hidden; error = null; true
    } catch (failure: VergeException) { error = failure.message; false }
    fun hide(coop: PublicCoop) = change { it.hide(coop) }
    fun unhide(id: String) = change { it.unhide(id) }
}

class ReceiptStore(private val file: File) {
    private var repository: ReceiptRepository? = null
    var receipts by mutableStateOf(emptyList<ReportReceipt>()); private set
    var error by mutableStateOf<String?>(null); private set
    init { reload() }
    fun reload() {
        try { repository = ReceiptRepository(file); receipts = repository!!.receipts; error = null }
        catch (failure: VergeException) { repository = null; error = failure.message }
    }
    fun save(draft: ReportDraft) {
        val repo = repository ?: throw SafetyException(SafetyException.Kind.Storage)
        repo.save(draft); receipts = repo.receipts; error = null
    }
    fun remove(id: String) {
        try { val repo = repository ?: throw SafetyException(SafetyException.Kind.Storage); repo.remove(id); receipts = repo.receipts; error = null }
        catch (failure: VergeException) { error = failure.message }
    }
}

class CommunityStore(private val service: Service) {
    private var results by mutableStateOf(CommunityResults())
    var loading by mutableStateOf(false); private set
    var loaded by mutableStateOf(false); private set
    var message by mutableStateOf<String?>(null); private set
    private var query: String? = null
    private var generation = 0
    private var failedNextPage = false
    val coops get() = results.coops
    val hasMore get() = results.next != null
    suspend fun search(text: String) { if (text != query) { query = text; results = CommunityResults(); loaded = false; refresh() } }
    suspend fun refresh() {
        failedNextPage = false
        request { results = CommunityResults().append(CommunityClient(service).recent(query.orEmpty())); loaded = true }
    }
    suspend fun loadMore() {
        val before = results.next ?: return
        if (loading) return
        failedNextPage = true
        val afterId = results.nextId
        request("Couldn’t load the next page. Your loaded communities are still available. Try again.") {
            val page = CommunityClient(service).recent(query.orEmpty(), before, afterId)
            results = results.append(page); failedNextPage = false
        }
    }
    suspend fun retry() = if (failedNextPage) loadMore() else refresh()
    private suspend fun request(failure: String? = null, work: suspend () -> Unit) {
        val current = ++generation
        loading = true; message = null
        try { work() }
        catch (error: VergeException) { if (current == generation) message = failure ?: error.message }
        finally { if (current == generation) loading = false }
    }
}

/** A changed [session] ends every private view, so one person's records never follow another's sign-in. */
class DeviceAccount(private val service: Service, private val tokens: TokenStore, private val sessionChanged: () -> Unit) {
    private var token by mutableStateOf<String?>(null)
    val connected get() = token != null
    var workspaces by mutableStateOf(emptyList<WorkspaceSummary>()); private set
    /** Whether the list has been read since sign-in, so a lost connection never reads as "no co-ops". */
    var listed by mutableStateOf(false); private set
    var loading by mutableStateOf(false); private set
    var message by mutableStateOf<String?>(null)
    var pendingRecovery by mutableStateOf<AccountSession?>(null); private set
    var displayName by mutableStateOf<String?>(null); private set
    var userId by mutableStateOf<String?>(null); private set
    var deleted by mutableStateOf(false); private set
    /** Known once this device's identity is read. An account made with Google or Apple has no password. */
    var hasPassword by mutableStateOf<Boolean?>(null); private set
    var providers by mutableStateOf(emptyList<SocialProvider>()); private set
    /** A Google or Apple sign-in now open in the browser. */
    var social: SocialSignIn? = null
    var session by mutableIntStateOf(0); private set
    private val client = AccountClient(service)
    private var operation = 0

    init { try { token = tokens.load() } catch (error: VergeException) { message = error.message } }

    fun workspaceClient() = WorkspaceClient(service, token ?: throw WorkspaceException.unauthorized())
    fun evidenceClient() = EvidenceClient(service, token ?: throw WorkspaceException.unauthorized())
    /** Signed out it can only read photos on public pages. */
    fun socialClient() = SocialClient(service, token)
    /** Which sign-in the field book belongs to: a digest, never the sign-in itself. */
    val bookSession get() = token?.let(FieldBook::digest)
    /** Set while a deleted account is being signed out, so its marks go from this phone too. */
    var erasing: String? = null; private set

    private suspend fun run(work: suspend (current: () -> Boolean) -> Unit) {
        if (loading) return
        val mine = ++operation
        loading = true; message = null
        try { work { operation == mine } }
        catch (error: VergeException) { if (operation == mine) message = error.message }
        finally { if (operation == mine) loading = false }
    }
    private fun install(credential: String, user: AccountUser, list: List<WorkspaceSummary> = emptyList()) {
        tokens.save(credential)
        token = credential; workspaces = list; listed = false; displayName = user.displayName; userId = user.id
        pendingRecovery = null; deleted = false; session++; sessionChanged()
    }
    suspend fun authenticate(action: AccountAction, username: String, displayName: String, password: String, recoveryCode: String) {
        if (connected || pendingRecovery != null) return
        run { current ->
            val result = client.authenticate(action, username, displayName, password, recoveryCode)
            if (!current()) return@run
            if (result.recoveryCode != null) pendingRecovery = result
            else { install(result.token, result.user); loadList(current) }
        }
    }
    /** The website page to open for this provider. */
    fun startSocial(provider: SocialProvider, deleting: Boolean = false): String {
        message = null
        return SocialSignIn(provider, deleting).also { social = it }.page(service)
    }
    /** An address the website opened. Anything this device did not ask for is ignored. */
    suspend fun finishSocial(address: String) {
        val signIn = social?.takeIf { it.answers(address) } ?: return
        if (loading) return
        social = null
        val credential = token
        if (signIn.deleting == (credential == null) || pendingRecovery != null) return
        run { current ->
            val code = signIn.code(address) ?: return@run
            if (credential != null) {
                client.delete(credential, confirmation = "DELETE", code = code, verifier = signIn.verifier)
                if (current()) { erasing = bookSession; disconnect(); erasing = null; deleted = true }
                return@run
            }
            val result = client.authenticate(code, signIn.verifier)
            if (!current()) return@run
            if (result.recoveryCode != null) pendingRecovery = result
            else { install(result.token, result.user); loadList(current) }
        }
    }
    suspend fun confirmRecoverySaved() {
        val result = pendingRecovery ?: return
        run { current -> install(result.token, result.user); loadList(current) }
    }
    suspend fun connect(input: String) {
        if (connected || pendingRecovery != null) return
        run { current ->
            val credential = DeviceCredential.validate(input)
            val user = EvidenceClient(service, credential).identity()
            val list = WorkspaceClient(service, credential).list()
            if (current()) install(credential, user, list)
        }
    }
    private suspend fun loadList(current: () -> Boolean) {
        try {
            val user = evidenceClient().identity()
            val list = workspaceClient().list()
            if (current()) { workspaces = list; listed = true; userId = user.id; displayName = user.displayName
                hasPassword = user.hasPassword; providers = SocialProvider.entries.filter { it.path in user.providers.orEmpty() } }
        } catch (error: VergeException) { 
            // Without a connection the last list stays; losing access clears it.
            if (current() && error is WorkspaceException && error.requiresAccessRefresh) { workspaces = emptyList(); listed = false }
            throw VergeException(WorkspaceException.readMessage(error).orEmpty())
        }
    }
    suspend fun refresh() { if (connected) run { loadList(it) } }
    suspend fun signOut() {
        val credential = token ?: return
        run { current ->
            try { client.logout(credential) }
            catch (error: VergeException) { throw VergeException("Sign-out was not confirmed. Retry when connected, or remove this device’s saved sign-in below. ${error.message}") }
            if (current()) disconnect()
        }
    }
    suspend fun delete(password: String, confirmation: String): Boolean {
        val credential = token ?: return false
        var done = false
        run { current ->
            client.delete(credential, password, confirmation)
            if (current()) { erasing = bookSession; disconnect(); erasing = null; deleted = true; done = true }
        }
        return done
    }
    fun disconnect() {
        operation++; loading = false; token = null
        workspaces = emptyList(); listed = false; message = null; pendingRecovery = null; displayName = null; userId = null; hasPassword = null; providers = emptyList(); social = null
        session++; sessionChanged()
        try { tokens.remove() }
        catch (_: VergeException) { message = "This session is disconnected, but the saved sign-in could not be removed. Tap Remove saved sign-in again, and revoke device access on the website. Your local journal is preserved." }
    }
}

class ReplyStore(private val directory: File, private val account: DeviceAccount) {
    private var repository: ReplyQueueRepository? = null
    var items by mutableStateOf(emptyList<QueuedReply>()); private set
    var busy by mutableStateOf(false); private set
    var message by mutableStateOf<String?>(null); private set
    private var verifiedSession by mutableIntStateOf(-1)
    private var verifiedOwner by mutableStateOf<String?>(null)
    val isVerified get() = account.connected && verifiedSession == account.session && verifiedOwner == account.userId
    init { reload() }
    fun lock() { verifiedSession = -1; verifiedOwner = null; items = emptyList() }
    fun reload() {
        if (busy) return
        lock(); message = null
        try { directory.mkdirs(); repository = ReplyQueueRepository(File(directory, "queue.json")) }
        catch (error: VergeException) { repository = null; message = "The protected reply queue could not be opened. It has not been replaced. ${error.message}" }
    }
    private fun ready() = repository ?: throw ReplyQueueException(ReplyQueueException.Kind.Invalid)
    private fun current(session: Int) { if (!account.connected || session != account.session) throw ReplyQueueException(ReplyQueueException.Kind.Owner) }
    private suspend fun verify(session: Int): String {
        val user = account.evidenceClient().identity()
        current(session)
        if (account.userId != user.id) throw ReplyQueueException(ReplyQueueException.Kind.Owner)
        return user.id
    }
    private fun publish(repo: ReplyQueueRepository, owner: String, session: Int) {
        current(session); items = repo.replies(owner); verifiedOwner = owner; verifiedSession = session
    }
    suspend fun open() {
        if (busy) return
        busy = true
        val session = account.session
        try { val owner = verify(session); publish(ready(), owner, session) }
        catch (error: VergeException) { lock(); if (account.session == session) message = error.message }
        finally { busy = false }
    }
    /** Returns the refreshed co-op after a confirmed reply; throws only an access failure. */
    suspend fun send(workspace: WorkspaceView, updateId: String, text: String, pendingId: String?): WorkspaceView? {
        if (busy) return null
        busy = true; message = null
        val session = account.session
        var owner: String? = null
        try {
            val repo = ready()
            val verified = verify(session); owner = verified
            var item = if (pendingId != null) {
                val saved = repo.item(pendingId, verified)
                if (saved.workspaceId != workspace.state.id || saved.updateId != updateId) throw ReplyQueueException(ReplyQueueException.Kind.Invalid)
                if (saved.phase == ReplyPhase.Rejected) repo.replaceRejected(saved.id, verified, text, workspace) else saved
            } else QueuedReply.prepare(verified, updateId, text, workspace).also { repo.save(it, verified) }
            val uncertain = item.phase == ReplyPhase.Submitting
            item = repo.begin(item.id, verified)
            val updated = try { account.workspaceClient().submit(item.command()) }
            catch (error: WorkspaceException) {
                if (error.kind == WorkspaceException.Kind.Conflict) repo.requireReview(item.id, verified)
                if (error.kind == WorkspaceException.Kind.Rejected) repo.rejectSubmission(item.id, verified, uncertain)
                throw error
            }
            // The receipt is saved for its owner even if sign-out happened meanwhile.
            try {
                repo.complete(item.id, verified); publish(repo, verified, session)
                message = "Reply saved for co-op members. The local reply text was removed; its receipt remains."
            } catch (_: VergeException) {
                lock()
                if (account.session == session) message = "Your reply was confirmed online, but its local receipt needs reconciliation. Reload the protected queue before continuing. Do not compose the same reply again."
            }
            return updated.takeIf { account.session == session }
        } catch (error: VergeException) {
            if (account.session != session) { lock(); return null }
            val repo = repository
            if (repo != null && owner != null) try { publish(repo, owner, session) } catch (_: VergeException) { lock() } else lock()
            message = error.message
            if (error is WorkspaceException && error.requiresAccessRefresh) throw error
            return null
        } finally { busy = false }
    }
    suspend fun review(item: QueuedReply): WorkspaceView? {
        if (busy) return null
        busy = true; message = null
        val session = account.session
        try {
            val repo = ready()
            val owner = verify(session)
            val latest = account.workspaceClient().detail(item.workspaceId); current(session)
            repo.review(item.id, owner, latest); publish(repo, owner, session)
            message = "Discussion refreshed. Review your reply, then choose Send again."
            return latest
        } catch (error: VergeException) {
            lock(); if (account.session == session) message = error.message
            return null
        } finally { busy = false }
    }
    fun removeReceipt(id: String) {
        val owner = verifiedOwner
        if (busy || !isVerified || owner == null) return
        try { ready().removeReceipt(id, owner); items = ready().replies(owner); message = null }
        catch (error: VergeException) { lock(); message = error.message }
    }
    fun eraseAllLocal() {
        if (busy) return
        try { ready().eraseAllLocal(); lock(); message = "Local replies and receipts removed. Nothing online was deleted." }
        catch (error: VergeException) { lock(); message = error.message }
    }
}

class EvidenceStore(private val directory: File, private val account: DeviceAccount) {
    private var repository: EvidenceQueueRepository? = null
    var items by mutableStateOf(emptyList<EvidenceItem>()); private set
    var busy by mutableStateOf(false); private set
    var message by mutableStateOf<String?>(null)
    init { reload() }
    fun reload() {
        if (busy) return
        try { directory.mkdirs(); repository = EvidenceQueueRepository(directory); items = repository!!.items; message = null }
        catch (error: VergeException) { repository = null; items = emptyList(); message = "The protected evidence queue could not be opened. It has not been replaced. ${error.message}" }
    }
    private fun ready() = repository ?: throw EvidenceQueueException(EvidenceQueueException.Kind.Invalid)
    private fun current(session: Int) { if (!account.connected || account.session != session) throw EvidenceQueueException(EvidenceQueueException.Kind.Owner) }
    private suspend fun change(work: suspend (EvidenceQueueRepository) -> Unit): Boolean {
        if (busy) return false
        busy = true; message = null
        return try { work(ready()); true }
        catch (error: VergeException) { message = error.message; false }
        finally { busy = false; items = repository?.items.orEmpty() }
    }
    suspend fun save(item: EvidenceItem, bytes: ByteArray) = change { repo -> io { repo.add(item, bytes) } }
    suspend fun preview(id: String, owner: String): ByteArray? = try { val repo = ready(); io { repo.bytes(id, owner) } } catch (_: VergeException) { null }
    suspend fun removeLocal(id: String, owner: String) = change { repo -> io { repo.remove(id, owner) } }
    suspend fun eraseAllLocal() = change { repo ->
        io { repo.eraseAllLocal() }
        message = "Local prepared copies and receipts removed. This does not delete submitted co-op evidence or your selected originals."
    }
    suspend fun renew(id: String, owner: String) = change { repo ->
        io { repo.renew(id, owner) }
        message = "A new attempt is prepared. Review its details and choose Send when ready."
    }
    suspend fun send(id: String, discard: Boolean = false) = change { repo ->
        val session = account.session
        val client = account.evidenceClient()
        val owner = client.identity().id; current(session)
        var item = repo.item(id, owner)
        if (discard) {
            if (item.phase == EvidencePhase.Prepared || item.phase == EvidencePhase.Expired) { io { repo.remove(id, owner) }; return@change }
            item = io { repo.requestCancel(id, owner) }
        }
        if (item.phase == EvidencePhase.Prepared || item.phase == EvidencePhase.Uploading) {
            val bytes = io { repo.bytes(id, owner) }
            item = io { repo.beginUpload(id, owner) }
            val asset = try { client.upload(item, bytes) }
            catch (error: WorkspaceException) {
                if (error.kind != WorkspaceException.Kind.Conflict) throw error
                io { repo.expire(id, owner) }
                throw EvidenceQueueException(EvidenceQueueException.Kind.Expired)
            }
            item = io { repo.uploaded(id, owner, asset) }
            current(session)
        }
        if (item.cancelRequested) {
            item = io { repo.beginDiscard(id, owner) }
            client.discard(item.asset!!)
            io { repo.remove(id, owner) }
            message = "The unattached server upload and its local prepared copy were discarded. Your selected original file is unchanged."
            return@change
        }
        if (item.phase == EvidencePhase.Review) throw WorkspaceException.conflict()
        if (item.phase == EvidencePhase.Complete) return@change
        val uncertain = item.phase == EvidencePhase.Submitting
        item = io { repo.beginSubmission(id, owner) }
        try { account.workspaceClient().submit(item.command()) }
        catch (error: WorkspaceException) {
            if (error.kind == WorkspaceException.Kind.Conflict) io { repo.requireReview(id, owner) }
            else if (error.isDefiniteRefusal) io { repo.submissionRejected(id, owner, uncertain) }
            throw error
        }
        io { repo.complete(id, owner) }
        message = "Submitted for steward review. The prepared copy was removed from this device; your selected original file is unchanged."
    }
    suspend fun review(id: String) = change { repo ->
        val session = account.session
        val owner = account.evidenceClient().identity().id; current(session)
        val item = repo.item(id, owner)
        val latest = account.workspaceClient().detail(item.workspaceId); current(session)
        if (!latest.canParticipate || latest.state.projects.none { it.id == item.projectId && it.status != "cancelled" }) {
            throw WorkspaceException.rejected("This project is no longer available for submission. You can discard its unattached file.")
        }
        io { repo.reviewed(id, owner, latest) }
        message = "Latest co-op access and project availability checked. Review the prepared details, then choose Send to confirm."
    }
}

/** One set of stores for the process, so a rotated or reopened screen sees the same state. */
/** Home: the newest page and any older ones loaded after it. Kept in memory only. */
class HomeStore(private val account: DeviceAccount) {
    var feed by mutableStateOf<HomeFeed?>(null); private set
    var loading by mutableStateOf(false); private set
    var message by mutableStateOf<String?>(null)
    private var turn = 0
    fun clear() { turn++; feed = null; loading = false; message = null }
    suspend fun refresh() {
        if (!account.connected) return clear()
        val mine = ++turn
        loading = true
        try { val latest = account.socialClient().feed(); if (turn == mine) { feed = latest; message = null } }
        catch (error: VergeException) {
            if (turn != mine) return
            // Losing access clears private posts; a lost connection keeps what was last loaded.
            if ((error as? WorkspaceException)?.requiresAccessRefresh == true) feed = null
            message = WorkspaceException.readMessage(error)
        } finally { if (turn == mine) loading = false }
    }
    /** "Happening now": the same for everyone, so signing in or out changes nothing in it. */
    var commons by mutableStateOf<CommonsFeed?>(null); private set
    suspend fun lookAround() { if (commons == null) try { commons = account.socialClient().commons() } catch (_: VergeException) { } }
    suspend fun older() {
        val known = feed ?: return
        val page = known.next ?: return
        if (loading) return
        val mine = turn
        loading = true
        try { val more = account.socialClient().feed(page); if (turn == mine) feed = known.adding(more) }
        catch (error: VergeException) { if (turn == mine) message = WorkspaceException.readMessage(error) }
        finally { if (turn == mine) loading = false }
    }
}
/** The land map's state. A walk and an unsaved outline live here, in memory only (WK4), so turning the phone keeps them. */
class LandMapStore(private val account: DeviceAccount, private val settings: android.content.SharedPreferences, private val folder: FieldBookFolder, content: () -> LandMapContent) {
    private val content by lazy(content)
    enum class Mode { Look, Tap, Walk }
    class Target(val points: List<LandPoint>)
    var answer by mutableStateOf<LandMapAnswer?>(null); private set
    var loading by mutableStateOf(false); private set
    var message by mutableStateOf<String?>(null)
    var notice by mutableStateOf<String?>(null)
    var mode by mutableStateOf(Mode.Look)
    var outline by mutableStateOf(LandOutline())
    var walk by mutableStateOf<LandWalk?>(null)
    var picked by mutableStateOf<String?>(null)
    var photo by mutableStateOf(false)
    var zoom by mutableStateOf(0.0)
    /** Where to move the map next. A new object is a new request. */
    var target by mutableStateOf<Target?>(null)
    /** LV4: the person has read who sees what, and asked for the map. */
    var agreed by mutableStateOf(settings.getBoolean("agreed", false)); private set
    fun agree() { agreed = true; settings.edit().putBoolean("agreed", true).apply() }
    companion object { const val LAST_VISIT = "No signal. This is the map from your last visit." }
    /** The person's marks and the last map, on this phone (FB1 to FB6 in core/FieldBook.kt). */
    var book by mutableStateOf<FieldBook?>(null); private set
    var sending by mutableStateOf(false); private set
    /** What is being drawn: land, or one of the person's own marks. */
    var marking by mutableStateOf<FieldMark.Kind?>(null)
    var editing by mutableStateOf<FieldMark?>(null)
    /** The land whose slope and water are on the map, and whether some is being read. */
    var ground by mutableStateOf<String?>(null)
    var reading by mutableStateOf(false); private set
    /** The box on the screen, for saving it. */
    var view: OfflineArea? = null
    private var turn = 0
    /** The picked land, or the person's first: what "Slope and water" and "Save this area" are about. */
    val subject get() = answer?.land.orEmpty().let { all -> all.firstOrNull { it.id == picked } ?: all.firstOrNull { it.who == "mine" } }
    val terrain get() = answer?.land?.firstOrNull { it.id == ground }?.let { book?.terrain(it) }
    fun showGround(land: LandMapAnswer.Land) { ground = land.id; picked = land.id; notice = null; show(land.ring) }
    /** LT7: only after the person has read what is asked of whom, and pressed. */
    suspend fun readGround(land: LandMapAnswer.Land) {
        val session = account.bookSession ?: return
        if (reading) return
        reading = true; message = null
        try {
            val made = account.socialClient().terrain(land.id)
            if (account.bookSession != session) return
            change { it.keeping(made, land) }
            if (book?.terrain(land) != null) showGround(land)
        } catch (error: VergeException) { if (account.bookSession == session) message = WorkspaceException.readMessage(error) } finally { reading = false }
    }
    fun clear() { ground = null; turn++; book = null; sending = false; answer = null; loading = false; message = null; notice = null; picked = null; target = null; stopDrawing() }
    fun stopDrawing() { mode = Mode.Look; outline = LandOutline(); walk = null; marking = null; editing = null }
    private fun keep(next: FieldBook) { folder.save(next); book = next }
    /** With no signal: what this phone already holds for this sign-in. */
    private fun openBook() {
        if (book == null) account.bookSession?.let { book = folder.openSession(it) }
        if (answer == null) book?.map?.let { map -> answer = map; first(map) }
    }
    private fun first(map: LandMapAnswer) { (map.land.firstOrNull { it.who == "mine" } ?: map.land.firstOrNull())?.let { show(it.ring) } }
    fun save(mark: FieldMark) {
        val next = book ?: throw FieldBookException("Open the map once with signal first, so this phone knows whose marks these are.")
        keep(next.saving(mark))
        stopDrawing(); picked = mark.id; show(mark.points); notice = content.words.markWaiting
    }
    fun change(work: (FieldBook) -> FieldBook) { val next = book ?: return; try { keep(work(next)) } catch (error: VergeException) { message = error.message } }
    fun remove(id: String) { change { it.removing(id) }; if (picked == id) picked = null }
    /** FB2: called only by a press: saving, removing, choosing between copies, or Send. */
    suspend fun send() {
        val session = account.bookSession ?: return
        if (sending) return
        sending = true
        try {
            while (true) {
                val changes = book?.changes.orEmpty()
                if (changes.isEmpty()) break
                val answers = account.socialClient().sendMarks(changes)
                val before = book
                if (account.bookSession != session || before == null) return
                val next = before.settled(changes, answers); keep(next)
                if (next == before) break
            }
            message = null
            if (book?.unsent == 0 && notice != null) notice = "Your mark is saved."
        } catch (error: VergeException) {
            if (account.bookSession == session && ((error as? WorkspaceException)?.requiresAccessRefresh == true || error is FieldBookException)) message = error.message
        } finally { sending = false }
    }
    fun start(kind: FieldMark.Kind, mark: FieldMark? = null) {
        stopDrawing(); message = null; notice = null; picked = null; marking = kind; editing = mark; mode = Mode.Tap
        if (mark != null) { outline = LandOutline(mark.points); show(mark.points) }
    }
    /** A tap, or the phone's own position: one place for a tree or a place, the next one for a line or an area. */
    fun add(point: LandPoint) { outline = if (marking?.single == true) LandOutline(listOf(point.rounded())) else outline.tap(point) }
    val ready get() = marking.let { if (it == null || it == FieldMark.Kind.Area) outline.verdict == LandOutline.Verdict.Ready else outline.corners.size >= it.least }
    val drawingWords get() = when {
        outline.chosen != null && marking?.single != true -> "Tap its new place, or remove it."
        zoom < content.drawZoom && outline.corners.isEmpty() -> if (marking == null) content.words.zoom else "Zoom in, then tap the place. Or use your position."
        marking?.single == true -> if (outline.corners.isNotEmpty()) "Tap again to move it." else if (marking == FieldMark.Kind.Tree) "Tap where the tree stands, or stand by it and use your position." else "Tap the place, or stand there and use your position."
        marking == FieldMark.Kind.Line -> if (outline.corners.isEmpty()) "Tap where the line starts." else if (outline.corners.size < 2) "Tap the next place along the line." else "${outline.corners.size} places, ${FieldMark.length(FieldMark.metres(outline.corners), outline.corners.first())}. Tap to go on."
        else -> outline.words
    }
    fun show(points: List<LandPoint>) { if (points.isNotEmpty()) target = Target(points) }
    suspend fun refresh() {
        if (!account.connected) return clear()
        val mine = ++turn
        loading = true
        try {
            openBook()
            val client = account.socialClient()
            val latest = client.landMap(); val marks = client.marks()
            if (book == null) { val owner = account.evidenceClient().identity().id; if (turn != mine) return; book = folder.open(owner) }
            if (turn != mine) return
            if (answer == null) first(latest)
            answer = latest; message = null
            change { it.refreshed(marks).copy(session = account.bookSession, map = latest) }
        } catch (error: VergeException) {
            if (turn != mine) return
            val lost = (error as? WorkspaceException)?.requiresAccessRefresh == true
            if (lost) { answer = null; book = null }
            message = if (answer != null) LAST_VISIT else WorkspaceException.readMessage(error)
        } finally { if (turn == mine) loading = false }
    }
    fun saved(land: SavedLand) {
        turn++; loading = false; answer = land.map; stopDrawing(); picked = land.landId; notice = "Your land is saved."
        change { it.copy(map = land.map) }
        land.map.land.firstOrNull { it.id == land.landId }?.let { show(it.ring) }
    }
    fun finishWalk() {
        val line = marking == FieldMark.Kind.Line
        val corners = (if (line) walk?.line else walk?.corners).orEmpty()
        if (corners.size < (if (line) 2 else 3)) { stopDrawing(); message = "That walk was too short to make an outline. Try again, or tap the corners instead."; return }
        outline = LandOutline(corners); walk = null; mode = Mode.Tap; show(corners)
    }
}
/**
 * "Save this area" (OA1 to OA3 in lib/offline-area.mjs): map pictures kept on this phone by
 * MapLibre's own downloader. An area is one or two regions, for the street map and the photos.
 */
class SavedAreas(private val context: Context, content: () -> LandMapContent) {
    class Area(val id: String, val name: String, val at: Long, val done: Boolean, val share: Float, val bytes: Long)
    private class Part(val region: org.maplibre.android.offline.OfflineRegion, val id: String, val name: String, val at: Long) { var got = 0L; var wanted = 0L; var bytes = 0L; var done = false }
    private val content by lazy(content)
    private val parts = mutableListOf<Part>()
    var list by mutableStateOf(emptyList<Area>()); private set
    var message by mutableStateOf<String?>(null)
    private var opened = false
    private val manager by lazy { org.maplibre.android.MapLibre.getInstance(context); org.maplibre.android.offline.OfflineManager.getInstance(context) }
    private fun publish() {
        // OA2: a download that grows past the limit stops and leaves nothing behind.
        parts.firstOrNull { !it.done && it.bytes > content.offline.maxBytes }?.let { big -> message = "That area holds too much map to save at once. Zoom in and save a smaller one."; return remove(big.id) }
        list = parts.groupBy { it.id }.values.map { all -> val wanted = all.sumOf { it.wanted }; Area(all[0].id, all[0].name, all[0].at, all.all { it.done }, if (wanted > 0) (all.sumOf { it.got }.toFloat() / wanted).coerceAtMost(1f) else 0f, all.sumOf { it.bytes }) }.sortedByDescending { it.at }
    }
    private fun follow(region: org.maplibre.android.offline.OfflineRegion) {
        val note = try { vergeJson.parseToJsonElement(region.metadata.decodeToString()) as? kotlinx.serialization.json.JsonObject } catch (_: kotlinx.serialization.SerializationException) { null } ?: return
        fun text(key: String) = (note[key] as? kotlinx.serialization.json.JsonPrimitive)?.content.orEmpty()
        val part = Part(region, text("id"), text("name"), text("at").toLongOrNull() ?: 0); parts += part
        fun take(status: org.maplibre.android.offline.OfflineRegionStatus) { part.got = status.completedResourceCount; part.wanted = status.requiredResourceCount; part.bytes = status.completedResourceSize; part.done = status.isComplete; if (part in parts) publish() }
        region.setObserver(object : org.maplibre.android.offline.OfflineRegion.OfflineRegionObserver {
            override fun onStatusChanged(status: org.maplibre.android.offline.OfflineRegionStatus) = take(status)
            override fun onError(error: org.maplibre.android.offline.OfflineRegionError) { message = "Some map pictures could not be saved. They will be tried again when you have signal." }
            override fun mapboxTileCountLimitExceeded(limit: Long) = Unit
        })
        region.getStatus(object : org.maplibre.android.offline.OfflineRegion.OfflineRegionStatusCallback {
            override fun onStatus(status: org.maplibre.android.offline.OfflineRegionStatus?) { if (status != null) { take(status); if (!status.isComplete) region.setDownloadState(org.maplibre.android.offline.OfflineRegion.STATE_ACTIVE) } }
            override fun onError(error: String?) = Unit
        })
        publish()
    }
    fun open() {
        if (opened) return
        opened = true
        manager.listOfflineRegions(object : org.maplibre.android.offline.OfflineManager.ListOfflineRegionsCallback {
            override fun onList(offlineRegions: Array<org.maplibre.android.offline.OfflineRegion>?) { offlineRegions?.forEach(::follow) }
            override fun onError(error: String) = Unit
        })
    }
    fun save(area: OfflineArea?, name: String, photoStyle: String) {
        val o = content.offline
        if (area == null) return
        if (!area.allowed) { message = content.words.offlineTooBig; return }
        if (list.size >= o.maxAreas) { message = "You can keep ${o.maxAreas} saved maps. Delete one first."; return }
        message = null
        val note = vergeJson.encodeToString(kotlinx.serialization.json.JsonObject(mapOf("id" to kotlinx.serialization.json.JsonPrimitive(java.util.UUID.randomUUID().toString()), "name" to kotlinx.serialization.json.JsonPrimitive(name), "at" to kotlinx.serialization.json.JsonPrimitive(System.currentTimeMillis())))).encodeToByteArray()
        val bounds = org.maplibre.android.geometry.LatLngBounds.from(area.north, area.east, area.south, area.west); val ratio = context.resources.displayMetrics.density
        // A 256-pixel photo tile belongs to the map zoom one below its own number.
        val wanted = listOfNotNull(Triple(content.streetStyle, o.streetMinZoom, o.streetMaxZoom), Triple(photoStyle, o.photoMinZoom - 1, o.photoMaxZoom - 1).takeIf { area.photo })
        for ((style, from, to) in wanted) manager.createOfflineRegion(org.maplibre.android.offline.OfflineTilePyramidRegionDefinition(style, bounds, from.toDouble(), to.toDouble(), ratio), note, object : org.maplibre.android.offline.OfflineManager.CreateOfflineRegionCallback {
            override fun onCreate(offlineRegion: org.maplibre.android.offline.OfflineRegion) = follow(offlineRegion)
            override fun onError(error: String) { message = "The map could not be saved. $error" }
        })
    }
    private val dropped = object : org.maplibre.android.offline.OfflineRegion.OfflineRegionDeleteCallback { override fun onDelete() = Unit; override fun onError(error: String) = Unit }
    fun remove(id: String) {
        val gone = parts.filter { it.id == id }; parts -= gone.toSet()
        gone.forEach { it.region.setObserver(null); it.region.setDownloadState(org.maplibre.android.offline.OfflineRegion.STATE_INACTIVE); it.region.delete(dropped) }
        publish()
    }
    /** Signing out removes the pictures of places looked at and saved (LV4). */
    fun removeAll() {
        parts.map { it.id }.distinct().forEach(::remove); opened = false; message = null
        manager.listOfflineRegions(object : org.maplibre.android.offline.OfflineManager.ListOfflineRegionsCallback {
            override fun onList(offlineRegions: Array<org.maplibre.android.offline.OfflineRegion>?) { offlineRegions?.forEach { it.delete(dropped) } }
            override fun onError(error: String) = Unit
        })
        manager.clearAmbientCache(null)
    }
}
/** The phone's position, only while the map asks for it (LV2). Nothing here is stored or sent. */
class PhonePosition(context: Context) : android.location.LocationListener {
    var last by mutableStateOf<android.location.Location?>(null); private set
    var on by mutableStateOf(false); private set
    var received: ((android.location.Location) -> Unit)? = null
    private val manager = context.getSystemService(android.location.LocationManager::class.java)
    /** False when the phone has no position to give or it is switched off. Ask for permission first. */
    @android.annotation.SuppressLint("MissingPermission") fun start(): Boolean {
        stop()
        val providers = listOf(android.location.LocationManager.GPS_PROVIDER, android.location.LocationManager.NETWORK_PROVIDER).filter { it in manager.allProviders && manager.isProviderEnabled(it) }
        on = providers.isNotEmpty() && try { providers.forEach { manager.requestLocationUpdates(it, 1000L, 0f, this, android.os.Looper.getMainLooper()) }; true } catch (_: SecurityException) { false }
        return on
    }
    fun stop() { manager.removeUpdates(this); on = false; last = null; received = null }
    override fun onLocationChanged(location: android.location.Location) {
        if (!on) return
        // A rough fix from the network never replaces a good recent one.
        last?.let { if (location.accuracy > it.accuracy * 2 && location.time - it.time < 10_000) return }
        last = location; received?.invoke(location)
    }
    override fun onProviderEnabled(provider: String) = Unit
    override fun onProviderDisabled(provider: String) = Unit
    @Deprecated("Only called by Android 9") override fun onStatusChanged(provider: String?, status: Int, extras: android.os.Bundle?) = Unit
}
/** Post photos, in memory only and only while this person is signed in. */
class PhotoStore {
    private val images = object : LruCache<String, ImageBitmap>(48 * 1024) { override fun sizeOf(key: String, value: ImageBitmap) = value.width * value.height / 256 + 1 }
    fun clear() = images.evictAll()
    fun known(coopId: String, postId: String): ImageBitmap? = images.get("$coopId/$postId")
    suspend fun load(coopId: String, postId: String, client: SocialClient): ImageBitmap? {
        val bytes = client.photo(coopId, postId) ?: return null
        val image = withContext(Dispatchers.Default) { BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap() } ?: return null
        images.put("$coopId/$postId", image)
        return image
    }
}
class AppStores(private val context: Context, private val scope: CoroutineScope) {
    val service = Service(BuildConfig.ORIGIN)
    val navigator = Navigator()
    val seasons by lazy { SeasonGuide.read(context.assets.open("season-activities.json").use { it.readBytes() }) }
    val journal = JournalStore(File(context.filesDir, "field-journal.json"))
    val hidden = HiddenStore(File(context.filesDir, "hidden-public-coops.json"))
    val receipts = ReceiptStore(File(context.filesDir, "safety-report-receipts.json"))
    val community = CommunityStore(service)
    val account = DeviceAccount(service, TokenStore(File(context.noBackupFilesDir, "device-token"), service.origin)) { onSessionChanged() }
    val replies = ReplyStore(File(context.noBackupFilesDir, "member-replies"), account)
    val evidence = EvidenceStore(File(context.noBackupFilesDir, "prepared-evidence"), account)
    val home = HomeStore(account)
    val news = NewsWatch(context, account)
    val photos = PhotoStore()
    val landscape by lazy { Landscape.read(context.assets.open("landscape.json").use { it.readBytes() }) }
    val landContent by lazy { LandMapContent.read(context.assets.open("land-map.json").use { it.readBytes() }) }
    private val books = FieldBookFolder(File(context.noBackupFilesDir, "field-book"))
    val land = LandMapStore(account, context.getSharedPreferences("land-map", Context.MODE_PRIVATE), books) { landContent }
    val areas = SavedAreas(context) { landContent }
    val position = PhonePosition(context)
    /** The valley to go back to once the person has signed in (docs/PICK_YOUR_PART.md). */
    var valleyAfterSignIn: Pair<String?, String>? = null
    fun launch(work: suspend () -> Unit) { scope.launch { work() } }
    private fun onSessionChanged() {
        if (!account.connected) org.vergecommon.app.ui.clearValleyMemory()
        else valleyAfterSignIn?.let { (id, name) -> valleyAfterSignIn = null; if (id == null) navigator.go(Tab.Valley) else { navigator.go(Tab.Home); navigator.open(org.vergecommon.app.ui.ValleyScreen(id, name)) } }
        navigator.leavePrivate(); news.settle(); replies.lock(); home.clear(); photos.clear(); position.stop(); land.clear(); account.erasing?.let(books::erase); books.closeOthers(account.bookSession); if (land.agreed) areas.removeAll() }
}
