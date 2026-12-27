import CoreLocation
import MapLibre
import SwiftUI

/// The phone's position, only while the map asks for it (LV2). Nothing here is stored or sent.
@MainActor final class PhonePosition: NSObject, ObservableObject, CLLocationManagerDelegate {
    @Published private(set) var last: CLLocation?
    /// How many times the phone has said no, so every refusal is explained.
    @Published private(set) var refusals = 0
    @Published private(set) var on = false
    var received: ((CLLocation) -> Void)?
    private let manager = CLLocationManager()
    override init() { super.init(); manager.delegate = self; manager.desiredAccuracy = kCLLocationAccuracyBest; manager.activityType = .fitness }
    func start() {
        on = true
        switch manager.authorizationStatus {
        case .notDetermined: manager.requestWhenInUseAuthorization()
        case .denied, .restricted: stop(); refusals += 1
        default: manager.startUpdatingLocation()
        }
    }
    func stop() { on = false; received = nil; last = nil; manager.stopUpdatingLocation() }
    nonisolated func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) { Task { @MainActor in if on { start() } } }
    nonisolated func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        Task { @MainActor in guard on else { return }; for location in locations { last = location; received?(location) } }
    }
    nonisolated func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {}
}

@MainActor final class LandMapModel: ObservableObject {
    enum Mode { case look, tap, walk }
    @Published private(set) var answer: LandMapAnswer?
    @Published private(set) var loading = false
    @Published var message: String?
    @Published var notice: String?
    @Published var mode = Mode.look
    @Published var outline = LandOutline()
    @Published var walk: LandWalk?
    @Published var picked: String?
    @Published var photo = false
    @Published var zoom = 0.0
    /// Where to move the map next; the number makes a repeated request count.
    @Published private(set) var target: (points: [LandPoint], number: Int) = ([], 0)
    private var turn = UUID()
    let content = LandMapContent.bundled
    func clear() { turn = UUID(); answer = nil; loading = false; message = nil; notice = nil; picked = nil; stopDrawing(); target = ([], target.number) }
    func stopDrawing() { mode = .look; outline = LandOutline(); walk = nil }
    func show(_ points: [LandPoint]) { if !points.isEmpty { target = (points, target.number + 1) } }
    func refresh(_ account: DeviceAccount) async {
        guard account.connected else { return clear() }
        let turn = UUID(); self.turn = turn; loading = true
        defer { if self.turn == turn { loading = false } }
        do {
            let latest = try await account.socialClient().landMap()
            guard self.turn == turn else { return }
            let first = answer == nil
            answer = latest; message = nil
            if first, let land = latest.land.first(where: { $0.who == "mine" }) ?? latest.land.first { show(land.ring) }
        } catch {
            guard self.turn == turn, !Task.isCancelled else { return }
            if (error as? WorkspaceError)?.requiresAccessRefresh == true { answer = nil }
            message = WorkspaceError.readMessage(error)
        }
    }
    func saved(_ land: SavedLand) {
        turn = UUID(); loading = false; answer = land.map; stopDrawing(); picked = land.landId; notice = "Your land is saved."
        if let ring = land.map.land.first(where: { $0.id == land.landId })?.ring { show(ring) }
    }
    func finishWalk() {
        guard let corners = walk?.corners, corners.count >= 3 else { stopDrawing(); message = "That walk was too short to make an outline. Try again, or tap the corners instead."; return }
        outline = LandOutline(corners: corners); walk = nil; mode = .tap; show(corners)
    }
}

struct LandMapTab: View {
    @EnvironmentObject var account: DeviceAccount
    @EnvironmentObject var place: AppPlace
    @Environment(\.scenePhase) private var phase
    @StateObject private var model = LandMapModel()
    @StateObject private var position = PhonePosition()
    @AppStorage("landMapAgreed") private var agreed = false
    @State private var saving = false
    @State private var listing = false
    @State private var session: UUID?
    var body: some View {
        NavigationStack {
            page
                .navigationTitle("Map").navigationBarTitleDisplayMode(.inline)
                .toolbar { SupportButton(); listButton }
                .sheet(isPresented: $saving) { form }
                .sheet(isPresented: $listing) { LandList(answer: model.answer) { land in model.picked = land.id; model.show(land.ring) } }
        }
        .task(id: account.sessionID) {
            // This also runs each time the tab comes back; only another person's sign-in starts over.
            if session != account.sessionID { session = account.sessionID; position.stop(); model.clear() }
            await model.refresh(account)
        }
        // Signing out clears the pictures of places looked at, too (LV4).
        .onChange(of: account.sessionID) { _, _ in if agreed { Task { try? await MLNOfflineStorage.shared.clearAmbientCache() } } }
        .onChange(of: place.tab) { _, tab in changed(tab) }
        .onChange(of: phase) { _, phase in changed(phase) }
        .onChange(of: model.mode) { _, mode in UIApplication.shared.isIdleTimerDisabled = mode == .walk }
        .onChange(of: position.refusals) { _, _ in refusedPosition() }
    }
    @ViewBuilder private var page: some View {
        if !account.connected { signedOut }
        else if let content = model.content {
            if agreed { map(content) } else { List { Section { Text(content.words.providers); Button("Show the map") { agreed = true } } } }
        }
    }
    @ToolbarContentBuilder private var listButton: some ToolbarContent {
        ToolbarItem(placement: .topBarTrailing) {
            if agreed, model.answer?.land.isEmpty == false { Button { listing = true } label: { Label("Land on the map", systemImage: "list.bullet") } }
        }
    }
    @ViewBuilder private var form: some View {
        if let answer = model.answer { LandForm(coops: answer.coops.filter(\.canAdd), outline: model.outline, words: model.content?.words.private ?? "") { model.saved($0) } }
    }
    private func changed(_ tab: AppPlace.Tab) {
        if tab == .map { followWalk() } else { position.stop() }
    }
    private func changed(_ phase: ScenePhase) {
        if phase == .background { position.stop() } else if phase == .active, place.tab == .map, !position.on { followWalk() }
    }
    private func refusedPosition() {
        if model.mode == .walk { model.stopDrawing() }
        model.message = "This app may not use your position. Allow it in Settings, or tap the corners instead."
    }
    private var signedOut: some View {
        List { Section {
            Text("See your land on a live map").font(.headline)
            Text("Draw it by tapping its corners, or by walking its edge. It stays private unless you choose to show it.").foregroundStyle(.secondary)
            Button("Sign in or create an account") { place.tab = .coops }
        } }
    }
    private func map(_ content: LandMapContent) -> some View {
        LandMapCanvas(model: model, content: content, here: position.last).ignoresSafeArea(edges: .horizontal)
            .overlay(alignment: .topTrailing) {
                VStack(alignment: .trailing, spacing: 10) {
                    control(position.on ? "Stop showing my position" : "Show my position", position.on ? "location.fill" : "location") {
                        if position.on, model.mode != .walk { position.stop() } else { model.message = nil; position.start(); follow() }
                    }
                    Button { model.photo.toggle() } label: { Text(model.photo ? "Street map" : "Aerial photo").font(.subheadline.weight(.semibold)).padding(.horizontal, 14).frame(minHeight: 48).background(.regularMaterial, in: RoundedRectangle(cornerRadius: 12)) }
                }.padding(12)
            }
            .safeAreaInset(edge: .bottom, spacing: 0) { panel(content) }
    }
    private func follow() { position.received = { [weak model, weak position] place in
        model?.show([LandPoint(lon: place.coordinate.longitude, lat: place.coordinate.latitude)])
        position?.received = nil
    } }
    private func control(_ name: String, _ symbol: String, action: @escaping () -> Void) -> some View {
        Button(action: action) { Image(systemName: symbol).font(.title3).frame(width: 48, height: 48).background(.regularMaterial, in: RoundedRectangle(cornerRadius: 12)) }.accessibilityLabel(name)
    }
    private func startWalk(_ content: LandMapContent) {
        model.message = nil; model.notice = nil; model.picked = nil; model.outline = LandOutline(); model.walk = LandWalk(content.walk); model.mode = .walk
        followWalk()
    }
    /// LV2: leaving the map pauses a walk, and coming back goes on with it.
    private func followWalk() {
        guard model.mode == .walk else { return }
        position.start()
        guard position.on else { return }
        var moved = false
        position.received = { [weak model] place in
            model?.walk?.add(.init(lon: place.coordinate.longitude, lat: place.coordinate.latitude, accuracy: place.horizontalAccuracy, at: place.timestamp.timeIntervalSince1970 * 1000))
            if !moved { moved = true; model?.show([LandPoint(lon: place.coordinate.longitude, lat: place.coordinate.latitude)]) }
        }
    }
    @ViewBuilder private func panel(_ content: LandMapContent) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            if let message = model.message { Text(message).foregroundStyle(.red); if model.answer == nil { Button("Try again") { Task { await model.refresh(account) } }.disabled(model.loading) } }
            switch model.mode {
            case .look: looking(content)
            case .tap: tapping(content)
            case .walk: walking(content)
            }
            if position.on { Text(content.words.location).font(.footnote).foregroundStyle(.secondary) }
        }
        .controlSize(.large).frame(maxWidth: .infinity, alignment: .leading).padding(16).background(.regularMaterial)
    }
    @ViewBuilder private func looking(_ content: LandMapContent) -> some View {
        if let notice = model.notice { Text(notice).font(.headline) }
        if let land = model.answer?.land.first(where: { $0.id == model.picked }) { Text(land.title).font(.headline); Text(land.about).font(.subheadline) }
        else if model.answer?.land.isEmpty == true { Text(content.words.empty) }
        if let hidden = model.answer?.hiddenWords { Text(hidden).font(.footnote).foregroundStyle(.secondary) }
        if model.answer != nil {
            HStack {
                Button("Draw my land") { model.message = nil; model.notice = nil; model.picked = nil; model.mode = .tap }.buttonStyle(.borderedProminent)
                Button("Walk the edge") { startWalk(content) }.buttonStyle(.bordered)
            }
        } else if model.loading { ProgressView("Loading your land…") }
    }
    @ViewBuilder private func tapping(_ content: LandMapContent) -> some View {
        Text(drawingWords(content))
        HStack {
            if model.outline.chosen != nil { Button("Remove corner") { model.outline.removeChosen() }.buttonStyle(.bordered) }
            else {
                Button("Use this outline") { saving = true }.buttonStyle(.borderedProminent).disabled(!ready)
                Button("Undo") { model.outline.undo() }.buttonStyle(.bordered).disabled(model.outline.corners.isEmpty)
            }
            Button("Cancel") { model.stopDrawing() }.buttonStyle(.bordered)
        }
    }
    @ViewBuilder private func walking(_ content: LandMapContent) -> some View {
        let weak = (position.last?.horizontalAccuracy ?? .infinity) > content.walk.accuracyMetres
        Text(weak ? content.words.walkWeak : content.words.walkStart)
        if let walk = model.walk, walk.path.count > 1 { Text("\(Int(walk.metres.rounded())) m walked").font(.headline) }
        Text(content.words.walkNote).font(.footnote).foregroundStyle(.secondary)
        HStack {
            Button("I’m back at the start") { position.stop(); model.finishWalk() }.buttonStyle(.borderedProminent).disabled((model.walk?.path.count ?? 0) < 3)
            Button("Cancel") { position.stop(); model.stopDrawing() }.buttonStyle(.bordered)
        }
    }
    private func drawingWords(_ content: LandMapContent) -> String {
        if model.outline.chosen != nil { return "Tap its new place, or remove it." }
        return model.zoom < content.drawZoom && model.outline.corners.isEmpty ? content.words.zoom : model.outline.words
    }
    private var ready: Bool { if case .ready = model.outline.verdict { return true }; return false }
}

private struct LandList: View {
    @Environment(\.dismiss) private var dismiss
    let answer: LandMapAnswer?
    let show: (LandMapAnswer.Land) -> Void
    var body: some View {
        NavigationStack {
            List {
                ForEach(answer?.land ?? []) { land in
                    Button { show(land); dismiss() } label: { VStack(alignment: .leading, spacing: 4) { Text(land.title).font(.headline).foregroundStyle(.primary); Text(land.about).font(.subheadline).foregroundStyle(.secondary) } }
                }
                if let hidden = answer?.hiddenWords { Text(hidden).foregroundStyle(.secondary) }
            }.navigationTitle("Land on the map").toolbar { Button("Done") { dismiss() } }
        }
    }
}

/// LV3: four answers, nothing assumed.
private struct LandForm: View {
    @EnvironmentObject var account: DeviceAccount
    @Environment(\.dismiss) private var dismiss
    let coops: [LandMapAnswer.Coop]
    let outline: LandOutline
    let words: String
    let done: (SavedLand) -> Void
    @State private var name = ""
    @State private var land = ""
    @State private var coop: String? = ""
    @State private var confirmed = false
    @State private var outside = false
    @State private var attempt: LandAttempt?
    @State private var busy = false
    @State private var problem: String?
    var body: some View {
        NavigationStack {
            Form {
                if let problem { Section { Text(problem).foregroundStyle(.red) } }
                Group {
                    Section { TextField("What do you call it?", text: $name) }
                    Section("What is it today?") { Picker("What is it today?", selection: $land) { Text("Mostly woods").tag("woods"); Text("A field or a yard").tag("open") }.pickerStyle(.inline).labelsHidden() }
                    if !coops.isEmpty {
                        Section { Picker("Which co-op?", selection: $coop) {
                            if coop == "" { Text("Choose").tag(String?.some("")) }
                            ForEach(coops) { Text($0.name).tag(String?.some($0.id)) }
                            Text("Start a private one").tag(String?.none)
                        } }
                    }
                    Section {
                        Toggle("This is my land, or I have the owner’s permission to plan it.", isOn: $confirmed)
                        Toggle("Let VergeCommon send this land’s location to outside services when I ask for something that needs it, such as a field plan or a satellite search.", isOn: $outside)
                    } footer: { Text(words + (coop == nil ? " This starts a private co-op with only you in it, named after your land." : "")) }
                }.disabled(attempt != nil)
                Section {
                    if !missing.isEmpty { Text("Still needed: \(missing.joined(separator: ", "))").foregroundStyle(.secondary) }
                    Button(attempt == nil ? "Save my land" : "Try again") { Task { await save() } }.disabled(busy || !missing.isEmpty)
                    if busy { ProgressView() }
                }
            }
            .navigationTitle("About this land").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Back") { dismiss() }.disabled(busy) } }
            .interactiveDismissDisabled(busy || attempt != nil)
            .onAppear { if coop == "" { coop = coops.isEmpty ? nil : coops.count == 1 ? coops[0].id : "" } }
        }
    }
    private var missing: [String] {
        [(name.trimmingCharacters(in: .whitespaces).isEmpty, "a name"), (land.isEmpty, "woods or field"), (coop == "", "a co-op"), (!confirmed, "your confirmation")].filter(\.0).map(\.1)
    }
    private func save() async {
        guard !busy else { return }
        busy = true; problem = nil; defer { busy = false }
        do {
            let current = try attempt ?? LandAttempt(name: name, land: land, coopId: coop, outline: outline, confirmed: confirmed, outside: outside)
            attempt = current
            done(try await account.socialClient().addLand(current)); dismiss()
        } catch {
            // Refused means nothing is in doubt, so the answers can change. No answer keeps the same request.
            if let error = error as? WorkspaceError, error.isDefiniteRefusal { attempt = nil }
            problem = attempt == nil ? error.localizedDescription : "No answer, so your land may already be saved. Try again to check; it is never added twice."
        }
    }
}

/// MapLibre with the website's street map and the shared colors.
private struct LandMapCanvas: UIViewRepresentable {
    @ObservedObject var model: LandMapModel
    let content: LandMapContent
    let here: CLLocation?
    func makeCoordinator() -> Coordinator { Coordinator(model, content) }
    func makeUIView(context: Context) -> MLNMapView {
        let map = MLNMapView(frame: .zero, styleURL: URL(string: content.streetStyle))
        map.delegate = context.coordinator; map.attributionButtonPosition = .topLeft; map.logoView.isHidden = true; map.accessibilityIdentifier = "land-map"
        // The phone's part of the world, from its time zone alone.
        map.setCenter(CLLocationCoordinate2D(latitude: 38, longitude: Double(TimeZone.current.secondsFromGMT()) / 240), zoomLevel: 2.5, animated: false)
        let tap = UITapGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.tapped))
        for other in map.gestureRecognizers ?? [] where (other as? UITapGestureRecognizer)?.numberOfTapsRequired == 2 { tap.require(toFail: other) }
        map.addGestureRecognizer(tap)
        return map
    }
    func updateUIView(_ map: MLNMapView, context: Context) { context.coordinator.draw(map, here: here) }

    @MainActor final class Coordinator: NSObject, @preconcurrency MLNMapViewDelegate {
        private let model: LandMapModel, content: LandMapContent
        private var here: CLLocation?, target = 0
        init(_ model: LandMapModel, _ content: LandMapContent) { self.model = model; self.content = content }
        private func color(_ hex: String) -> UIColor { let n = Int(hex.dropFirst(), radix: 16) ?? 0; return UIColor(red: CGFloat(n >> 16) / 255, green: CGFloat(n >> 8 & 255) / 255, blue: CGFloat(n & 255) / 255, alpha: 1) }
        private func at(_ p: LandPoint) -> CLLocationCoordinate2D { CLLocationCoordinate2D(latitude: p.lat, longitude: p.lon) }
        private func polygon(_ rings: [[LandPoint]], _ attributes: [String: Any] = [:]) -> MLNPolygonFeature? {
            guard let outer = rings.first, outer.count > 3 else { return nil }
            let shape = MLNPolygonFeature(coordinates: outer.map(at), count: UInt(outer.count), interiorPolygons: rings.dropFirst().map { MLNPolygon(coordinates: $0.map(at), count: UInt($0.count)) })
            shape.attributes = attributes; return shape
        }
        func mapView(_ map: MLNMapView, didFinishLoading style: MLNStyle) {
            func source(_ id: String) -> MLNShapeSource { let made = MLNShapeSource(identifier: id, shape: nil, options: nil); style.addSource(made); return made }
            let land = source("land"), corridor = source("corridor"), draft = source("draft"), corners = source("corners"), me = source("me")
            let c = content.colors
            let who = NSExpression(forMLNMatchingKey: NSExpression(forKeyPath: "who"), in: [NSExpression(forConstantValue: "mine"): NSExpression(forConstantValue: color(c.mine)), NSExpression(forConstantValue: "record"): NSExpression(forConstantValue: color(c.record))], default: NSExpression(forConstantValue: color(c.shown)))
            func fill(_ id: String, _ from: MLNShapeSource, _ paint: NSExpression, _ opacity: Double) { let layer = MLNFillStyleLayer(identifier: id, source: from); layer.fillColor = paint; layer.fillOpacity = NSExpression(forConstantValue: opacity); style.addLayer(layer) }
            func line(_ id: String, _ from: MLNShapeSource, _ paint: NSExpression, _ width: Double) { let layer = MLNLineStyleLayer(identifier: id, source: from); layer.lineColor = paint; layer.lineWidth = NSExpression(forConstantValue: width); layer.lineJoin = NSExpression(forConstantValue: "round"); style.addLayer(layer) }
            func dot(_ id: String, _ from: MLNShapeSource, _ paint: NSExpression, _ radius: Double, _ edge: UIColor) { let layer = MLNCircleStyleLayer(identifier: id, source: from); layer.circleColor = paint; layer.circleRadius = NSExpression(forConstantValue: radius); layer.circleStrokeColor = NSExpression(forConstantValue: edge); layer.circleStrokeWidth = NSExpression(forConstantValue: 3); style.addLayer(layer) }
            fill("land-fill", land, who, 0.25); fill("land-corridor", corridor, NSExpression(forConstantValue: color(c.corridor)), 0.55)
            line("land-halo", land, NSExpression(forConstantValue: color(c.line)), 5); line("land-line", land, who, 2.5)
            let name = MLNSymbolStyleLayer(identifier: "land-name", source: land)
            name.text = NSExpression(forKeyPath: "name"); name.textFontNames = NSExpression(forConstantValue: ["Noto Sans Regular"]); name.textFontSize = NSExpression(forConstantValue: 14)
            name.textColor = NSExpression(forConstantValue: UIColor.black); name.textHaloColor = NSExpression(forConstantValue: UIColor.white); name.textHaloWidth = NSExpression(forConstantValue: 2); name.minimumZoomLevel = 12
            style.addLayer(name)
            fill("draft-fill", draft, NSExpression(forConstantValue: color(c.draft)), 0.15); line("draft-halo", draft, NSExpression(forConstantValue: color(c.line)), 6); line("draft-line", draft, NSExpression(forConstantValue: color(c.draft)), 3)
            dot("corner", corners, NSExpression(forMLNMatchingKey: NSExpression(forKeyPath: "chosen"), in: [NSExpression(forConstantValue: "yes"): NSExpression(forConstantValue: color(c.draft))], default: NSExpression(forConstantValue: UIColor.white)), 8, color(c.draft))
            dot("me", me, NSExpression(forConstantValue: UIColor.systemBlue), 8, .white)
            draw(map, here: here)
        }
        func mapView(_ map: MLNMapView, regionDidChangeAnimated animated: Bool) { let zoom = map.zoomLevel; Task { @MainActor in if model.zoom != zoom { model.zoom = zoom } } }
        func draw(_ map: MLNMapView, here: CLLocation?) {
            self.here = here
            // Not before the map has a size, or it cannot tell what fits.
            if target != model.target.number, map.bounds.width > 0, map.style != nil { target = model.target.number; move(map) }
            guard let style = map.style, let land = style.source(withIdentifier: "land") as? MLNShapeSource else { return }
            func set(_ id: String, _ shapes: [MLNShape & MLNFeature]) { (style.source(withIdentifier: id) as? MLNShapeSource)?.shape = MLNShapeCollectionFeature(shapes: shapes) }
            land.shape = MLNShapeCollectionFeature(shapes: (model.answer?.land ?? []).compactMap { polygon([$0.ring], ["id": $0.id, "who": $0.who, "name": $0.name]) })
            set("corridor", (model.answer?.corridor ?? []).compactMap { polygon($0.rings) })
            let line = model.walk?.points ?? model.outline.corners
            var draft: [MLNShape & MLNFeature] = []
            if model.mode == .tap, let shape = polygon([model.outline.ring]) { draft = [shape] }
            else if line.count > 1 { draft = [MLNPolylineFeature(coordinates: line.map(at), count: UInt(line.count))] }
            set("draft", draft)
            set("corners", model.mode == .tap ? model.outline.corners.enumerated().map { i, p in let point = MLNPointFeature(); point.coordinate = at(p); point.attributes = ["chosen": i == model.outline.chosen ? "yes" : "no"]; return point } : [])
            set("me", here.map { place in let point = MLNPointFeature(); point.coordinate = place.coordinate; return [point] } ?? [])
            // The photo's source exists only after its button is pressed (DP1).
            if model.photo, style.layer(withIdentifier: "photo") == nil, let below = style.layer(withIdentifier: "land-fill") {
                let source = MLNRasterTileSource(identifier: "photo", tileURLTemplates: [content.photoTiles], options: [.tileSize: 256, .maximumZoomLevel: content.photoZoom, .attributionInfos: [MLNAttributionInfo(title: NSAttributedString(string: content.photoCredit), url: nil)]])
                style.addSource(source); style.insertLayer(MLNRasterStyleLayer(identifier: "photo", source: source), below: below)
            }
            style.layer(withIdentifier: "photo")?.isVisible = model.photo
        }
        private func move(_ map: MLNMapView) {
            let points = model.target.points
            guard let first = points.first else { return }
            if points.count == 1 { map.setCenter(at(first), zoomLevel: max(map.zoomLevel, content.landZoom), animated: true); return }
            let x = points.map(\.lon), y = points.map(\.lat)
            let bounds = MLNCoordinateBounds(sw: CLLocationCoordinate2D(latitude: y.min()!, longitude: x.min()!), ne: CLLocationCoordinate2D(latitude: y.max()!, longitude: x.max()!))
            let camera = map.cameraThatFitsCoordinateBounds(bounds, edgePadding: UIEdgeInsets(top: 60, left: 50, bottom: 60, right: 50))
            map.setCamera(camera, animated: true)
        }
        @objc func tapped(_ gesture: UITapGestureRecognizer) {
            guard let map = gesture.view as? MLNMapView else { return }
            let spot = gesture.location(in: map)
            switch model.mode {
            case .walk: return
            case .look:
                let id = map.visibleFeatures(at: spot, styleLayerIdentifiers: ["land-fill"]).first?.attribute(forKey: "id") as? String
                model.notice = nil; model.picked = id
            case .tap:
                let near = model.outline.corners.indices.map { ($0, map.convert(at(model.outline.corners[$0]), toPointTo: map)) }.map { ($0.0, hypot($0.1.x - spot.x, $0.1.y - spot.y)) }.min { $0.1 < $1.1 }
                if model.outline.chosen == nil, let near, near.1 < 24 { model.outline.chosen = near.0; return }
                guard map.zoomLevel >= content.drawZoom else { return }
                let c = map.convert(spot, toCoordinateFrom: map)
                model.outline.tap(LandPoint(lon: c.longitude, lat: c.latitude))
            }
        }
    }
}
