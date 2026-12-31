package org.vergecommon.app

import java.io.File
import java.io.IOException
import java.net.InetAddress
import java.net.ServerSocket
import java.time.Instant
import java.time.ZoneId
import kotlin.concurrent.thread
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.double
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.After
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.vergecommon.app.core.*

private class Received(val target: String, val headers: Map<String, String>, val body: String)
private const val TOKEN = "test-device-token-not-a-real-secret"
private const val OWNER = "owner-a"
private val fixtures = generateSequence(File("").absoluteFile) { it.parentFile }.map { File(it, "ios/CoreTests/Fixtures") }.first { it.isDirectory }

class CoreTest {
    @get:Rule val folder = TemporaryFolder()
    private val service = Service("https://vergecommon.com")
    private var server: ServerSocket? = null
    @After fun stop() { server?.close() }

    private inline fun <reified T : Throwable> refuses(work: () -> Unit): T {
        try { work() } catch (error: Throwable) { if (error is T) return error; throw error }
        throw AssertionError("expected ${T::class.simpleName}")
    }
    /** A one-request-at-a-time loopback server; Android's compile classpath has no built-in one. */
    private fun serve(handler: (Received) -> Triple<Int, String, String>): Service {
        val socket = ServerSocket(0, 50, InetAddress.getByName("127.0.0.1")).also { server = it }
        thread(isDaemon = true) {
            while (!socket.isClosed) try {
                socket.accept().use { client ->
                    val input = client.getInputStream()
                    fun line() = buildString { while (true) { val next = input.read(); if (next < 0 || next == '\n'.code) break; if (next != '\r'.code) append(next.toChar()) } }
                    val target = line().split(' ')[1]
                    val headers = generateSequence { line().ifEmpty { null } }.associate { it.substringBefore(':').lowercase() to it.substringAfter(':').trim() }
                    val body = input.readNBytes(headers["content-length"]?.toInt() ?: 0).decodeToString()
                    val (status, type, text) = handler(Received(target, headers, body))
                    val bytes = text.encodeToByteArray()
                    client.getOutputStream().write("HTTP/1.1 $status X\r\nContent-Type: $type\r\nLocation: /elsewhere\r\nContent-Length: ${bytes.size}\r\nConnection: close\r\n\r\n".encodeToByteArray() + bytes)
                }
            } catch (_: IOException) { }
        }
        return Service("http://127.0.0.1:${socket.localPort}")
    }
    private fun json(status: Int, body: String) = HttpResult(status, "application/json", body.encodeToByteArray())

    private val detail = """{"state":{"id":"coop-a","name":"Test co-op","summary":"Synthetic","visibility":"private","unknownFutureField":{"a":1},
        "projects":[{"id":"project-a","name":"Restoration","summary":"Test","status":"active"},{"id":"project-x","name":"Old","summary":"","status":"cancelled"}],
        "updates":[{"id":"seen","text":"Visible","author":"Alex","createdAt":1,"hidden":false},{"id":"blocked","text":"b","author":"Blair","createdAt":3,"hidden":false,"blocked":true},{"id":"hidden","text":"h","author":"Alex","createdAt":2,"hidden":true}],
        "comments":[{"id":"c2","updateId":"seen","text":"second","author":"Alex","createdAt":5,"hidden":false},{"id":"c1","updateId":"seen","text":"first","author":"Alex","createdAt":5,"hidden":false},{"id":"c3","updateId":"hidden","text":"x","author":"Alex","createdAt":1,"hidden":false}],
        "members":[{"id":"me","name":"You","status":"active","isYou":true},{"id":"alex","name":"Alex","status":"active","isYou":false},{"id":"blair","name":"Blair","status":"active","isYou":false},{"id":"new","name":"New","status":"pending","isYou":false}],
        "blocks":[{"memberId":"blair","name":"Blair"}],"tasks":[],
        "parcels":[{"id":"parcel-a","name":"North","boundaries":[{"id":"boundary-a","status":"reviewed"}]},{"id":"parcel-b","name":"South","boundaries":[{"id":"b1","status":"reviewed"},{"id":"b2","status":"submitted"}]}],
        "observations":[]},"version":3,"role":"member"}"""
    private val workspace = vergeJson.decodeFromString<WorkspaceView>(detail)
    private fun draft(place: String = "Creek", id: String = FieldDraft.newId()) = FieldDraft(id, place, "2026-05-01", "Walk", "Clear water", "", "America/New_York")

    // --- Journal: a failed or damaged save never loses notes -------------------------------

    @Test fun journalSurvivesReopenAndFailedWrites() {
        val file = File(folder.root, "journal.json")
        val first = draft()
        val journal = JournalRepository(file)
        journal.save(first); journal.save(first.copy(place = "Creek bend"))
        assertEquals(listOf("Creek bend"), JournalRepository(file).drafts.map { it.place })
        val before = file.readBytes()
        val failing = JournalRepository(file) { _, _ -> throw IOException("full") }
        refuses<DraftException> { failing.save(draft("Other")) }
        refuses<DraftException> { failing.removeAll() }
        assertEquals(1, failing.drafts.size)
        assertArrayEquals(before, file.readBytes())
        file.writeText("{broken"); refuses<DraftException> { JournalRepository(file) }
        assertEquals("{broken", file.readText())
    }
    @Test fun importAddsSkipsAndRejectsAsAWhole() {
        val journal = JournalRepository(File(folder.root, "journal.json"))
        val kept = draft(); journal.save(kept)
        assertEquals(1, journal.merge(listOf(kept, draft("New"))))
        assertEquals(0, journal.merge(listOf(kept)))
        refuses<DraftException> { journal.merge(listOf(draft("Another"), kept.copy(place = "Changed"))) }
        assertEquals(2, journal.drafts.size)
        assertEquals(journal.drafts, JournalRepository.decode(journal.backup()))
    }
    @Test fun draftsAreChecked() {
        draft().copy(reference = "https://example.org/a").validated()
        for (bad in listOf(draft(" "), draft().copy(date = "2026-02-30"), draft().copy(date = "1/2/2026"), draft().copy(timeZone = "Mars/Base"), draft().copy(reference = "http://example.org"),
            draft().copy(reference = "https://user:pass@example.org"), draft().copy(finding = "a".repeat(2001)), draft("a".repeat(201)))) refuses<DraftException> { bad.validated() }
        assertEquals("2026-05-02", FieldDraft.today(Instant.parse("2026-05-01T16:00:00Z"), ZoneId.of("Asia/Tokyo")))
    }

    // --- The two apps agree -----------------------------------------------------------------

    @Test fun iphoneJournalOpensHereAndMakesTheSameRequest() {
        val shared = vergeJson.parseToJsonElement(File(fixtures, "field-request.json").readText()).jsonObject
        val drafts = JournalRepository.decode(shared["journal"]!!.jsonPrimitive.content.encodeToByteArray())
        val ids = drafts.map { WorkspaceCommand.observation(it, workspace, workspace.state.parcels[0]).requestId }
        assertEquals(shared["requestIds"]!!.jsonArray.map { it.jsonPrimitive.content }, ids)
    }
    @Test fun sharedCommunityFixtureDecodes() {
        val page = CommunityClient.decode(json(200, File(fixtures, "community.json").readText()))
        assertEquals("fixture-coop", page.coops.single().id)
        assertEquals("Fixture field visit 🌱", page.coops.single().updates.single().text)
    }

    // --- Commands ---------------------------------------------------------------------------

    @Test fun observationIdentityFollowsTheNoteAndBoundary() {
        val parcel = workspace.state.parcels[0]
        val note = draft()
        val one = WorkspaceCommand.observation(note, workspace, parcel)
        assertEquals(one, WorkspaceCommand.observation(note, workspace.copy(version = 3), parcel))
        assertNotEquals(one.requestId, WorkspaceCommand.observation(note.copy(finding = "Muddy"), workspace, parcel).requestId)
        assertNotEquals(one.requestId, WorkspaceCommand.observation(note, workspace, parcel.copy(boundaries = listOf(ParcelBoundary("next", "reviewed")))).requestId)
        assertEquals(JsonPrimitive(Instant.parse("2026-05-01T04:00:00Z").toEpochMilli()), one.payload["observedAt"])
        assertTrue(isUuid(one.requestId))
        refuses<WorkspaceException> { WorkspaceCommand.observation(note, workspace, workspace.state.parcels[1]) }
        refuses<WorkspaceException> { WorkspaceCommand.observation(note.copy(date = "2999-01-01"), workspace, parcel) }
    }
    @Test fun hiddenAndBlockedContentStaysOut() {
        assertEquals(listOf("seen"), workspace.state.visibleUpdates.map { it.id })
        assertEquals(listOf("c1", "c2"), workspace.state.visibleComments("seen").map { it.id })
        assertTrue(workspace.state.visibleComments("hidden").isEmpty())
        assertEquals(listOf("alex"), workspace.state.blockableMembers.map { it.id })
        for (bad in listOf("me", "new", "unknown")) refuses<WorkspaceException> { WorkspaceCommand.memberBlock(bad, true, workspace) }
        assertEquals("unblock_member", WorkspaceCommand.memberBlock("blair", false, workspace).op)
        refuses<WorkspaceException> { WorkspaceCommand.reportUpdate("blocked", "Concern", workspace) }
        refuses<WorkspaceException> { WorkspaceCommand.reportComment("c3", "Concern", workspace) }
        refuses<WorkspaceException> { WorkspaceCommand.reply("seen", " ", workspace) }
        refuses<WorkspaceException> { WorkspaceCommand.reply("seen", "Hi", workspace.copy(state = workspace.state.copy(visibility = "archived"))) }
    }

    // --- Network ----------------------------------------------------------------------------

    @Test fun credentialsGoOnlyToTheServiceAndNeverFollowARedirect() = runBlocking {
        val seen = mutableListOf<String>()
        val local = serve { seen += "${it.target} ${it.headers["authorization"]} ${it.headers["origin"]} ${it.headers["cookie"]}"; Triple(302, "text/html", "") }
        val error = try { WorkspaceClient(local, TOKEN).detail("coop a&b"); null } catch (error: WorkspaceException) { error }
        assertEquals(WorkspaceException.Kind.Unauthorized, error?.kind)
        assertEquals(listOf("/api/workspaces?id=coop%20a%26b Bearer $TOKEN ${local.origin} null"), seen)
    }
    @Test fun aRetrySendsTheSameBytes() = runBlocking {
        val bodies = mutableListOf<String>()
        val local = serve { bodies += it.body; if (bodies.size == 1) Triple(502, "text/html", "bad") else Triple(200, "application/json", detail) }
        val client = WorkspaceClient(local, TOKEN)
        val command = WorkspaceCommand.postUpdate("project-a", "Field visit", workspace)
        val error = try { client.submit(command); null } catch (error: WorkspaceException) { error }
        assertEquals(WorkspaceException.Kind.Unavailable, error?.kind)
        assertEquals(3, client.submit(command).version)
        assertEquals(bodies[0], bodies[1])
    }
    @Test fun responsesAreBoundedAndTyped() {
        fun kind(result: HttpResult) = refuses<WorkspaceException> { WorkspaceClient.check(result) }.kind
        assertEquals(WorkspaceException.Kind.Denied, kind(json(403, "{}")))
        assertEquals(WorkspaceException.Kind.Conflict, kind(json(409, "{}")))
        assertEquals(WorkspaceException.Kind.Inactive, kind(json(200, """{"membershipStatus":"pending"}""")))
        assertEquals(WorkspaceException.Kind.Rejected, kind(json(400, """{"error":"No"}""")))
        assertEquals(WorkspaceException.Kind.Invalid, kind(HttpResult(200, "text/html", "<p>".encodeToByteArray())))
        val local = serve { Triple(200, "application/json", "a".repeat(5000)) }
        refuses<OversizedResponse> { runBlocking { Http.send(HttpRequest(local.page("x")), 4000) } }
    }
    @Test fun directoryCursorMustAdvance() {
        val coop = CommunityClient.decode(json(200, File(fixtures, "community.json").readText())).coops.single()
        val start = CommunityResults().append(CommunityPage(listOf(coop), 100, "b"))
        assertEquals(1, start.append(CommunityPage(listOf(coop), 100, "a")).coops.size)
        refuses<CommunityException> { start.append(CommunityPage(emptyList(), 100, "b")) }
        refuses<CommunityException> { start.append(CommunityPage(emptyList(), 101, "a")) }
        assertEquals("https://vergecommon.com/api/network?limit=20&q=a%26b%20c", CommunityClient(service).request(" a&b c ").url)
        refuses<CommunityException> { CommunityClient(service).request("a\nb") }
    }
    @Test fun accountRequestsAreChecked() {
        val client = AccountClient(service)
        val register = client.request(AccountAction.Register, " Alex_1 ", "Alex", "a long password")
        assertEquals("""{"username":"alex_1","password":"a long password","displayName":"Alex","acceptTerms":"yes"}""", register.body!!.decodeToString())
        assertNull(register.headers["Authorization"])
        refuses<AccountException> { client.request(AccountAction.Login, "a", password = "a long password") }
        refuses<AccountException> { client.request(AccountAction.Login, "alex", password = "short") }
        refuses<AccountException> { client.request(AccountAction.Delete, password = "a long password", token = TOKEN, confirmation = "delete") }
        assertEquals("Bearer $TOKEN", client.request(AccountAction.Logout, token = TOKEN).headers["Authorization"])
        refuses<AccountException> { DeviceCredential.validate("has a space in the middle of it") }
        assertEquals("Wrong", refuses<AccountException> { AccountClient.decode<AccountCompletion>(json(401, """{"error":"Wrong"}""")) }.message)
    }

    @Test fun googleAndAppleSignInSendOnlyADigestAndAcceptOnlyTheirOwnAnswer() {
        val signIn = SocialSignIn(SocialProvider.Google)
        assertEquals("https://vergecommon.com/auth/social/app/google?challenge=${SocialSignIn.challenge(signIn.verifier)}&state=${signIn.state}", signIn.page(service))
        assertTrue(SocialSignIn(SocialProvider.Apple, deleting = true).page(service).endsWith("&purpose=delete"))
        // The worked example in RFC 7636, so the app and the website agree.
        assertEquals("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM", SocialSignIn.challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"))
        val code = "c".repeat(43); val base = "org.vergecommon.app:/signed-in"
        assertEquals(code, signIn.code("$base?code=$code&state=${signIn.state}"))
        assertNull(signIn.code("$base?error=cancelled&state=${signIn.state}"))
        for (address in listOf("$base?code=$code&state=other", "$base?code=$code", "$base?code=short&state=${signIn.state}", "$base?code=$code&code=$code&state=${signIn.state}", "https://vergecommon.com/?code=$code&state=${signIn.state}", "not an address"))
            refuses<AccountException> { signIn.code(address) }
        val restored = SocialSignIn.restore(signIn.saved())!!
        assertEquals(code, restored.code("$base?code=$code&state=${signIn.state}")); assertEquals(signIn.verifier, restored.verifier)
        assertNull(SocialSignIn.restore(null)); assertNull(SocialSignIn.restore("damaged"))
    }
    @Test fun aOneTimeCodeSignsInOrDeletesWithoutAPassword() {
        val client = AccountClient(service)
        val signIn = client.request(AccountAction.Social, code = "one", verifier = "two")
        assertEquals("https://vergecommon.com/auth/native/social", signIn.url)
        assertEquals("{\"code\":\"one\",\"verifier\":\"two\"}", signIn.body!!.decodeToString()); assertNull(signIn.headers["Authorization"])
        refuses<AccountException> { client.request(AccountAction.Social, password = "a long password") }
        val delete = client.request(AccountAction.Delete, token = TOKEN, confirmation = "DELETE", code = "one", verifier = "two")
        assertEquals("{\"code\":\"one\",\"verifier\":\"two\",\"confirmation\":\"DELETE\"}", delete.body!!.decodeToString())
        refuses<AccountException> { client.request(AccountAction.Delete, token = TOKEN, confirmation = "delete", code = "one", verifier = "two") }
    }

    // --- Safety reports ---------------------------------------------------------------------

    @Test fun reportsAreAnonymousAndKeepTheirReceipt() {
        val report = ReportDraft.create(ReportKind.Update, "coop-a", "update-a", "abuse", "A concern that is long enough")
        val request = ReportClient(service).request(report)
        assertNull(request.headers["Authorization"])
        val body = vergeJson.parseToJsonElement(request.body!!.decodeToString()).jsonObject
        assertEquals("update", body["kind"]!!.jsonPrimitive.content)
        assertEquals(setOf("requestId", "receipt", "kind", "coopId", "targetId", "category", "reason"), body.keys)
        refuses<SafetyException> { ReportDraft.create(ReportKind.Update, "coop-a", null, "abuse", "A concern that is long enough") }
        refuses<SafetyException> { ReportDraft.create(ReportKind.General, null, null, "abuse", "too short") }
        val file = File(folder.root, "receipts.json")
        ReceiptRepository(file).apply { save(report); save(report) }
        assertEquals(listOf(report.requestId), ReceiptRepository(file).receipts.map { it.id })
        assertFalse(file.readText().contains("long enough"))
    }

    // --- Replies: saved before sending, never doubled ----------------------------------------

    @Test fun replyKeepsItsIdentityUntilTheOutcomeIsKnown() {
        val file = File(folder.root, "replies.json")
        val reply = QueuedReply.prepare(OWNER, "seen", " Hello ", workspace)
        ReplyQueueRepository(file).apply { save(reply, OWNER); begin(reply.id, OWNER) }
        val reopened = ReplyQueueRepository(file)
        val again = reopened.begin(reply.id, OWNER)
        assertEquals(reply.requestId, again.command().requestId)
        // A refused retry does not clear an earlier uncertain attempt.
        assertEquals(ReplyPhase.Submitting, reopened.rejectSubmission(reply.id, OWNER, earlierOutcomeUncertain = true).phase)
        refuses<ReplyQueueException> { reopened.replaceRejected(reply.id, OWNER, "New", workspace) }
        refuses<ReplyQueueException> { reopened.save(QueuedReply.prepare(OWNER, "seen", "Second", workspace), OWNER) }
        refuses<ReplyQueueException> { reopened.item(reply.id, "someone-else") }
        assertTrue(reopened.replies("someone-else").isEmpty())
        reopened.requireReview(reply.id, OWNER)
        val revised = reopened.review(reply.id, OWNER, workspace.copy(version = 9))
        assertEquals(9 to reply.requestId, revised.version to revised.requestId)
        reopened.begin(reply.id, OWNER); reopened.complete(reply.id, OWNER)
        assertFalse(file.readText().contains("Hello"))
    }
    @Test fun aFailedReplySaveStopsTheQueue() {
        val file = File(folder.root, "replies.json")
        var fail = false
        val queue = ReplyQueueRepository(file) { data, target -> DiskFiles.atomicWrite(data, target); if (fail) throw IOException("after rename") }
        val reply = QueuedReply.prepare(OWNER, "seen", "Hello", workspace)
        queue.save(reply, OWNER); fail = true
        refuses<ReplyQueueException> { queue.begin(reply.id, OWNER) }
        assertEquals(ReplyQueueException.Kind.ReloadRequired, refuses<ReplyQueueException> { queue.replies(OWNER) }.kind)
        assertEquals(ReplyPhase.Submitting, ReplyQueueRepository(file).item(reply.id, OWNER).phase)
    }

    // --- Evidence ---------------------------------------------------------------------------

    private fun evidence(bytes: ByteArray = "Field notes".encodeToByteArray()) =
        EvidenceItem.prepare(OWNER, workspace, workspace.state.projects[0], "Title", "Method", "May", "Notes", PreparedFile(bytes, "field-evidence.txt", "text/plain")) to bytes

    @Test fun evidenceRunsFromSaveToReceipt() {
        val directory = folder.newFolder("evidence")
        val (item, bytes) = evidence()
        EvidenceQueueRepository(directory).apply { add(item, bytes); beginUpload(item.id, OWNER) }
        val queue = EvidenceQueueRepository(directory)
        assertArrayEquals(bytes, queue.bytes(item.id, OWNER))
        refuses<EvidenceQueueException> { queue.remove(item.id, OWNER) }
        refuses<EvidenceQueueException> { queue.uploaded(item.id, OWNER, EvidenceAsset(item.id, item.filename, "0".repeat(64))) }
        queue.uploaded(item.id, OWNER, EvidenceAsset(item.id, item.filename, item.sha256))
        val sent = queue.beginSubmission(item.id, OWNER)
        assertEquals(item.requestId, sent.command().requestId)
        assertEquals(EvidencePhase.Submitting, queue.submissionRejected(item.id, OWNER, true).phase)
        refuses<EvidenceQueueException> { queue.requestCancel(item.id, OWNER) }
        queue.complete(item.id, OWNER)
        assertEquals(listOf("queue.json"), directory.list()!!.toList())
        assertEquals(EvidencePhase.Complete, EvidenceQueueRepository(directory).item(item.id, OWNER).phase)
    }
    @Test fun changedOrMissingEvidenceIsNeverSent() {
        val directory = folder.newFolder("evidence")
        val (item, bytes) = evidence()
        val queue = EvidenceQueueRepository(directory).apply { add(item, bytes) }
        refuses<EvidenceQueueException> { queue.bytes(item.id, "someone-else") }
        File(directory, "${item.id}.bin").writeText("Field nOtes")
        refuses<EvidenceQueueException> { queue.bytes(item.id, OWNER) }
        File(directory, "${item.id}.bin").delete()
        refuses<EvidenceQueueException> { EvidenceQueueRepository(directory) }
        assertTrue(File(directory, "queue.json").readText().contains(item.id))
    }
    @Test fun aCrashBetweenFileAndQueueLeavesNothingBehind() {
        val directory = folder.newFolder("evidence")
        File(directory, "orphan.bin").writeText("x")
        val (item, bytes) = evidence()
        val failing = EvidenceQueueRepository(directory) { _, _ -> throw IOException("full") }
        assertEquals(EvidenceQueueException.Kind.ReloadRequired, refuses<EvidenceQueueException> { failing.add(item, bytes) }.kind)
        assertTrue(EvidenceQueueRepository(directory).items.isEmpty())
        assertTrue(directory.listFiles { file -> file.name.endsWith(".bin") }!!.isEmpty())
    }
    @Test fun evidenceLimitsHold() {
        refuses<EvidenceQueueException> { evidence(ByteArray(EvidenceItem.MAXIMUM_BYTES + 1)) }
        refuses<EvidenceQueueException> { EvidenceItem.prepare(OWNER, workspace, workspace.state.projects[1], "T", "M", "P", "N", PreparedFile(byteArrayOf(1), "a.txt", "text/plain")) }
        val queue = EvidenceQueueRepository(folder.newFolder("evidence"))
        repeat(10) { evidence().let { (item, bytes) -> queue.add(item, bytes) } }
        assertEquals(EvidenceQueueException.Kind.Capacity, refuses<EvidenceQueueException> { evidence().let { (item, bytes) -> queue.add(item, bytes) } }.kind)
        assertEquals(10, queue.items.size)
    }
    @Test fun uploadIsAnExactMultipartRequest() {
        val (item, bytes) = evidence()
        val request = EvidenceClient(service, TOKEN).uploadRequest(item, bytes)
        assertEquals("https://vergecommon.com/api/files?workspace=coop-a&uploadId=${item.uploadId}", request.url)
        assertEquals("--VergeCommon-${item.uploadId}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"field-evidence.txt\"\r\nContent-Type: text/plain\r\n\r\nField notes\r\n--VergeCommon-${item.uploadId}--\r\n", request.body!!.decodeToString())
        assertArrayEquals(request.body, EvidenceClient(service, TOKEN).uploadRequest(item, bytes).body)
    }

    // --- The co-op map: the same drawing as the website and the iPhone app ----------------------

    private fun coopState(case: JsonObject) = vergeJson.decodeFromJsonElement<MemberWorkspace>(JsonObject(mapOf(
        "id" to JsonPrimitive("c"), "name" to JsonPrimitive("n"), "summary" to JsonPrimitive("s"), "visibility" to JsonPrimitive("public"),
        "updates" to JsonArray(emptyList()), "tasks" to JsonArray(emptyList()), "observations" to JsonArray(emptyList()),
    ) + case.getValue("state").jsonObject))
    @Test fun coopMapMatchesTheWebsite() {
        val cases = vergeJson.parseToJsonElement(File(fixtures, "coop-map.json").readText()).jsonArray.map { it.jsonObject }
        assertTrue(cases.size >= 8)
        fun same(name: String, expected: JsonElement, p: CoopMap.Point) = expected.jsonArray.map { it.jsonPrimitive.double }.let { assertEquals(name, it[0], p.x, 0.06); assertEquals(name, it[1], p.y, 0.06) }
        for (case in cases) {
            val name = case.getValue("name").jsonPrimitive.content
            val map = CoopMap.of(coopState(case))
            if (case["expected"] is JsonNull) { assertNull(name, map); continue }
            val expected = case.getValue("expected").jsonObject
            assertEquals(name, expected.getValue("label").jsonPrimitive.content, map!!.label)
            val pieces = expected.getValue("pieces").jsonArray.map { it.jsonObject }
            assertEquals(name, pieces.map { it.getValue("who").jsonPrimitive.content to it.getValue("name").jsonPrimitive.content }, map.pieces.map { it.who.name.lowercase() to it.name })
            pieces.zip(map.pieces).forEach { (e, p) -> e.getValue("points").jsonArray.also { assertEquals(it.size, p.points.size) }.zip(p.points).forEach { (a, b) -> same(name, a, b) } }
            val meets = expected.getValue("meets").jsonArray
            assertEquals(name, meets.size, map.meets.size); meets.zip(map.meets).forEach { (a, b) -> same(name, a, b) }
            val network = expected.getValue("network").jsonArray
            assertEquals(name, network.size, map.network.size)
            network.zip(map.network).forEach { (ring, drawn) -> ring.jsonArray.zip(drawn).forEach { (a, b) -> same(name, a, b) } }
            assertEquals(name, expected.getValue("scale").jsonObject.getValue("words").jsonPrimitive.content, map.scaleWords)
            assertEquals(name, expected.getValue("scale").jsonObject.getValue("px").jsonPrimitive.double, map.scalePx, 0.06)
        }
    }
    @Test fun anUpdateCanBeForTheWholeCoop() {
        assertEquals("", WorkspaceCommand.postUpdate("", "Hello", workspace).payload.getValue("projectId").content)
        refuses<WorkspaceException> { WorkspaceCommand.postUpdate("nowhere", "Hello", workspace) }
    }
    @Test fun aNewNoteSaysWhatItLacks() {
        val draft = FieldDraft("a", " ", "2026-12-25", "", "Seep")
        assertEquals("Not saved yet. Still needed: the place name, how you checked.", draft.missing)
        assertNull(draft.copy(place = "Lower crossing", method = "Walked").missing)
    }
    @Test fun aRefreshThatFailsLeavesNothingInDoubt() {
        assertFalse(WorkspaceException.readMessage(WorkspaceException.unavailable()).orEmpty().contains("may have arrived"))
        assertTrue(WorkspaceException.rejected("No").isDefiniteRefusal); assertFalse(WorkspaceException.unavailable().isDefiniteRefusal)
    }
    @Test fun theRecoveryCodeIsShownInGroupsAndEnteredWithOrWithoutThem() {
        val session = AccountSession(AccountUser("u", "alex", "Alex"), TOKEN, 0.0, "abcd-fghIJ")
        assertEquals("abcd -fgh IJ", session.readableRecoveryCode)
        val sent = AccountClient(service).request(AccountAction.Recover, "alex", password = "a long password", recoveryCode = " abcd efgh ijkl mnop qrst ")
        assertTrue(sent.body!!.decodeToString().contains("\"abcdefghijklmnopqrst\""))
    }
    private val guide = SeasonGuide.read(java.io.File("../../content/season-activities.json").readBytes())
    private fun noon(day: String) = java.time.Instant.parse("${day}T12:00:00Z")
    @Test fun seasonsFollowTheHemisphere() {
        assertEquals(Season.Winter, guide.season("US", noon("2026-12-25"))); assertEquals(Season.Summer, guide.season("NZ", noon("2026-12-25")))
        assertEquals(Season.Spring, guide.season("", noon("2026-03-15"))); assertEquals(Season.Spring, guide.season("ZA", noon("2026-10-15")))
    }
    @Test fun theSuggestionLastsAWeek() {
        assertEquals(guide.pick(Season.Winter, noon("2026-12-25")).id, guide.pick(Season.Winter, noon("2026-12-26")).id)
        assertNotEquals(guide.pick(Season.Winter, noon("2026-12-25")).id, guide.pick(Season.Winter, noon("2027-01-01")).id)
    }
    @Test fun aStartedNoteLeavesTheFindingToThePerson() = guide.activities.forEach {
        val note = it.note(); assertEquals("", note.finding); assertEquals("", note.place)
        note.copy(place = "Back field", finding = "Two").validated(); assertTrue(it.opening(Season.Winter).isWithin(2000))
    }

    // --- Home, thanks and photos on posts (docs/SOCIAL_CORE.md). The page comes from the server's own test. ---

    private val home get() = vergeJson.decodeFromString<HomeFeed>(File(fixtures, "home-feed.json").readText())
    private val social = SocialClient(service, TOKEN)
    private fun HttpRequest.text() = body!!.decodeToString()

    @Test fun readsTheServersHomePage() {
        val feed = home
        assertEquals(listOf("Example Woods"), feed.active.map { it.name }); assertEquals(listOf("Waiting Woods"), feed.waiting.map { it.name })
        assertEquals(listOf("Woods walk"), feed.coming.map { it.title }); assertEquals(listOf("Cy"), feed.items.filter { it.kind == "joined" }.map { it.author })
        val post = feed.items.first { it.photo != null }
        assertEquals("A small pool", post.photo?.alt); assertEquals(1, post.thanks); assertTrue(post.thanked); assertEquals("We have one too", post.latest.single().text); assertTrue(post.latest.single().isYou)
        assertEquals(feed.items.size, feed.adding(feed).items.size); assertNotNull(feed.step)
        assertTrue(social.feedRequest(feed.next).url.endsWith("/api/feed?before=${feed.next!!.before}&beforeId=${feed.next!!.beforeId}"))
    }
    @Test fun aHomePostKeepsItsIdentity() {
        val coop = home.open.first()
        val photo = PreparedFile(byteArrayOf(1, 2, 3), "photo.jpg", "image/jpeg")
        val attempt = PostAttempt(coop, "  A pool  ", everyone = true, photo, " Pool ")
        assertEquals("only a steward may post for everyone", "members", attempt.visibility)
        val command = attempt.command("file")
        assertEquals(setOf("text", "visibility", "assetId", "alt"), command.payload.keys); assertEquals("A pool", command.payload["text"]?.content); assertEquals("Pool", command.payload["alt"]?.content)
        assertEquals(command.requestId, attempt.command("file").requestId); assertFalse("assetId" in attempt.command(null).payload)
        val upload = social.uploadRequest(photo, coop.id, attempt.uploadId)
        assertTrue(upload.url.endsWith("&for=post")); assertTrue(upload.text().contains("filename=\"photo.jpg\""))
        for (wrong in listOf("", "   ", "a".repeat(2001))) refuses<WorkspaceException> { PostAttempt(coop, wrong) }
        refuses<WorkspaceException> { PostAttempt(coop, "x", alt = "a".repeat(201)) }
        refuses<EvidenceQueueException> { social.uploadRequest(PreparedFile(ByteArray(SocialClient.MAXIMUM_PHOTO_BYTES + 1), "photo.jpg", "image/jpeg"), coop.id, attempt.uploadId) }
    }
    @Test fun thanksAndJoiningSayExactlyWhatWasChosen() {
        val post = home.items.first { it.photo != null }
        assertEquals("{\"id\":\"${post.coopId}\",\"thanked\":false,\"updateId\":\"${post.id}\"}", social.thanksRequest(post, false).text())
        assertTrue(social.joinRequest(post.coopId, "Rowan", "r").text().contains("\"op\":\"request_membership\""))
        assertEquals("1 neighbor said thanks", ThanksCount(1, false).words); assertEquals("3 neighbors said thanks", ThanksCount(3, true).words)
    }
    @Test fun aPublicPhotoSendsNoSignIn() { assertFalse("Authorization" in SocialClient(service, null).photoRequest("a", "b").headers); assertTrue("Authorization" in social.photoRequest("a", "b").headers) }

    // --- The land map (docs/LAND_MAP.md). The answers come from the server's own tests. ---

    @Serializable private class WalkedOutline(val corners: List<LandPoint>, val problem: String, val squareMetres: Double? = null, val size: String? = null)
    @Serializable private class Walked(val fixes: List<LandWalk.Fix>, val kept: Int, val metres: Double, val corners: List<LandPoint>, val line: List<LandPoint>, val outlines: List<WalkedOutline>)
    private val landContent by lazy { LandMapContent.read(File(fixtures, "../../../content/land-map.json").readBytes()) }
    private val square = LandOutline(listOf(LandPoint(-72.8, 44.2), LandPoint(-72.79, 44.2), LandPoint(-72.79, 44.21), LandPoint(-72.8, 44.21)))

    @Test fun readsTheServersLandMap() {
        val map = vergeJson.decodeFromString<LandMapAnswer>(File(fixtures, "land-map.json").readText())
        assertEquals(listOf("mine", "shown"), map.land.map { it.who }); assertEquals(1, map.corridor.size); assertNull(map.hiddenWords)
        assertEquals("North lot", map.land[0].title); assertTrue("Only you and the stewards see it" in map.land[0].about)
        assertEquals("Woods", map.land[1].title); assertTrue("with their agreement" in map.land[1].about)
    }
    @Test fun aWalkGivesTheWebsitesOutline() {
        val sample = vergeJson.decodeFromString<Walked>(File(fixtures, "land-walk.json").readText())
        val walk = sample.fixes.fold(LandWalk(landContent.walk)) { walk, fix -> walk.with(fix) }
        assertEquals(sample.kept, walk.path.size); assertEquals(sample.metres, Math.round(walk.metres).toDouble(), 0.0); assertEquals(sample.corners, walk.corners); assertEquals(sample.line, LandWalk(landContent.walk, walk.path.take(60)).line)
        for (known in sample.outlines) {
            val outline = LandOutline(known.corners)
            assertEquals(mapOf("few" to LandOutline.Verdict.Few, "big" to LandOutline.Verdict.Big, "crossed" to LandOutline.Verdict.Crossed, "" to LandOutline.Verdict.Ready)[known.problem], outline.verdict)
            known.squareMetres?.let { assertEquals(it, Math.round(outline.squareMetres).toDouble(), 0.0); assertEquals(known.size, LandOutline.size(outline.squareMetres, LandOutline.middle(known.corners))) }
        }
    }
    @Test fun drawingByTapping() {
        val moved = square.copy(chosen = 1).tap(LandPoint(-72.785, 44.2))
        assertEquals(4, moved.corners.size); assertEquals(-72.785, moved.corners[1].lon, 0.0); assertNull(moved.chosen)
        val fewer = moved.copy(chosen = 0).removeChosen(); assertEquals(3, fewer.corners.size)
        assertEquals(LandOutline.Verdict.Few, fewer.undo().verdict); assertTrue(LandOutline().undo().removeChosen().ring.isEmpty())
    }
    @Test fun savingLandKeepsItsIdentityAndAssumesNothing() {
        refuses<WorkspaceException> { LandAttempt("Back woods", "woods", null, square, false, false) }
        refuses<WorkspaceException> { LandAttempt(" ", "woods", null, square, true, false) }
        refuses<WorkspaceException> { LandAttempt("Back woods", "", null, square, true, false) }
        refuses<WorkspaceException> { LandAttempt("Back woods", "woods", null, LandOutline(), true, false) }
        val attempt = LandAttempt(" Back woods ", "woods", null, square, true, false, "en-US"); val client = SocialClient(service, TOKEN)
        assertArrayEquals(client.landRequest(attempt).body, client.landRequest(attempt).body)
        val body = vergeJson.parseToJsonElement(attempt.body().decodeToString()).jsonObject
        assertEquals("Back woods", body.getValue("name").jsonPrimitive.content); assertNull(body["coopId"]); assertEquals("false", body.getValue("outside").jsonPrimitive.content)
        assertEquals(5, body.getValue("geometry").jsonObject.getValue("coordinates").jsonArray[0].jsonArray.size)
    }

    // --- Marks made with no signal. The rules are the iPhone's (ios/CoreTests/FieldBookTests.swift). ---

    @Serializable private class SharedArea(val box: List<Double>, val photo: Boolean, val tiles: Int, val allowed: Boolean)
    @Serializable private class SharedMarks(val marks: List<FieldMark>, val results: List<MarkResults.One>, val areas: List<SharedArea>)
    private val shared by lazy { vergeJson.decodeFromString<SharedMarks>(File(fixtures, "land-marks.json").readText()) }
    private val tree = FieldMark(kind = FieldMark.Kind.Tree, points = listOf(LandPoint(-72.8, 44.2)), name = " Old maple ", trunkCm = 81.26, markedAt = 1)
    private fun answer(id: String, version: Int) = listOf(MarkResults.One(id, "saved", version))

    @Test fun readsTheServersMarksAndAreas() {
        assertEquals("Old maple", shared.marks[0].title); assertTrue("81.3 cm" in shared.marks[0].about); assertTrue("feet" in shared.marks[1].about)
        for (area in shared.areas) { val plan = OfflineArea(area.box[0], area.box[1], area.box[2], area.box[3], landContent.offline); assertEquals(area.tiles, plan.tiles); assertEquals(area.allowed, plan.allowed); assertEquals(area.photo, plan.photo) }
    }
    @Test fun aMarkIsCheckedBeforeItIsKept() {
        val book = FieldBook("ana").saving(tree); assertEquals("Old maple", book.entries[0].mark.name); assertEquals(81.3, book.entries[0].mark.trunkCm!!, 0.0)
        for (bad in listOf(tree.copy(points = emptyList()), tree.copy(trunkCm = -1.0), tree.copy(note = "x".repeat(1001)), tree.copy(kind = FieldMark.Kind.Line))) refuses<FieldBookException> { book.saving(bad) }
    }
    @Test fun anAnswerSettlesOnlyWhatWasSent() {
        var book = FieldBook("ana").saving(tree); val sent = book.changes; val id = tree.id
        book = book.saving(book.entries[0].mark.copy(note = "Changed while sending")).settled(sent, answer(id, 1))
        assertEquals(FieldBook.State.Waiting, book.entries[0].state); assertEquals(1, book.entries[0].mark.version)
        book = book.settled(book.changes, answer(id, 2)); assertEquals(0, book.unsent)
        book = book.removing(id); assertTrue(book.shown.isEmpty()); assertEquals(1, book.unsent)
        assertTrue(book.settled(book.changes, answer(id, 3)).entries.isEmpty())
    }
    @Test fun aRefreshKeepsWhatIsWaitingAndAConflictIsThePersonsChoice() {
        val wall = shared.marks[1]
        val book = FieldBook("ana").refreshed(shared.marks).saving(wall.copy(name = "My wall")).refreshed(shared.marks).let { it.settled(it.changes, shared.results) }
        assertEquals(2, book.entries.size); assertEquals(1, book.conflicts.size); assertTrue(book.changes.isEmpty())
        val other = book.usingOther(wall.id); assertEquals("Stone wall", other.entries.first { it.mark.id == wall.id }.mark.name); assertEquals(0, other.unsent)
        val mine = book.keepingMine(wall.id).changes.single(); assertEquals(3, mine.mark.version); assertEquals("My wall", mine.mark.name)
        val gone = FieldBook("ana").saving(tree.copy(id = shared.results[2].id)).let { it.settled(it.changes, shared.results) }.keepingMine(shared.results[2].id).changes.single()
        assertNotEquals(shared.results[2].id, gone.mark.id); assertEquals(0, gone.mark.version)
        val refused = FieldBook("ana").saving(tree.copy(id = shared.results[3].id)).let { it.settled(it.changes, shared.results) }
        assertTrue(refused.changes.isEmpty()); assertNotNull(refused.entries[0].problem); assertEquals(1, refused.retryingProblems().changes.size)
    }
    @Test fun theFieldBookOpensForItsOwnAccountOnly() {
        val directory = folder.newFolder(); val store = FieldBookFolder(directory)
        val book = store.open("ana").saving(tree).refreshed(shared.marks).copy(session = "s", map = vergeJson.decodeFromString(File(fixtures, "land-map.json").readText())); store.save(book)
        assertEquals(book, store.openSession("s")); assertNull(store.openSession("other")); assertTrue(store.open("ben").entries.isEmpty())
        store.closeOthers("s"); assertNotNull("the signed-in book stays", store.openSession("s")); store.closeOthers(null); assertNull(store.openSession("s")); assertEquals(listOf(FieldBook.State.Waiting), store.open("ana").entries.map { it.state })
        store.save(FieldBook("cy", "c").refreshed(shared.marks)); store.closeOthers("other"); assertEquals("nothing waiting leaves no file", 1, directory.listFiles()!!.size)
        val file = directory.listFiles()!!.single(); file.writeText("damaged"); refuses<FieldBookException> { store.open("ana") }; assertEquals("damaged", file.readText())
        refuses<FieldBookException> { FieldBookFolder(folder.newFolder()) { _, _ -> throw IOException("full") }.save(book) }
    }
    @Test fun whatAMarkSends() {
        val book = FieldBook("ana").saving(tree); val client = SocialClient(service, TOKEN); assertArrayEquals(client.marksRequest(book.changes).body, client.marksRequest(book.changes).body)
        val sent = vergeJson.parseToJsonElement(client.marksRequest(book.changes).body!!.decodeToString()).jsonObject.getValue("marks").jsonArray.single().jsonObject
        assertEquals("tree", sent.getValue("kind").jsonPrimitive.content); assertEquals("0", sent.getValue("base").jsonPrimitive.content); assertNull(sent["removed"])
        assertEquals(FieldBook.BATCH, (1..12).fold(book) { all, _ -> all.saving(tree.copy(id = java.util.UUID.randomUUID().toString())) }.changes.size)
    }
    @Test fun slopeAndWaterAreKeptForOneOutline() {
        val terrain = vergeJson.decodeFromString<LandTerrain>(File(fixtures, "land-terrain.json").readText())
        assertEquals(5, terrain.words.size); assertTrue(terrain.water.isNotEmpty()); assertTrue(terrain.contours.first().label.endsWith(" ft"))
        val ring = listOf(LandPoint(0.0, 0.0), LandPoint(1.0, 0.0), LandPoint(1.0, 1.0), LandPoint(0.0, 0.0))
        fun land(ring: List<LandPoint>) = LandMapAnswer.Land(terrain.landId, "c", "C", "mine", "Hill", true, false, false, null, ring)
        val book = vergeJson.decodeFromString<FieldBook>(vergeJson.encodeToString(FieldBook("ana", "s").keeping(terrain, land(ring)).keeping(terrain, land(ring))))
        assertEquals(1, book.ground.size); assertEquals(terrain, book.terrain(land(ring)))
        assertNull("a new outline needs a new reading", book.terrain(land(ring.reversed())))
        assertTrue(book.signedOut().ground.isEmpty())
    }

    @Test fun onlyAPublicCoopOpensTheApp() {
        val home = Service("https://vergecommon.com"); val id = "0f9c9a52-0f7e-4c55-8a64-2d6b1c9f0a11"
        assertEquals(AppLink.Short("mad-river"), AppLink.read("https://vergecommon.com/v/mad-river", home)); assertEquals(AppLink.Short("mad-river"), AppLink.read("https://vergecommon.com/v/mad-river/", home))
        assertEquals(AppLink.Coop(id), AppLink.read("https://vergecommon.com/network/?coop=$id", home))
        for (other in listOf("https://vergecommon.com/join/?i=secret", "https://vergecommon.com/account", "https://vergecommon.com/v/a--b", "https://vergecommon.com/v/x/y", "https://vergecommon.com/network/", "https://vergecommon.com/network/?coop=a%20b",
            "http://vergecommon.com/v/mad-river", "https://vergecommon.com.evil.example/v/mad-river", "https://vergecommon.com:444/v/mad-river", "https://vergecommon.com@evil.example/v/mad-river", "not a link")) assertEquals(other, null, AppLink.read(other, home))
    }
    @Test fun eachPieceOfNewsIsToldOnce() {
        val answer = vergeJson.decodeFromString<NewsAnswer>("""{"now":2000,"news":[{"key":"post:a","kind":"post","at":1500,"title":"Ben posted","body":"Brook Woods","coopId":"c","postId":"a"},{"key":"event:e:9","kind":"event","at":2000,"title":"Soon: Brook walk","body":"Brook Woods","coopId":"c","startsAt":1798383600000,"timeZone":"America/New_York"}]}""")
        val book = NewsBook("s", 1000.0); assertEquals(listOf("post:a", "event:e:9"), book.fresh(answer).map { it.key })
        val told = vergeJson.decodeFromString<NewsBook>(vergeJson.encodeToString(book.told(answer)))
        assertEquals(2000.0, told.since, 0.0); assertEquals(emptyList<NewsAnswer.Item>(), told.fresh(answer)); assertEquals(2000.0, told.looked(1500.0).since, 0.0)
        // A phone whose clock ran ahead is put right by the next answer.
        assertEquals(2000.0, told.looked(9e15).told(answer).since, 0.0)
        assertEquals("Brook Woods", answer.news[0].line); assertTrue(answer.news[1].line.contains("Dec 27, 2026")); assertTrue(answer.news[1].line.endsWith("Brook Woods"))
        assertTrue(SocialClient(Service("https://vergecommon.com"), "t".repeat(40)).newsRequest(1798383600000.7).url.endsWith("api/news?after=1798383600000"))
    }

    /** AB1: the valley page can make three requests, on its own service, and nothing else. */
    @Test fun theValleyPageAsksForLittle() {
        val home = Service("https://vergecommon.com"); val id = "0f9c9a52-0f7e-4c55-8a64-2d6b1c9f0a11"
        fun ask(path: String, method: String = "GET", body: String = "null") = ValleyMessage.read("""{"action":"ask","id":"$id","path":"$path","method":"$method","body":$body}""", home.origin)
        val read = ask("/api/valley?coop=$id") as ValleyMessage.Ask
        val request = read.request(home, SocialClient(home, TOKEN).headers())
        assertEquals("https://vergecommon.com/api/valley?coop=$id", request.url); assertEquals("GET", request.method); assertEquals("Bearer $TOKEN", request.headers["Authorization"])
        val saved = (ask("/api/valley/part", "POST", "\"{}\"") as ValleyMessage.Ask).request(home, SocialClient(home, null).headers())
        assertEquals("POST", saved.method); assertNull(saved.headers["Authorization"]); assertEquals("{}", saved.body!!.decodeToString())
        for (path in listOf("/api/workspaces", "/api/valley/../workspaces", "https://evil.example/api/valley", "//evil.example/api/valley", "/api/valley?coop=x", "/api/valley?id=$id", "/api/valley?coop=$id&x=1", "/api/valley#x", "/auth/token")) assertNull(path, ask(path))
        assertEquals("https://vergecommon.com/api/valley?town=Avery's%20Gore%2C%20Vermont", (ask("/api/valley?town=Avery's%20Gore%2C%20Vermont") as ValleyMessage.Ask).request(home, emptyMap()).url.replace("+", "%20").replace("%27", "'"))
        for (town in listOf("x", "a%26coop%3D1, Vermont", "%zz", "Elmore, Vermont&x=1")) assertNull(town, ask("/api/valley?town=$town"))
        assertEquals(ValleyMessage.Invite(null), ValleyMessage.read("{\"action\":\"invite\",\"coop\":\"x\"}", home.origin)); assertEquals(ValleyMessage.Invite(id), ValleyMessage.read("{\"action\":\"invite\",\"coop\":\"$id\"}", home.origin))
        assertNull(ask("/api/valley", "DELETE")); assertNull(ask("/api/valley/part", "POST")); assertNull(ValleyMessage.read("[]", home.origin)); assertNull(ValleyMessage.read("{\"action\":\"delete\"}", home.origin))
        assertEquals(ValleyMessage.SignIn, ValleyMessage.read("{\"action\":\"signin\"}", home.origin))
        // AB3, AB4: every word this app says it can do is one it reads, and a position is two numbers or nothing
        assertEquals(listOf(ValleyMessage.WhereNow, ValleyMessage.Cheer, ValleyMessage.Neighbors), ValleyMessage.CAN.split(',').map { ValleyMessage.read("{\"action\":\"$it\"}", home.origin) })
        assertEquals("window.vergeWhere && window.vergeWhere([-114.200000,48.315269])", ValleyMessage.place(-114.2 to 48.3152689)); assertEquals("window.vergeWhere && window.vergeWhere(null)", ValleyMessage.place(null))
        val commons = vergeJson.decodeFromString<CommonsFeed>("""{"items":[{"kind":"post","id":"a","at":1,"coopId":"b","coopName":"C","region":"D","text":"E","photo":{"alt":""}},{"kind":"coop","id":"b","at":1,"coopId":"b","coopName":"C","region":"D","text":"E"}],"coming":[]}""")
        assertEquals(listOf("post", "coop"), commons.items.map { it.kind }); assertNull(SocialClient(home, TOKEN).commonsRequest().headers["Authorization"])
        assertEquals("See\nhttps://vergecommon.com/valley/?coop=1", (ValleyMessage.read("{\"action\":\"share\",\"text\":\"See\",\"url\":\"https://vergecommon.com/valley/?coop=1\"}", home.origin) as ValleyMessage.Share).words)
        assertNull(ValleyMessage.read("{\"action\":\"share\",\"text\":\"See\",\"url\":\"https://vergecommon.com.evil.example/\"}", home.origin))
        assertEquals("window.vergeReply && window.vergeReply('$id',200,{\"a\":\"')\"})", read.reply(200, "{\"a\":\"')\"}".encodeToByteArray()))
        assertTrue(read.reply(200, "<html>".encodeToByteArray()).endsWith("',0,{})")); assertTrue(read.reply(502, "<html>".encodeToByteArray()).endsWith("',502,{})"))
        for (page in listOf("valley", "landscape")) assertTrue(ValleyMessage.stays("https://vergecommon.com/$page/?coop=$id&app=1", home.origin))
        assertNotNull(ask("/api/valley?town=Washington%20in%20Erie%20County,%20Pennsylvania"))
        for (url in listOf(null, "https://vergecommon.com/account", "http://vergecommon.com/valley/", "https://vergecommon.com.evil.example/valley/", "https://vergecommon.com@evil.example/valley/", "about:blank")) assertFalse("$url", ValleyMessage.stays(url, home.origin))
    }

    /** LK1, LK4: the same three as in tests/look.test.mjs and the iPhone app. */
    @Test fun aNameHasTheSameColorEverywhere() {
        val art = Landscape.read(java.io.File("../../content/landscape.json").readBytes())
        assertEquals(listOf("#345A9A", "#345A9A", "#3F6B1F"), listOf("Nora Alder", "Ed", "Åsa Öberg").map(art::person))
        assertEquals(listOf("NA", "E", "ÅV", "SM", ""), listOf("Nora Alder", " ed ", "Åsa van Öberg", "\"Sam\" (Mill)", "🌲").map(Landscape::letters))
        Season.entries.forEach { assertTrue(it.word, it.word in art.seasons) }; assertTrue("night" in art.seasons)
    }
}
