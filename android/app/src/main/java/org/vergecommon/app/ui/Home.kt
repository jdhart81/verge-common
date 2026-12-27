package org.vergecommon.app.ui

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.FavoriteBorder
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonPrimitive
import org.vergecommon.app.AppStores
import org.vergecommon.app.EvidencePreparation
import org.vergecommon.app.Screen
import org.vergecommon.app.Tab
import org.vergecommon.app.core.*

private fun texts(vararg values: Pair<String, String>) = values.associate { (name, value) -> name to JsonPrimitive(value) }
private fun refused(error: VergeException) = error !is WorkspaceException || error.isDefiniteRefusal

@OptIn(ExperimentalMaterial3Api::class)
@Composable fun HomeTab() {
    val stores = LocalStores.current
    val home = stores.home
    val account = stores.account
    LaunchedEffect(account.session, stores.navigator.tab) { stores.launch { home.refresh() } }
    LaunchedEffect(home.loading) { if (!home.loading && home.feed != null) stores.news.looked() }
    PullToRefreshBox(home.loading && home.feed != null, { stores.launch { home.refresh() } }) {
        Page {
            home.message?.let { message -> section { Problem(message); Action("Try again", !home.loading) { stores.launch { home.refresh() } } } }
            val feed = home.feed
            if (!account.connected) {
                section("See what your neighbors are doing") {
                    Body("When you are in a co-op, its posts, walks and new neighbors show here.")
                    Primary("Sign in or create an account") { stores.navigator.go(Tab.Coops) }
                    Action("Find a co-op near you") { stores.navigator.go(Tab.Discover) }
                }
                seasonSection(stores)
            } else if (feed == null) { if (home.loading) item { Working("Loading what’s new…") } }
            else {
                items(feed.waiting, { "waiting-${it.id}" }) { Block { Body("You asked to join ${it.name}. A steward will answer.") } }
                if (feed.active.isEmpty()) {
                    section("Start with your own land, or with your neighbors") {
                        Primary("Find a co-op near you") { stores.navigator.go(Tab.Discover) }
                        WebLink("Start a co-op", stores.service.page("workspace/"))
                    }
                    seasonSection(stores)
                } else {
                    feed.step?.let { step -> item { NextStep(step, feed) } }
                    if (feed.open.isNotEmpty()) section { Primary("Share something you saw") { stores.navigator.open(ComposeScreen(feed.open)) } }
                    items(feed.coming, { "event-${it.id}" }) { EventCard(it, feed) }
                    item { Text("What’s new", Modifier.padding(top = 8.dp), style = MaterialTheme.typography.titleLarge) }
                    if (feed.items.isEmpty()) section { Note("Nothing yet. Say hello, or share a photo of something you saw today.") }
                    items(feed.items.filter { it.kind == "post" || it.kind == "joined" }, { "${it.kind}-${it.id}" }) { item ->
                        if (item.kind == "post") PostCard(item, feed.coops.firstOrNull { it.id == item.coopId })
                        else Block { Name("${item.author} joined ${item.coopName}"); Note(day(item.at)) }
                    }
                    if (feed.next != null) item { Action(if (home.loading) "Loading…" else "Show older", !home.loading) { stores.launch { home.older() } } }
                    if (feed.inviting.isNotEmpty()) section("Bring in a neighbor") {
                        Note("A corridor grows from one piece of land to the next.")
                        Action("Invite a neighbor") { stores.navigator.open(InviteScreen(feed.inviting)) }
                    }
                    if (feed.open.isNotEmpty()) section("Show what you are building") { Action("Share our progress") { stores.navigator.open(ProgressScreen(feed.open)) } }
                    section { NewsSwitch() }
                    if (feed.items.size < 3) seasonSection(stores)
                }
            }
        }
    }
}

@Composable private fun NextStep(step: HomeStep, feed: HomeFeed) {
    val stores = LocalStores.current
    val context = LocalContext.current
    Block("Your next step · ${step.coopName}") {
        Name(step.title); Note(step.detail)
        Primary(step.button) {
            if (step.isInvite && feed.inviting.isNotEmpty()) stores.navigator.open(InviteScreen(feed.inviting))
            else openWeb(context, stores.service.page("workspace/", listOf("coop" to step.coopId, "tab" to step.tab)))
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable private fun EventCard(event: HomeEvent, feed: HomeFeed) {
    val stores = LocalStores.current
    var busy by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }
    Block("Coming up: ${event.title}") {
        Note("${event.time} · ${event.coopName} · ${event.goingCount} going"); Body(event.summary)
        if (event.meetingDetails.isNotEmpty()) Note("Where to meet: ${event.meetingDetails}")
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("going" to "I’m going", "interested" to "Maybe", "not_going" to "Can’t").forEach { (response, label) ->
                FilterChip(event.yourResponse == response, {
                    stores.launch {
                        busy = true; message = null
                        try {
                            stores.account.workspaceClient().submit(WorkspaceCommand(event.coopId, feed.coops.firstOrNull { it.id == event.coopId }?.version ?: 0, "event_rsvp", texts("id" to event.id, "response" to response)))
                            stores.home.refresh()
                        } catch (error: VergeException) { message = error.message } finally { busy = false }
                    }
                }, { Text(label) }, Modifier.heightIn(min = 48.dp), enabled = !busy)
            }
        }
        message?.let { Problem(it) }
    }
}

@Composable fun PostPhoto(coopId: String, postId: String, alt: String) {
    val stores = LocalStores.current
    var image by remember(postId) { mutableStateOf(stores.photos.known(coopId, postId)) }
    var tries by remember(postId) { mutableIntStateOf(0) }
    var failed by remember(postId) { mutableStateOf(false) }
    LaunchedEffect(postId, tries) { if (image == null) { failed = false; image = stores.photos.load(coopId, postId, stores.account.socialClient()); failed = image == null } }
    val words = if (alt.isEmpty()) "Photo with this post" else "Photo: $alt"
    val bitmap: ImageBitmap? = image
    if (bitmap != null) Image(bitmap, words, Modifier.fillMaxWidth().aspectRatio(bitmap.width.toFloat() / bitmap.height).clip(RoundedCornerShape(12.dp)), contentScale = ContentScale.Fit)
    else Box(Modifier.fillMaxWidth().height(180.dp).clip(RoundedCornerShape(12.dp)).background(MaterialTheme.colorScheme.surfaceContainer), Alignment.Center) {
        if (failed) Quiet("Photo didn’t load. Try again") { tries++ } else CircularProgressIndicator(Modifier.semantics { contentDescription = words })
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable private fun PostCard(item: HomeItem, coop: HomeCoop?) {
    val stores = LocalStores.current
    val context = LocalContext.current
    var answered by remember(item.thanks, item.thanked) { mutableStateOf<ThanksCount?>(null) }
    val thanks = answered ?: ThanksCount(item.thanks, item.thanked)
    var busy by remember { mutableStateOf(false) }
    var menu by remember { mutableStateOf(false) }
    var removing by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }
    Block {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Name(if (item.isYou) "You" else item.author)
                Note("${item.coopName} · ${moment(item.at)}${if (item.visibility == "public") " · Everyone can see this" else ""}")
            }
            Box {
                IconButton({ menu = true }) { Icon(Icons.Default.MoreVert, if (item.isYou) "Options for your post" else "Options for the post by ${item.author}") }
                DropdownMenu(menu, { menu = false }) {
                    if (item.isYou) DropdownMenuItem({ Text("Remove my post") }, { menu = false; removing = true })
                    else {
                        DropdownMenuItem({ Text("Report this post") }, { menu = false; stores.navigator.open(HomeSafetyScreen(item, coop?.version ?: 0, false)) })
                        if (item.authorMemberId != null) DropdownMenuItem({ Text("Block ${item.author}") }, { menu = false; stores.navigator.open(HomeSafetyScreen(item, coop?.version ?: 0, true)) })
                    }
                }
            }
        }
        Body(item.text)
        item.photo?.let { PostPhoto(item.coopId, item.id, it.alt) }
        item.latest.forEach { reply ->
            Text(buildAnnotatedString { withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(if (reply.isYou) "You  " else "${reply.author}  ") }; append(reply.text) },
                Modifier.padding(start = 12.dp), maxLines = 3, overflow = TextOverflow.Ellipsis, style = MaterialTheme.typography.bodyMedium)
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), itemVerticalAlignment = Alignment.CenterVertically) {
            if (item.isYou) { if (thanks.count > 0) Note(thanks.words) }
            else TextButton({
                stores.launch {
                    if (busy) return@launch
                    busy = true; message = null
                    try { answered = stores.account.socialClient().thank(item, !thanks.you) } catch (error: VergeException) { message = error.message } finally { busy = false }
                }
            }, Modifier.heightIn(min = 48.dp).semantics { contentDescription = (if (thanks.you) "Take back thanks" else "Say thanks") + if (thanks.count > 0) ". ${thanks.words}" else "" }, enabled = !busy) {
                Icon(if (thanks.you) Icons.Default.Favorite else Icons.Default.FavoriteBorder, null, Modifier.size(20.dp)); Spacer(Modifier.width(6.dp))
                Text((if (thanks.you) "Thanked" else "Thank") + if (thanks.count > 0) " · ${thanks.count}" else "")
            }
            Quiet(if (item.replies == 0) "Reply" else replies(item.replies)) { stores.navigator.open(DiscussionScreen(item.coopId, item.id)) }
            if (item.visibility == "public" && coop?.visibility == "public") Quiet("Share") { shareText(context, stores.service.page("activity/${item.coopId}/update/${item.id}/")) }
        }
        message?.let { Problem(it) }
    }
    if (removing) Confirm("Remove this post?", "Its words and photo are deleted, and its replies go out of view.", "Remove my post", { removing = false }) {
        stores.launch {
            message = null
            try { stores.account.workspaceClient().submit(WorkspaceCommand(item.coopId, coop?.version ?: 0, "remove_own_update", texts("id" to item.id))); stores.home.refresh() }
            catch (error: VergeException) {
                val changed = (error as? WorkspaceException)?.kind == WorkspaceException.Kind.Conflict
                message = if (changed) "Your co-op changed a moment ago. Remove it again now." else error.message
                if (changed) stores.home.refresh()
            }
        }
    }
}

class ComposeScreen(val coops: List<HomeCoop>) : Screen("New post") {
    override val isPrivate get() = true
    var coop by mutableStateOf(coops.first())
    var text by mutableStateOf("")
    var everyone by mutableStateOf(false)
    var photo by mutableStateOf<PreparedFile?>(null)
    var alt by mutableStateOf("")
    var preparing by mutableStateOf(false)
    var attempt by mutableStateOf<PostAttempt?>(null)
    var sending by mutableStateOf(false)
    var message by mutableStateOf<String?>(null)
    val ready get() = !sending && !preparing && text.isWithin(2000)
    val mayBePublic get() = coop.steward && coop.visibility == "public"
    override val busy get() = sending
    override val leaveWarning get() = if (attempt != null) "This may already be posted. Check Home before writing it again." else if (text.isNotBlank() || photo != null) "Your post has not been sent." else null

    suspend fun send(stores: AppStores) {
        if (sending) return
        sending = true; message = null
        val session = stores.account.session
        try {
            val now = attempt ?: PostAttempt(coop, text, everyone, photo, alt).also { attempt = it }
            stores.account.socialClient().post(now)
            if (stores.account.session != session) return
            stores.navigator.close(this); stores.launch { stores.home.refresh() }
        } catch (error: VergeException) {
            if (stores.account.session != session) return
            // An answer that says no saved nothing, so the words can be changed. Without an answer it may have arrived.
            if (refused(error)) { attempt = null; message = error.message }
            else message = "No answer yet, so this may already be posted. Try again checks the same post and never posts it twice."
        } finally { sending = false }
    }
}
@Composable fun ComposeForm(screen: ComposeScreen) {
    val stores = LocalStores.current
    val context = LocalContext.current
    val editable = screen.attempt == null && !screen.sending
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null) stores.launch {
            screen.preparing = true; screen.message = null
            try { screen.photo = withContext(Dispatchers.IO) { EvidencePreparation.postPhoto(context.contentResolver, uri) } }
            catch (_: VergeException) { screen.message = "That photo could not be used. Choose another one." }
            finally { screen.preparing = false }
        }
    }
    val position = rememberLazyListState()
    LaunchedEffect(screen.message, screen.sending) { if (screen.message != null || screen.sending) position.scrollToItem(0) }
    Page(position) {
        section {
            screen.message?.let { Problem(it) }
            if (screen.sending) Working("Posting…")
            Field(screen.text, { screen.text = it }, "What did you see or do on your land?", editable, lines = 4, maximum = 2000)
            if (screen.coops.size > 1) Choice("Post to", screen.coops, screen.coop, { it.name }, editable) { screen.coop = it; screen.everyone = false }
            if (screen.mayBePublic) Check("Show it to everyone, on the public page", screen.everyone) { if (editable) screen.everyone = it }
            Note(if (screen.everyone && screen.mayBePublic) "Anyone can see this post. Replies stay with members." else "Only members of ${screen.coop.name} see this.")
        }
        section {
            val photo = screen.photo
            if (photo == null) Action("Add a photo", editable && !screen.preparing) { pick.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }
            else {
                val image = remember(photo) { android.graphics.BitmapFactory.decodeByteArray(photo.bytes, 0, photo.bytes.size)?.asImageBitmap() }
                image?.let { Image(it, "The photo you chose", Modifier.fillMaxWidth().heightIn(max = 260.dp)) }
                Field(screen.alt, { screen.alt = it }, "What does it show? (optional)", editable, maximum = 200)
                Danger("Remove photo", editable) { screen.photo = null; screen.alt = "" }
            }
            if (screen.preparing) Working("Preparing photo…")
            Note("Where it was taken is removed. Check that nobody is in it who has not agreed.")
        }
    }
}

class InviteScreen(val coops: List<HomeCoop>) : Screen("Bring in a neighbor") {
    override val isPrivate get() = true
    var coop by mutableStateOf(coops.first())
    var who by mutableStateOf("")
    var made by mutableStateOf<InviteMessage?>(null)
    var working by mutableStateOf(false)
    var message by mutableStateOf<String?>(null)
    override val busy get() = working
}
@Composable fun InviteForm(screen: InviteScreen) {
    val stores = LocalStores.current
    val context = LocalContext.current
    Page {
        if (screen.coops.size > 1) section { Choice("Which co-op?", screen.coops, screen.coop, { it.name }) { screen.coop = it; screen.made = null } }
        val words = screen.coop.invite.message ?: screen.made
        if (words != null) section("What you send") {
            Body(words.whole)
            Primary("Send to a neighbor") { shareText(context, words.whole) }
            Note("You choose who gets it. The app sends nothing itself.")
        } else section {
            Note("${screen.coop.name} is private, so each invitation works once, for seven days. Only stewards see the name.")
            Field(screen.who, { screen.who = it }, "Who is it for?", !screen.working, maximum = 120)
            Primary("Make an invitation", !screen.working && screen.who.trim().isWithin(120)) {
                stores.launch {
                    screen.working = true; screen.message = null
                    try { screen.made = stores.account.socialClient().invitation(screen.coop.id, screen.who.trim()) }
                    catch (error: VergeException) { screen.message = error.message } finally { screen.working = false }
                }
            }
        }
        screen.message?.let { section { Problem(it) } }
    }
}

class HomeSafetyScreen(val item: HomeItem, val version: Int, val block: Boolean) : Screen(if (block) "Block member" else "Report post") {
    override val isPrivate get() = true
    var reason by mutableStateOf("")
    var requestId = UUID.randomUUID().toString()
    var working by mutableStateOf(false)
    var done by mutableStateOf(false)
    var message by mutableStateOf<String?>(null)
    override val busy get() = working
}
@Composable fun HomeSafetyForm(screen: HomeSafetyScreen) {
    val stores = LocalStores.current
    val item = screen.item
    fun send() = stores.launch {
        screen.working = true; screen.message = null
        try {
            val payload = if (screen.block) texts("id" to item.authorMemberId.orEmpty()) else texts("kind" to "update", "targetId" to item.id, "reason" to screen.reason.trim())
            stores.account.workspaceClient().submit(WorkspaceCommand(item.coopId, screen.version, if (screen.block) "block_member" else "report_content", payload, screen.requestId))
            screen.done = true; stores.home.refresh()
        } catch (error: VergeException) { screen.message = error.message; if (refused(error)) screen.requestId = UUID.randomUUID().toString() }
        finally { screen.working = false }
    }
    Page {
        section {
            if (screen.done) {
                Body(if (screen.block) "${item.author} is blocked in this co-op. You no longer see each other’s posts, replies and events there." else "Your report went to the co-op’s stewards. Reporting does not remove the post by itself.")
                Primary("Done") { stores.navigator.close(screen) }
            } else if (screen.block) {
                Body("Block ${item.author} in ${item.coopName}? You will not see each other’s posts, replies or events there. Shared land and decision records stay.")
                Primary("Block ${item.author}", !screen.working) { send() }
            } else {
                Field(screen.reason, { screen.reason = it }, "What should a steward review?", !screen.working, lines = 4, maximum = 2000)
                Note("For a concern about a steward, use Report a concern to the project operator in Support, at the top of Home.")
                Primary("Send report", !screen.working && screen.reason.isWithin(2000)) { send() }
            }
            screen.message?.let { Problem(it) }
        }
    }
}

/** Joining a public co-op without leaving the app. */
@Composable fun JoinCoop(coop: PublicCoop) {
    val stores = LocalStores.current
    val account = stores.account
    var name by remember(account.session) { mutableStateOf(account.displayName.orEmpty().take(80)) }
    var requestId by remember { mutableStateOf(UUID.randomUUID().toString()) }
    var joined by remember(account.session) { mutableStateOf<Boolean?>(null) }
    var busy by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }
    val open = coop.joinPolicy == "open"
    LaunchedEffect(account.displayName) { if (name.isEmpty()) name = account.displayName.orEmpty().take(80) }
    Block("Join ${coop.name}") {
        if (joined == true || (joined == null && account.workspaces.any { it.id == coop.id })) {
            Notice(if (joined == true) "You’re in. Welcome!" else "You are in this co-op, or waiting for a steward.")
            Action("Open Home") { stores.navigator.go(Tab.Home) }
        } else if (joined == false) Notice("Request sent. A steward will answer.")
        else if (account.connected) {
            Field(name, { name = it }, "The name your neighbors will see", !busy, maximum = 80)
            Primary(if (open) "Join now" else "Ask to join", !busy && name.trim().isWithin(80)) {
                stores.launch {
                    busy = true; message = null
                    try { joined = account.socialClient().join(coop.id, name, requestId); account.refresh() }
                    catch (error: VergeException) { message = error.message; if (refused(error)) requestId = UUID.randomUUID().toString() }
                    finally { busy = false }
                }
            }
            Note((if (open) "You can join straight away." else "A steward approves each request.") + " Joining is free and commits you to nothing.")
        } else {
            Body("Sign in first, then come back here to join. Joining is free and commits you to nothing.")
            Primary("Sign in or create an account") { stores.navigator.go(Tab.Coops) }
        }
        message?.let { Problem(it) }
    }
}
