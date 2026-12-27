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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.List
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.testTag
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
import org.vergecommon.app.LandMapStore
import org.vergecommon.app.LandMapStore.Mode
import org.vergecommon.app.Screen
import org.vergecommon.app.Tab
import org.vergecommon.app.core.*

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
                if (store.answer?.land?.isNotEmpty() == true) FilledTonalIconButton({ stores.navigator.open(LandListScreen()) }, Modifier.size(48.dp), enabled = store.mode == Mode.Look) { Icon(Icons.AutoMirrored.Filled.List, "Land on the map") }
                FilledTonalButton({ store.photo = !store.photo }, Modifier.heightIn(min = 48.dp)) { Text(if (store.photo) "Street map" else "Aerial photo") }
            }
        }
        Surface(Modifier.fillMaxWidth(), color = MaterialTheme.colorScheme.surfaceContainerLow) { Column(Modifier.padding(16.dp), Arrangement.spacedBy(8.dp)) { Panel(stores.landContent, ::walk, ::allowed) } }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable private fun Panel(content: LandMapContent, walk: () -> Unit, allowed: (() -> Unit) -> Unit) {
    val stores = LocalStores.current
    val store = stores.land
    val position = stores.position
    @Composable fun row(buttons: @Composable () -> Unit) = FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), itemVerticalAlignment = Alignment.CenterVertically) { buttons() }
    @Composable fun main(text: String, enabled: Boolean = true, onClick: () -> Unit) = Button(onClick, Modifier.heightIn(min = 48.dp), enabled) { Text(text) }
    @Composable fun other(text: String, enabled: Boolean = true, onClick: () -> Unit) = OutlinedButton(onClick, Modifier.heightIn(min = 48.dp), enabled) { Text(text) }
    store.message?.let { Problem(it); if (store.answer == null) other("Try again", !store.loading) { stores.launch { store.refresh() } } }
    when (store.mode) {
        Mode.Look -> {
            store.notice?.let { Notice(it) }
            val picked = store.answer?.land?.firstOrNull { it.id == store.picked }
            if (picked != null) { Name(picked.title); Body(picked.about) } else if (store.answer?.land?.isEmpty() == true) Body(content.words.empty)
            store.answer?.hiddenWords?.let { Note(it) }
            if (store.answer != null) row {
                main("Draw my land") { store.message = null; store.notice = null; store.picked = null; store.mode = Mode.Tap }
                other("Walk the edge") { allowed(walk) }
            } else if (store.loading) Working("Loading your land…")
        }
        Mode.Tap -> {
            val outline = store.outline
            Notice(if (outline.chosen != null) "Tap its new place, or remove it." else if (store.zoom < content.drawZoom && outline.corners.isEmpty()) content.words.zoom else outline.words)
            row {
                if (outline.chosen != null) other("Remove corner") { store.outline = outline.removeChosen() }
                else {
                    main("Use this outline", outline.verdict == LandOutline.Verdict.Ready) { stores.navigator.open(LandFormScreen(outline, store.answer?.coops.orEmpty().filter { it.canAdd })) }
                    other("Undo", outline.corners.isNotEmpty()) { store.outline = outline.undo() }
                }
                other("Cancel") { store.stopDrawing() }
            }
        }
        Mode.Walk -> {
            val weak = position.last?.let { !it.hasAccuracy() || it.accuracy > content.walk.accuracyMetres } != false
            Notice(if (weak) content.words.walkWeak else content.words.walkStart)
            store.walk?.takeIf { it.path.size > 1 }?.let { Name("${it.metres.roundToInt()} m walked") }
            Note(content.words.walkNote)
            row {
                main("I’m back at the start", (store.walk?.path?.size ?: 0) >= 3) { position.stop(); store.finishWalk() }
                other("Cancel") { position.stop(); store.stopDrawing() }
            }
        }
    }
    if (position.on) Note(content.words.location)
}

class LandListScreen : Screen("Land on the map") { override val isPrivate get() = true }
@Composable fun LandList() {
    val stores = LocalStores.current
    val answer = stores.land.answer
    Page {
        items(answer?.land.orEmpty(), { it.id }) { land ->
            Block { Name(land.title); Body(land.about); Action("Show ${land.title} on the map") { stores.land.picked = land.id; stores.land.notice = null; stores.land.show(land.ring); stores.navigator.back() } }
        }
        answer?.hiddenWords?.let { words -> item { Note(words) } }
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
    val kinds = listOf("woods" to "Mostly woods", "open" to "A field or a yard")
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
    val answer = store.answer; val outline = store.outline; val walk = store.walk; val mode = store.mode; val photo = store.photo; val target = store.target; val loaded = drawing.style
    LaunchedEffect(answer, outline, walk, mode, photo, here, loaded) { drawing.draw(here) }
    LaunchedEffect(target, drawing.map) { drawing.move(target) }
}

private class LandDrawing(private val content: LandMapContent, private val store: LandMapStore) {
    var map by mutableStateOf<MapLibreMap?>(null)
    var style by mutableStateOf<Style?>(null)
    var gone = false
    private var moved: LandMapStore.Target? = null
    private fun at(p: LandPoint) = Point.fromLngLat(p.lon, p.lat)
    private fun place(p: LandPoint) = LatLng(p.lat, p.lon)
    fun ready(map: MapLibreMap) {
        if (gone) return
        map.uiSettings.apply { isLogoEnabled = false; attributionGravity = android.view.Gravity.TOP or android.view.Gravity.START; setAttributionMargins(24, 24, 0, 0) }
        // The phone's part of the world, from its time zone alone.
        map.cameraPosition = CameraPosition.Builder().target(LatLng(38.0, TimeZone.getDefault().rawOffset / 240_000.0)).zoom(2.5).build()
        map.addOnCameraIdleListener { store.zoom = map.cameraPosition.zoom }
        map.addOnMapClickListener { tapped(map, it); true }
        map.setStyle(Style.Builder().fromUri(content.streetStyle)) { if (!gone) { layers(it); style = it } }
        this.map = map
    }
    private fun layers(style: Style) {
        listOf("land", "corridor", "draft", "corners", "me").forEach { style.addSource(GeoJsonSource(it)) }
        val c = content.colors
        val who = match(get("who"), color(c.shown.toColorInt()), stop("mine", color(c.mine.toColorInt())), stop("record", color(c.record.toColorInt())))
        val round = lineJoin(Property.LINE_JOIN_ROUND)
        style.addLayer(FillLayer("land-fill", "land").withProperties(fillColor(who), fillOpacity(0.25f)))
        style.addLayer(FillLayer("land-corridor", "corridor").withProperties(fillColor(c.corridor), fillOpacity(0.55f)))
        style.addLayer(LineLayer("land-halo", "land").withProperties(lineColor(c.line), lineWidth(5f), round))
        style.addLayer(LineLayer("land-line", "land").withProperties(lineColor(who), lineWidth(2.5f), round))
        style.addLayer(SymbolLayer("land-name", "land").withProperties(textField(get("name")), textFont(arrayOf("Noto Sans Regular")), textSize(14f), textColor("#142d24"), textHaloColor("#ffffff"), textHaloWidth(2f)).apply { minZoom = 12f })
        style.addLayer(FillLayer("draft-fill", "draft").withProperties(fillColor(c.draft), fillOpacity(0.15f)))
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
        val corners = store.outline.corners; val line = store.walk?.points ?: corners
        set("draft", when {
            store.mode == Mode.Tap && corners.size > 2 -> listOf(Feature.fromGeometry(Polygon.fromLngLats(listOf(store.outline.ring.map(::at)))))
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
            Mode.Look -> { store.notice = null; store.picked = map.queryRenderedFeatures(spot, "land-fill").firstOrNull()?.getStringProperty("id") }
            Mode.Tap -> {
                val outline = store.outline
                fun away(p: LandPoint): Double { val s: PointF = map.projection.toScreenLocation(place(p)); return hypot((s.x - spot.x).toDouble(), (s.y - spot.y).toDouble()) }
                val near = outline.corners.indices.minByOrNull { away(outline.corners[it]) }
                if (outline.chosen == null && near != null && away(outline.corners[near]) < 24 * android.content.res.Resources.getSystem().displayMetrics.density) store.outline = outline.copy(chosen = near)
                else if (map.cameraPosition.zoom >= content.drawZoom) store.outline = outline.tap(LandPoint(where.longitude, where.latitude))
            }
        }
    }
}
