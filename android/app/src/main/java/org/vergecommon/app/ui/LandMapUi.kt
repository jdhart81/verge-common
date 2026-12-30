package org.vergecommon.app.ui

import android.Manifest
import android.content.pm.PackageManager
import android.graphics.PointF
import android.os.Bundle
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Place
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.core.graphics.toColorInt
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import java.util.TimeZone
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.roundToInt
import org.maplibre.android.MapLibre
import org.maplibre.android.camera.CameraPosition
import org.maplibre.android.camera.CameraUpdateFactory
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.geometry.LatLngBounds
import org.maplibre.android.maps.MapLibreMap
import org.maplibre.android.maps.MapView
import org.maplibre.android.maps.Style
import org.maplibre.android.style.expressions.Expression.color
import org.maplibre.android.style.expressions.Expression.eq
import org.maplibre.android.style.expressions.Expression.geometryType
import org.maplibre.android.style.expressions.Expression.get
import org.maplibre.android.style.expressions.Expression.literal
import org.maplibre.android.style.expressions.Expression.match
import org.maplibre.android.style.expressions.Expression.stop
import org.maplibre.android.style.layers.CircleLayer
import org.maplibre.android.style.layers.FillLayer
import org.maplibre.android.style.layers.LineLayer
import org.maplibre.android.style.layers.Property
import org.maplibre.android.style.layers.PropertyFactory.*
import org.maplibre.android.style.layers.RasterLayer
import org.maplibre.android.style.layers.SymbolLayer
import org.maplibre.android.style.sources.GeoJsonSource
import org.maplibre.android.style.sources.RasterSource
import org.maplibre.android.style.sources.TileSet
import org.maplibre.geojson.Feature
import org.maplibre.geojson.FeatureCollection
import org.maplibre.geojson.LineString
import org.maplibre.geojson.Point
import org.maplibre.geojson.Polygon
import org.vergecommon.app.AppStores
import org.vergecommon.app.LandMapStore
import org.vergecommon.app.LandMapStore.Mode
import org.vergecommon.app.Screen
import org.vergecommon.app.Tab
import org.vergecommon.app.core.*

class LandMapScreen : Screen("Map of my land")

@Composable fun LandMapTab() {
    val stores = LocalStores.current
    val store = stores.land
    val words = stores.landContent.words
    LaunchedEffect(stores.account.session, stores.navigator.tab) { stores.launch { store.refresh() } }
    if (!stores.account.connected) Page {
        section("See your land on a live map") {
            Body("Draw it by tapping its corners, or by walking its edge. It stays private unless you choose to show it.")
            Primary("Sign in or create an account") { stores.navigator.go(Tab.Coops) }
        }
    } else if (!store.agreed) Page { section { Body(words.providers); Primary("Show the map") { store.agree() } } }
    else LiveMap()
}

@Composable private fun LiveMap() {
    val stores = LocalStores.current
    val store = stores.land
    val position = stores.position
    val context = LocalContext.current
    val view = LocalView.current
    val refused = "This app may not use your position. Allow it in your phone’s settings, or tap the corners instead."
    fun begin(walking: Boolean) {
        if (!position.start()) { if (walking) store.stopDrawing(); store.message = "Your phone’s position is switched off. Turn it on, or tap the corners instead."; return }
        var first = true
        position.received = { place ->
            val point = LandPoint(place.longitude, place.latitude)
            if (walking) store.walk = store.walk?.with(LandWalk.Fix(point.lon, point.lat, if (place.hasAccuracy()) place.accuracy.toDouble() else -1.0, place.time.toDouble()))
            if (first) { first = false; store.show(listOf(point)) }
        }
    }
    LaunchedEffect(Unit) { stores.areas.open() }
    fun walk() { store.outline = LandOutline(); store.picked = null; store.walk = LandWalk(stores.landContent.walk); store.mode = Mode.Walk; begin(true) }
    var wanted by remember { mutableStateOf<(() -> Unit)?>(null) }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { answers ->
        val next = wanted; wanted = null
        if (answers[Manifest.permission.ACCESS_FINE_LOCATION] == true) next?.invoke() else store.message = refused
    }
    fun allowed(next: () -> Unit) {
        store.message = null; store.notice = null
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED) next()
        else { wanted = next; ask.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)) }
    }
    /** The phone's position as the next place, once it is good enough. The position stays on so the next press is quick. */
    fun here() {
        fun good(place: android.location.Location) = place.hasAccuracy() && place.accuracy <= stores.landContent.walk.accuracyMetres
        fun use(place: android.location.Location) { val point = LandPoint(place.longitude, place.latitude); store.add(point); store.show(listOf(point)) }
        val last = position.last
        if (position.on && last != null && good(last) && System.currentTimeMillis() - last.time < 15_000) return use(last)
        if (!position.on && !position.start()) { store.message = "Your phone’s position is switched off. Turn it on, or tap the place instead."; return }
        store.message = stores.landContent.words.walkWeak
        position.received = { place -> if (good(place) && store.mode == Mode.Tap) { position.received = null; store.message = null; use(place) } }
    }
    // LV2: leaving the map pauses a walk, and coming back goes on with it.
    val owner = LocalLifecycleOwner.current
    DisposableEffect(owner) {
        val observer = LifecycleEventObserver { _, event -> if (event == Lifecycle.Event.ON_START && store.mode == Mode.Walk && !position.on) begin(true) else if (event == Lifecycle.Event.ON_STOP) position.stop() }
        owner.lifecycle.addObserver(observer); onDispose { owner.lifecycle.removeObserver(observer); position.stop() }
    }
    DisposableEffect(store.mode) { view.keepScreenOn = store.mode == Mode.Walk; onDispose { view.keepScreenOn = false } }
    BackHandler(store.mode != Mode.Look) { position.stop(); store.stopDrawing() }

    Column(Modifier.fillMaxSize()) {
        Box(Modifier.weight(1f).fillMaxWidth()) {
            LandMapCanvas(stores.landContent, store, position.last?.let { LandPoint(it.longitude, it.latitude) }, Modifier.fillMaxSize())
            Column(Modifier.align(Alignment.TopEnd).padding(12.dp), Arrangement.spacedBy(10.dp)) {
                FilledTonalIconButton({ if (position.on && store.mode != Mode.Walk) position.stop() else if (!position.on) allowed { begin(false) } }, Modifier.size(48.dp)) {
                    Icon(Icons.Default.LocationOn, if (position.on) "Stop showing my position" else "Show my position", tint = if (position.on) MaterialTheme.colorScheme.primary else LocalContentColor.current)
                }
                if (store.answer?.land?.isNotEmpty() == true || store.book?.shown?.isNotEmpty() == true || stores.areas.list.isNotEmpty()) FilledTonalIconButton({ stores.navigator.open(LandListScreen()) }, Modifier.size(48.dp), enabled = store.mode == Mode.Look) { Icon(Icons.AutoMirrored.Filled.List, "On the map") }
                FilledTonalButton({ store.photo = !store.photo }, Modifier.heightIn(min = 48.dp)) { Text(if (store.photo) "Street map" else "Aerial photo") }
            }
        }
        Surface(Modifier.fillMaxWidth(), color = MaterialTheme.colorScheme.surfaceContainerLow) {
            // With large text the panel scrolls, so the map keeps its half of the screen.
            val scrolls = if (LocalDensity.current.fontScale > 1.3f) Modifier.heightIn(max = 380.dp).verticalScroll(rememberScrollState()) else Modifier
            Column(scrolls.padding(16.dp), Arrangement.spacedBy(8.dp)) { Panel(stores.landContent, ::walk, ::allowed, ::here) } }
    }
}

/** Equal parts of one row, or one above the other. */
@Composable private fun Sides(stacked: Boolean, content: @Composable (Modifier) -> Unit) =
    if (stacked) Column(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp)) { content(Modifier.fillMaxWidth()) }
    else Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) { content(Modifier.weight(1f).fillMaxHeight()) }
@OptIn(ExperimentalLayoutApi::class)
@Composable private fun Panel(content: LandMapContent, walk: () -> Unit, allowed: (() -> Unit) -> Unit, here: () -> Unit) {
    val stores = LocalStores.current
    val store = stores.land
    val position = stores.position
    @Composable fun row(buttons: @Composable () -> Unit) = FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), itemVerticalAlignment = Alignment.CenterVertically) { buttons() }
    @Composable fun main(text: String, enabled: Boolean = true, onClick: () -> Unit) = Button(onClick, Modifier.heightIn(min = 48.dp), enabled) { Text(text) }
    @Composable fun other(text: String, enabled: Boolean = true, onClick: () -> Unit) = OutlinedButton(onClick, Modifier.heightIn(min = 48.dp), enabled) { Text(text) }
    store.message?.let { if (it == LandMapStore.LAST_VISIT) Note(it) else Problem(it); if (store.answer == null) other("Try again", !store.loading) { stores.launch { store.refresh() } } }
    when (store.mode) {
        Mode.Look -> {
            store.notice?.let { Notice(it) }
            val picked = store.answer?.land?.firstOrNull { it.id == store.picked }
            val ground = store.terrain?.takeIf { store.picked == store.ground }
            // The figures take the place of whose land it is, so the map keeps its room.
            if (picked != null) { Name(picked.title); if (ground == null) Body(picked.about) } else if (store.answer?.land?.isEmpty() == true) Body(content.words.empty)
            ground?.let { ground.words.take(2).forEach { words -> Body(words) }; Note(ground.short ?: ground.note) }
            val sides = picked?.sides?.takeIf { ground == null && it.isNotEmpty() }
            sides?.let { Note(it) }
            store.answer?.hiddenWords?.let { Note(it) }
            store.book?.shown?.firstOrNull { it.mark.id == store.picked }?.let { entry ->
                Name(entry.mark.title); Body(entry.mark.about); if (entry.mark.note.isNotEmpty()) Note(entry.mark.note)
                row { other("Change") { store.start(entry.mark.kind, entry.mark) }; other("Remove") { store.remove(entry.mark.id); stores.launch { store.send() } }; other("Done") { store.picked = null; store.notice = null } }
            }
            Unsent(content)
            // While a mark is open its own buttons are enough, and the map keeps its room.
            val choices = store.answer != null && store.book?.shown?.any { it.mark.id == store.picked } != true
            // Side by side while the letters fit, one above the other with large text.
            val large = LocalDensity.current.fontScale > 1.3f
            if (choices) Sides(large) { wide ->
                Button({ store.message = null; store.notice = null; store.picked = null; store.mode = Mode.Tap }, wide.heightIn(min = 48.dp)) { Icon(Icons.Default.Edit, null, Modifier.size(18.dp)); Spacer(Modifier.width(8.dp)); Text("Draw my land") }
                OutlinedButton({ allowed(walk) }, wide.heightIn(min = 48.dp)) { Icon(Glyph.Walk, null, Modifier.size(20.dp)); Spacer(Modifier.width(8.dp)); Text("Walk the edge") }
            }
            if (choices) Sides(large) { tile ->
                Box(tile) {
                    var open by remember { mutableStateOf(false) }
                    ToolTile("Mark…", Icons.Default.Place, if (large) Modifier.fillMaxWidth() else Modifier.fillMaxSize()) { open = true }
                    DropdownMenu(open, { open = false }) { FieldMark.Kind.entries.forEach { kind -> DropdownMenuItem({ Text(kind.label) }, { open = false; store.start(kind) }) } }
                }
                ToolTile("Save this area", Glyph.Keep, tile) {
                    stores.areas.save(store.view, store.subject?.let { "Around ${it.title}" } ?: "Map area", stores.service.page("land-map/photo.json"))
                }
                val land = store.subject
                var asking by remember { mutableStateOf<LandMapAnswer.Land?>(null) }
                if (store.reading) Working("Reading the ground…")
                else if (store.terrain != null) ToolTile("Hide slope and water", Glyph.Hills, tile) { store.ground = null }
                else if (land?.who == "mine") ToolTile("Slope and water", Glyph.Hills, tile) { if (store.book?.terrain(land) != null) store.showGround(land) else asking = land }
                asking?.let { chosen -> Confirm("Slope and water", content.words.terrain, "Read the ground", { asking = null }) { stores.launch { store.readGround(chosen) } } }
                if (sides != null) ToolTile("Invite that neighbor", Icons.Default.Person, tile) { stores.launch { stores.inviteFrom(picked) } }
            }
            if (store.answer == null && store.loading) Working("Loading your land…")
            stores.areas.list.firstOrNull { !it.done }?.let { area -> Note("Saving the map for no signal, ${(area.share * 100).toInt()}%"); LinearProgressIndicator({ area.share }, Modifier.fillMaxWidth()) }
            stores.areas.message?.let { Note(it) }
        }
        Mode.Tap -> {
            val outline = store.outline
            Notice(store.drawingWords)
            if (store.marking != null) row {
                other("Use my position") { allowed(here) }
                if (store.marking?.single == false && outline.corners.isEmpty()) other("Walk it instead") { allowed(walk) }
            }
            row {
                if (outline.chosen != null && store.marking?.single != true) other("Remove corner") { store.outline = outline.removeChosen() }
                else {
                    val kind = store.marking
                    if (kind != null) main("Next", store.ready) { stores.navigator.open(MarkFormScreen((store.editing ?: FieldMark(kind = kind, points = emptyList())).copy(points = outline.corners), store.editing == null)) }
                    else main("Use this outline", store.ready) { stores.navigator.open(LandFormScreen(outline, store.answer?.coops.orEmpty().filter { it.canAdd })) }
                    if (kind?.single != true) other("Undo", outline.corners.isNotEmpty()) { store.outline = outline.undo() }
                }
                other("Cancel") { position.stop(); store.stopDrawing() }
            }
        }
        Mode.Walk -> {
            val weak = position.last?.let { !it.hasAccuracy() || it.accuracy > content.walk.accuracyMetres } != false
            Notice(if (weak) content.words.walkWeak else content.words.walkStart)
            store.walk?.takeIf { it.path.size > 1 }?.let { Name("${it.metres.roundToInt()} m walked") }
            Note(content.words.walkNote)
            row {
                val line = store.marking == FieldMark.Kind.Line
                main(if (line) "I’m at the end" else "I’m back at the start", (store.walk?.path?.size ?: 0) >= (if (line) 2 else 3)) { position.stop(); store.finishWalk() }
                other("Cancel") { position.stop(); store.stopDrawing() }
            }
        }
    }
    if (position.on) Note(content.words.location)
}

/** Marks not yet on the server, and copies to choose between. */
@OptIn(ExperimentalLayoutApi::class)
/** GP3: the words name the co-op and nothing about whose land is next. */
private suspend fun AppStores.inviteFrom(land: LandMapAnswer.Land) {
    try {
        val able = account.socialClient().feed().inviting.filter { it.id == land.coopId }
        if (able.isEmpty()) this.land.message = "Ask a steward of ${land.coopName} for an invitation. This co-op is private." else navigator.open(InviteScreen(able))
    } catch (error: VergeException) { this.land.message = WorkspaceException.readMessage(error) }
}
@Composable private fun Unsent(content: LandMapContent) {
    val stores = LocalStores.current
    val store = stores.land
    val book = store.book ?: return
    fun words(mark: FieldMark?) = if (mark == null) "removed" else if (mark.note.isEmpty()) mark.title else "${mark.title}, ${mark.note}"
    book.conflicts.firstOrNull()?.let { entry ->
        Notice(content.words.markConflict)
        Note("Yours: ${words(entry.mark.takeIf { entry.state != FieldBook.State.Removing })}"); Note("The other: ${words(entry.other)}")
        FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            OutlinedButton({ store.change { it.keepingMine(entry.mark.id) }; stores.launch { store.send() } }) { Text("Keep mine") }
            OutlinedButton({ store.change { it.usingOther(entry.mark.id) } }) { Text("Use the other") }
        }
    }
    val waiting = book.waiting.size
    if (store.sending) Working("Sending your marks…")
    else if (waiting > 0) OutlinedButton({
        store.change { it.retryingProblems() }
        stores.launch { store.send(); if (store.book?.changes?.isNotEmpty() == true) store.message = "No answer. Your marks are safe on this phone. Try again when you have signal." }
    }, Modifier.heightIn(min = 48.dp)) { Text(if (waiting == 1) "Send 1 change" else "Send $waiting changes") }
}

class LandListScreen : Screen("On the map") { override val isPrivate get() = true }
@Composable fun LandList() {
    val stores = LocalStores.current
    val answer = stores.land.answer
    val entries = stores.land.book?.shown.orEmpty()
    var removing by remember { mutableStateOf<String?>(null) }
    Page {
        items(answer?.land.orEmpty(), { it.id }) { land ->
            Block { Name(land.title); Body(land.about); Action("Show ${land.title} on the map") { stores.land.picked = land.id; stores.land.notice = null; stores.land.show(land.ring); stores.navigator.back() } }
        }
        items(answer?.land.orEmpty().mapNotNull { land -> stores.land.book?.terrain(land)?.let { land to it } }, { "ground-${it.first.id}" }) { (land, terrain) ->
            Block { Name("Slope and water, ${land.title}"); terrain.words.forEach { Body(it) }; Note("${terrain.note} ${terrain.source}.") }
        }
        answer?.hiddenWords?.let { words -> item { Note(words) } }
        if (entries.isNotEmpty()) item { Column { Text("Your marks", Modifier.padding(top = 8.dp), style = MaterialTheme.typography.titleLarge); Note(stores.landContent.words.marks) } }
        items(entries, { "mark-${it.mark.id}" }) { entry ->
            Block {
                Name(entry.mark.title); Body(entry.mark.about); if (entry.mark.note.isNotEmpty()) Note(entry.mark.note)
                if (entry.problem != null) Problem(entry.problem) else if (entry.state == FieldBook.State.Waiting) Note("On this phone only")
                Action("Show ${entry.mark.title} on the map") { stores.land.picked = entry.mark.id; stores.land.notice = null; stores.land.show(entry.mark.points); stores.navigator.back() }
                Quiet("Change ${entry.mark.title}") { stores.navigator.back(); stores.land.start(entry.mark.kind, entry.mark) }
                Danger("Remove ${entry.mark.title}") { removing = entry.mark.id }
            }
        }
        if (stores.areas.list.isNotEmpty()) item { Text("Maps saved for no signal", Modifier.padding(top = 8.dp), style = MaterialTheme.typography.titleLarge) }
        items(stores.areas.list, { "area-${it.id}" }) { area ->
            Block {
                Name(area.name)
                Note(if (area.done) "Ready with no signal · ${android.text.format.Formatter.formatShortFileSize(LocalContext.current, area.bytes)} · ${day(area.at.toDouble())}" else "Saving, ${(area.share * 100).toInt()}%")
                Danger("Delete the saved map") { stores.areas.remove(area.id) }
            }
        }
    }
    removing?.let { id -> Confirm("Remove this mark?", "This can’t be undone.", "Remove mark", { removing = null }) { stores.land.remove(id); stores.launch { stores.land.send() } } }
}

/** About one mark. Saving puts it on this phone first (FB1), then sends it when there is signal. */
class MarkFormScreen(val mark: FieldMark, isNew: Boolean) : Screen(if (isNew) "About this mark" else "Change this mark") {
    var name by mutableStateOf(mark.name)
    var species by mutableStateOf(mark.species)
    var trunk by mutableStateOf(mark.trunkCm?.let { "%.1f".format(java.util.Locale.US, it).removeSuffix(".0") }.orEmpty())
    var note by mutableStateOf(mark.note)
    var message by mutableStateOf<String?>(null)
    override val isPrivate get() = true
}
@Composable fun MarkForm(screen: MarkFormScreen) {
    val stores = LocalStores.current
    Page {
        section {
            screen.message?.let { Problem(it) }
            Field(screen.name, { screen.name = it }, "Name (optional)", maximum = 100)
            if (screen.mark.kind == FieldMark.Kind.Tree) {
                Field(screen.species, { screen.species = it }, "Kind of tree (optional)", maximum = 80)
                Field(screen.trunk, { screen.trunk = it }, "Trunk width in cm, at chest height (optional)", keyboard = KeyboardType.Decimal)
            }
            Field(screen.note, { screen.note = it }, "Note (optional)", lines = 3, maximum = 1000)
            Note(stores.landContent.words.marks)
            Primary("Save my mark") {
                try {
                    val text = screen.trunk.trim().replace(',', '.')
                    val width = if (text.isEmpty()) null else text.toDoubleOrNull() ?: throw FieldBookException("Write the trunk’s width as a number, such as 81.")
                    stores.land.save(screen.mark.copy(name = screen.name, species = screen.species, trunkCm = width, note = screen.note))
                    stores.position.stop(); stores.navigator.close(screen); stores.launch { stores.land.send() }
                } catch (error: VergeException) { screen.message = error.message }
            }
        }
    }
}

/** LV3: four answers, nothing assumed. */
class LandFormScreen(val outline: LandOutline, val coops: List<LandMapAnswer.Coop>) : Screen("About this land") {
    var name by mutableStateOf("")
    var land by mutableStateOf<String?>(null)
    var coop by mutableStateOf(if (coops.size == 1) coops[0].id else if (coops.isEmpty()) "" else null)
    var confirmed by mutableStateOf(false)
    var outside by mutableStateOf(false)
    var attempt by mutableStateOf<LandAttempt?>(null)
    var working by mutableStateOf(false)
    var message by mutableStateOf<String?>(null)
    override val busy get() = working
    override val leaveWarning get() = if (attempt != null) "Your land may already be saved. Look at the map before drawing it again." else null
    override val isPrivate get() = true
}
@Composable fun LandForm(screen: LandFormScreen) {
    val stores = LocalStores.current
    val editing = screen.attempt == null && !screen.working
    fun save() = stores.launch {
        if (screen.working) return@launch
        screen.working = true; screen.message = null
        try {
            val attempt = screen.attempt ?: LandAttempt(screen.name, screen.land.orEmpty(), screen.coop?.ifEmpty { null }, screen.outline, screen.confirmed, screen.outside)
            screen.attempt = attempt
            val saved = stores.account.socialClient().addLand(attempt)
            screen.working = false; stores.land.saved(saved); stores.navigator.close(screen)
        } catch (error: VergeException) {
            // Refused means nothing is in doubt, so the answers can change. No answer keeps the same request.
            if (error !is WorkspaceException || error.isDefiniteRefusal) screen.attempt = null
            screen.message = if (screen.attempt == null) error.message else "No answer, so your land may already be saved. Try again to check; it is never added twice."
        } finally { screen.working = false }
    }
    val kinds = listOf("woods" to "Mostly woods", "open" to "Open ground, a field or a yard")
    val places = screen.coops.map { it.id to it.name } + ("" to "Start a private one")
    Page {
        section {
            screen.message?.let { Problem(it) }
            Field(screen.name, { screen.name = it }, "What do you call it?", editing, maximum = 100)
            Choice("What is it today?", kinds, kinds.firstOrNull { it.first == screen.land }, { it.second }, editing) { screen.land = it.first }
            if (screen.coops.isNotEmpty()) Choice("Which co-op?", places, places.firstOrNull { it.first == screen.coop }, { it.second }, editing) { screen.coop = it.first }
            Check("This is my land, or I have the owner’s permission to plan it.", screen.confirmed) { if (editing) screen.confirmed = it }
            Check("Let VergeCommon send this land’s location to outside services when I ask for something that needs it, such as a field plan or a satellite search.", screen.outside) { if (editing) screen.outside = it }
            Note(stores.landContent.words.private + if (screen.coop == "") " This starts a private co-op with only you in it, named after your land." else "")
            val missing = listOfNotNull("a name".takeIf { screen.name.isBlank() }, "woods or field".takeIf { screen.land == null }, "a co-op".takeIf { screen.coop == null }, "your confirmation".takeIf { !screen.confirmed })
            if (missing.isNotEmpty()) Note("Still needed: ${missing.joinToString(", ")}")
            Primary(if (screen.attempt == null) "Save my land" else "Try again", !screen.working && missing.isEmpty() && screen.name.trim().isWithin(100)) { save() }
            if (screen.working) Working("Saving…")
        }
    }
}

/** MapLibre with the website's street map and the shared colors. */
@Composable private fun LandMapCanvas(content: LandMapContent, store: LandMapStore, here: LandPoint?, modifier: Modifier) {
    val context = LocalContext.current
    val drawing = remember { LandDrawing(content, store) }
    val state = remember { Bundle() }
    val view = remember { MapLibre.getInstance(context); MapView(context).apply { onCreate(state); getMapAsync(drawing::ready) } }
    val owner = LocalLifecycleOwner.current
    DisposableEffect(owner) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) { Lifecycle.Event.ON_START -> view.onStart(); Lifecycle.Event.ON_RESUME -> view.onResume(); Lifecycle.Event.ON_PAUSE -> view.onPause(); Lifecycle.Event.ON_STOP -> view.onStop(); else -> Unit }
        }
        owner.lifecycle.addObserver(observer)
        onDispose {
            owner.lifecycle.removeObserver(observer)
            if (owner.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) view.onPause()
            if (owner.lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) view.onStop()
            drawing.gone = true; view.onDestroy()
        }
    }
    AndroidView({ view }, modifier.testTag("land-map"))
    // Read here, so any change draws again.
    val answer = store.answer; val outline = store.outline; val walk = store.walk; val mode = store.mode; val photo = store.photo; val target = store.target; val loaded = drawing.style; val book = store.book; val editing = store.editing
    LaunchedEffect(book, store.ground, editing, answer, outline, walk, mode, photo, here, loaded) { drawing.draw(here) }
    LaunchedEffect(target, drawing.map) { drawing.move(target) }
}

private class LandDrawing(private val content: LandMapContent, private val store: LandMapStore) {
    var map by mutableStateOf<MapLibreMap?>(null)
    var style by mutableStateOf<Style?>(null)
    var gone = false
    private var moved: LandMapStore.Target? = null
    private var ground: LandTerrain? = null
    private var groundStyle: Style? = null
    private fun at(p: LandPoint) = Point.fromLngLat(p.lon, p.lat)
    private fun place(p: LandPoint) = LatLng(p.lat, p.lon)
    fun ready(map: MapLibreMap) {
        if (gone) return
        map.uiSettings.apply { isLogoEnabled = false; attributionGravity = android.view.Gravity.TOP or android.view.Gravity.START; setAttributionMargins(24, 24, 0, 0) }
        // The phone's part of the world, from its time zone alone.
        map.cameraPosition = CameraPosition.Builder().target(LatLng(38.0, TimeZone.getDefault().rawOffset / 240_000.0)).zoom(2.5).build()
        map.addOnCameraIdleListener {
            store.zoom = map.cameraPosition.zoom
            store.view = map.projection.visibleRegion.latLngBounds.let { OfflineArea(it.longitudeWest, it.latitudeSouth, it.longitudeEast, it.latitudeNorth, content.offline) }
        }
        map.addOnMapClickListener { tapped(map, it); true }
        map.setStyle(Style.Builder().fromUri(content.streetStyle)) { if (!gone) { layers(it); style = it } }
        this.map = map
    }
    private fun layers(style: Style) {
        listOf("land", "corridor", "contours", "water", "mark-areas", "mark-lines", "mark-dots", "draft", "corners", "me").forEach { style.addSource(GeoJsonSource(it)) }
        val c = content.colors
        val who = match(get("who"), color(c.shown.toColorInt()), stop("mine", color(c.mine.toColorInt())), stop("record", color(c.record.toColorInt())))
        val round = lineJoin(Property.LINE_JOIN_ROUND)
        style.addLayer(FillLayer("land-fill", "land").withProperties(fillColor(who), fillOpacity(0.25f)))
        style.addLayer(FillLayer("land-corridor", "corridor").withProperties(fillColor(c.corridor), fillOpacity(0.55f)))
        // LT4, LT5: contours thin, water wider, both under the outline
        for ((id, paint, width) in listOf(Triple("contours", c.contour, 1.2f), Triple("water", c.water, 2.5f))) {
            style.addLayer(LineLayer("$id-halo", id).withProperties(lineColor(c.line), lineWidth(width + 2), lineOpacity(0.55f), round))
            style.addLayer(LineLayer("$id-line", id).withProperties(lineColor(paint), lineWidth(width), round))
        }
        style.addLayer(LineLayer("land-halo", "land").withProperties(lineColor(c.line), lineWidth(5f), round))
        style.addLayer(LineLayer("land-line", "land").withProperties(lineColor(who), lineWidth(2.5f), round))
        style.addLayer(SymbolLayer("land-name", "land").withProperties(textField(get("name")), textFont(arrayOf("Noto Sans Regular")), textSize(14f), textColor("#142d24"), textHaloColor("#ffffff"), textHaloWidth(2f)).apply { minZoom = 12f })
        style.addLayer(FillLayer("mark-fill", "mark-areas").withProperties(fillColor(c.mark), fillOpacity(0.25f)))
        style.addLayer(LineLayer("mark-halo", "mark-lines").withProperties(lineColor(c.line), lineWidth(5f), round))
        style.addLayer(LineLayer("mark-line", "mark-lines").withProperties(lineColor(c.mark), lineWidth(3f), round))
        style.addLayer(CircleLayer("mark-dot", "mark-dots").withProperties(circleColor(match(get("kind"), color(c.mark.toColorInt()), stop("tree", color(c.tree.toColorInt())))), circleRadius(7f), circleStrokeColor(c.line), circleStrokeWidth(3f)))
        style.addLayer(SymbolLayer("contour-label", "contours").withProperties(symbolPlacement(Property.SYMBOL_PLACEMENT_LINE), textField(get("label")), textFont(arrayOf("Noto Sans Regular")), textSize(12f), textColor(c.contour), textHaloColor("#ffffff"), textHaloWidth(2f)).apply { minZoom = 14f })
        for ((id, from) in listOf("mark-name" to "mark-areas", "mark-dot-name" to "mark-dots")) style.addLayer(SymbolLayer(id, from).withProperties(textField(get("name")), textFont(arrayOf("Noto Sans Regular")), textSize(14f), textColor("#142d24"), textHaloColor("#ffffff"), textHaloWidth(2f)).apply { if (from == "mark-dots") setProperties(textAnchor(Property.TEXT_ANCHOR_TOP), textOffset(arrayOf(0f, 0.7f))); minZoom = 14f })
        style.addLayer(FillLayer("draft-fill", "draft").withFilter(eq(geometryType(), "Polygon")).withProperties(fillColor(c.draft), fillOpacity(0.15f)))
        style.addLayer(LineLayer("draft-halo", "draft").withProperties(lineColor(c.line), lineWidth(6f), round))
        style.addLayer(LineLayer("draft-line", "draft").withProperties(lineColor(c.draft), lineWidth(3f), round))
        style.addLayer(CircleLayer("corner", "corners").withProperties(circleColor(match(get("chosen"), color(android.graphics.Color.WHITE), stop("yes", color(c.draft.toColorInt())))), circleRadius(8f), circleStrokeColor(c.draft), circleStrokeWidth(3f)))
        style.addLayer(CircleLayer("me", "me").withProperties(circleColor("#1a73e8"), circleRadius(8f), circleStrokeColor("#ffffff"), circleStrokeWidth(3f)))
    }
    fun draw(here: LandPoint?) {
        val style = style?.takeIf { !gone && it.isFullyLoaded || !gone && it.getSource("land") != null } ?: return
        fun set(id: String, features: List<Feature>) { (style.getSource(id) as? GeoJsonSource)?.setGeoJson(FeatureCollection.fromFeatures(features)) }
        set("land", store.answer?.land.orEmpty().filter { it.ring.size > 3 }.map { land -> Feature.fromGeometry(Polygon.fromLngLats(listOf(land.ring.map(::at)))).apply { addStringProperty("id", land.id); addStringProperty("who", land.who); addStringProperty("name", land.name) } })
        set("corridor", store.answer?.corridor.orEmpty().filter { it.rings.isNotEmpty() }.map { Feature.fromGeometry(Polygon.fromLngLats(it.rings.map { ring -> ring.map(::at) })) })
        val terrain = store.terrain
        if (terrain !== ground || style !== groundStyle) {   // many lines, so they are handed over only when they change
            ground = terrain; groundStyle = style
            fun lines(all: List<LandTerrain.Line>?) = all.orEmpty().filter { it.line.size > 1 }.map { Feature.fromGeometry(LineString.fromLngLats(it.line.map(::at))).apply { addStringProperty("label", it.label) } }
            set("contours", lines(terrain?.contours)); set("water", lines(terrain?.water))
        }
        val marks = store.book?.shown.orEmpty().map { it.mark }.filter { it.id != store.editing?.id }
        fun around(mark: FieldMark) = if (mark.kind == FieldMark.Kind.Area) mark.points + mark.points.first() else mark.points
        fun Feature.about(mark: FieldMark) = apply { addStringProperty("id", mark.id); addStringProperty("kind", mark.kind.wire); addStringProperty("name", mark.title) }
        set("mark-areas", marks.filter { it.kind == FieldMark.Kind.Area }.map { Feature.fromGeometry(Polygon.fromLngLats(listOf(around(it).map(::at)))).about(it) })
        set("mark-lines", marks.filter { !it.kind.single }.map { Feature.fromGeometry(LineString.fromLngLats(around(it).map(::at))).about(it) })
        set("mark-dots", marks.filter { it.kind.single }.map { Feature.fromGeometry(at(it.points[0])).about(it) })
        val corners = store.outline.corners; val line = store.walk?.points ?: corners
        set("draft", when {
            store.mode == Mode.Tap && corners.size > 2 && store.marking != FieldMark.Kind.Line -> listOf(Feature.fromGeometry(Polygon.fromLngLats(listOf(store.outline.ring.map(::at)))))
            line.size > 1 -> listOf(Feature.fromGeometry(LineString.fromLngLats(line.map(::at))))
            else -> emptyList()
        })
        set("corners", if (store.mode == Mode.Tap) corners.mapIndexed { i, p -> Feature.fromGeometry(at(p)).apply { addStringProperty("chosen", if (i == store.outline.chosen) "yes" else "no") } } else emptyList())
        set("me", listOfNotNull(here).map { Feature.fromGeometry(at(it)) })
        // The photo's source exists only after its button is pressed (DP1).
        if (store.photo && style.getLayer("photo") == null) {
            style.addSource(RasterSource("photo", TileSet("2.2.0", content.photoTiles).apply { maxZoom = content.photoZoom.toFloat(); attribution = content.photoCredit }, 256))
            style.addLayerBelow(RasterLayer("photo", "photo"), "land-fill")
        }
        style.getLayer("photo")?.setProperties(visibility(if (store.photo) Property.VISIBLE else Property.NONE))
    }
    fun move(target: LandMapStore.Target?) {
        val map = map ?: return
        if (gone || target == null || target === moved) return
        moved = target
        val points = target.points
        val update = if (points.size == 1) CameraUpdateFactory.newLatLngZoom(place(points[0]), max(map.cameraPosition.zoom, content.landZoom))
        else CameraUpdateFactory.newLatLngBounds(LatLngBounds.Builder().includes(points.map(::place)).build(), 120)
        map.easeCamera(update, 600)
    }
    private fun tapped(map: MapLibreMap, where: LatLng) {
        val spot = map.projection.toScreenLocation(where)
        when (store.mode) {
            Mode.Walk -> Unit
            Mode.Look -> { store.notice = null; 
                // A mark is small, so a tap near one counts; marks come before the land under them.
                val reach = 14 * android.content.res.Resources.getSystem().displayMetrics.density
                val near = map.queryRenderedFeatures(android.graphics.RectF(spot.x - reach, spot.y - reach, spot.x + reach, spot.y + reach), "mark-dot", "mark-line").firstOrNull()
                store.picked = (near ?: map.queryRenderedFeatures(spot, "mark-fill").firstOrNull() ?: map.queryRenderedFeatures(spot, "land-fill").firstOrNull())?.getStringProperty("id")
            }
            Mode.Tap -> if (store.marking?.single == true) { if (map.cameraPosition.zoom >= content.drawZoom) store.add(LandPoint(where.longitude, where.latitude)) } else {
                val outline = store.outline
                fun away(p: LandPoint): Double { val s: PointF = map.projection.toScreenLocation(place(p)); return hypot((s.x - spot.x).toDouble(), (s.y - spot.y).toDouble()) }
                val near = outline.corners.indices.minByOrNull { away(outline.corners[it]) }
                if (outline.chosen == null && near != null && away(outline.corners[near]) < 24 * android.content.res.Resources.getSystem().displayMetrics.density) store.outline = outline.copy(chosen = near)
                else if (map.cameraPosition.zoom >= content.drawZoom) store.outline = outline.tap(LandPoint(where.longitude, where.latitude))
            }
        }
    }
}
