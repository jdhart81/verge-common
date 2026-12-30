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
    /// Whose land this holds. Another person's sign-in starts it empty.
    var shownFor: UUID?
    static let lastVisit = "No signal. This is the map from your last visit."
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
    /// The person's marks and the last map, on this phone (FB1 to FB6 in FieldBook.swift).
    @Published private(set) var book: FieldBook?
    @Published private(set) var sending = false
    /// What is being drawn: land, or one of the person's own marks.
    @Published var marking: FieldMark.Kind?
    @Published var editing: FieldMark?
    /// The land whose slope and water are on the map, and the one being read.
    @Published var ground: String?
    @Published private(set) var reading = false
    /// The box on the screen, for saving it.
    var view: MLNCoordinateBounds?
    private let folder = FieldBookFolder.onThisPhone
    /// The picked land, or the person's first: what "Slope and water" and "Save this area" are about.
    var subject: LandMapAnswer.Land? { answer?.land.first { $0.id == picked } ?? answer?.land.first { $0.who == "mine" } }
    var terrain: LandTerrain? { ground.flatMap { id in answer?.land.first { $0.id == id } }.flatMap { book?.terrain(for: $0) } }
    func showGround(_ land: LandMapAnswer.Land) { ground = land.id; picked = land.id; notice = nil; show(land.ring) }
    /// LT7: only after the person has read what is asked of whom, and pressed.
    func readGround(_ land: LandMapAnswer.Land, _ account: DeviceAccount) async {
        guard !reading, let session = account.bookSession else { return }
        reading = true; message = nil; defer { reading = false }
        do {
            let made = try await account.socialClient().terrain(land.id)
            guard account.bookSession == session else { return }
            change { $0.keep(made, for: land) }
            if book?.terrain(for: land) != nil { showGround(land) }
        } catch { if account.bookSession == session { message = WorkspaceError.readMessage(error) } }
    }
    func clear() { ground = nil; reading = false; turn = UUID(); book = nil; sending = false; answer = nil; loading = false; message = nil; notice = nil; picked = nil; stopDrawing(); target = ([], target.number) }
    func stopDrawing() { mode = .look; outline = LandOutline(); walk = nil; marking = nil; editing = nil }
    private func keep(_ next: FieldBook) throws {
        guard let folder else { throw FieldBookError.storage }
        try folder.save(next); book = next
    }
    /// With no signal: what this phone already holds for this sign-in.
    func openBook(_ account: DeviceAccount) {
        guard book == nil, let session = account.bookSession else { return }
        do { book = try folder?.open(session: session) } catch { message = error.localizedDescription }
        if answer == nil, let map = book?.map { answer = map; if let land = map.land.first(where: { $0.who == "mine" }) ?? map.land.first { show(land.ring) } }
    }
    func save(_ mark: FieldMark) throws {
        guard var next = book else { throw FieldBookError.refused("Open the map once with signal first, so this phone knows whose marks these are.") }
        try next.save(mark); try keep(next)
        let points = mark.points; stopDrawing(); picked = mark.id; show(points)
        notice = content?.words.markWaiting
    }
    func remove(_ id: String) { change { $0.remove(id) }; if picked == id { picked = nil } }
    func change(_ work: (inout FieldBook) -> Void) {
        guard var next = book else { return }
        work(&next)
        do { try keep(next) } catch { message = error.localizedDescription }
    }
    /// FB2: called only by a press: saving, removing, choosing between copies, or Send.
    func send(_ account: DeviceAccount) async {
        guard !sending, account.connected, let session = account.bookSession else { return }
        sending = true; defer { sending = false }
        do {
            while let changes = book?.changes, !changes.isEmpty {
                let answers = try await account.socialClient().sendMarks(changes)
                guard account.bookSession == session, var next = book else { return }
                let before = next; next.settle(changes, answers); try keep(next)
                if next == before { break }
            }
            message = nil
            if book?.unsent == 0, notice != nil { notice = "Your mark is saved." }
        } catch {
            guard account.bookSession == session else { return }
            if (error as? WorkspaceError)?.requiresAccessRefresh == true || error is FieldBookError { message = error.localizedDescription }
        }
    }
    func show(_ points: [LandPoint]) { if !points.isEmpty { target = (points, target.number + 1) } }
    func refresh(_ account: DeviceAccount) async {
        guard account.connected else { return clear() }
        let turn = UUID(); self.turn = turn; loading = true
        defer { if self.turn == turn { loading = false } }
        openBook(account)
        do {
            let client = account.socialClient()
            async let map = client.landMap()
            async let marks = client.marks()
            let (latest, mine) = try await (map, marks)
            if book == nil {
                let owner = try await account.evidenceClient().identity().id
                guard self.turn == turn else { return }
                book = try folder?.open(owner: owner)
            }
            guard self.turn == turn else { return }
            let first = answer == nil
            answer = latest; message = nil
            change { $0.session = account.bookSession; $0.map = latest; $0.refresh(mine) }
            if first, let land = latest.land.first(where: { $0.who == "mine" }) ?? latest.land.first { show(land.ring) }
        } catch {
            guard self.turn == turn, !Task.isCancelled else { return }
            if (error as? WorkspaceError)?.requiresAccessRefresh == true { answer = nil; book = nil }
            message = answer != nil && (error as? WorkspaceError)?.requiresAccessRefresh != true ? Self.lastVisit : WorkspaceError.readMessage(error)
        }
    }
    func saved(_ land: SavedLand) {
        turn = UUID(); loading = false; answer = land.map; stopDrawing(); picked = land.landId; notice = "Your land is saved."
        change { $0.map = land.map }
        if let ring = land.map.land.first(where: { $0.id == land.landId })?.ring { show(ring) }
    }
    func finishWalk() {
        let line = marking == .line
        guard let corners = line ? walk?.line : walk?.corners, corners.count >= (line ? 2 : 3) else { stopDrawing(); message = "That walk was too short to make an outline. Try again, or tap the corners instead."; return }
        outline = LandOutline(corners: corners); walk = nil; mode = .tap; show(corners)
    }
    func start(_ kind: FieldMark.Kind, _ mark: FieldMark? = nil) {
        stopDrawing(); message = nil; notice = nil; picked = nil
        marking = kind; editing = mark; mode = .tap
        if let mark { outline = LandOutline(corners: mark.points); show(mark.points) }
    }
    /// A tap, or the phone's own position: one place for a tree or a place, the next one for a line or an area.
    func add(_ point: LandPoint) {
        if marking?.single == true { outline = LandOutline(corners: [point.rounded]) } else { outline.tap(point) }
    }
    var ready: Bool {
        switch marking {
        case nil, .area: if case .ready = outline.verdict { return true }; return false
        case let kind?: return outline.corners.count >= kind.least
        }
    }
    var drawingWords: String {
        guard let content else { return "" }
        if outline.chosen != nil, marking?.single != true { return "Tap its new place, or remove it." }
        if zoom < content.drawZoom, outline.corners.isEmpty { return marking == nil ? content.words.zoom : "Zoom in, then tap the place. Or use your position." }
        switch marking {
        case nil, .area: return outline.words
        case .tree, .point: return outline.corners.isEmpty ? (marking == .tree ? "Tap where the tree stands, or stand by it and use your position." : "Tap the place, or stand there and use your position.") : "Tap again to move it."
        case .line: return outline.corners.count < 2 ? (outline.corners.isEmpty ? "Tap where the line starts." : "Tap the next place along the line.") : "\(outline.corners.count) places, \(FieldMark.length(FieldMark.metres(outline.corners), at: outline.corners.first)). Tap to go on."
        }
    }
}

struct LandMapTab: View {
    @EnvironmentObject var account: DeviceAccount
    @EnvironmentObject var place: AppPlace
    @Environment(\.scenePhase) private var phase
    @ObservedObject var model: LandMapModel
    @StateObject private var position = PhonePosition()
    @EnvironmentObject private var areas: SavedAreas
    @AppStorage("landMapAgreed") private var agreed = false
    @State private var saving = false
    @State private var listing = false
    @State private var asking: LandMapAnswer.Land?
    @State private var inviting: [HomeCoop]?
    @Environment(\.dynamicTypeSize) private var letters
    var body: some View {
        NavigationStack {
            page
                .navigationTitle("Map of my land").navigationBarTitleDisplayMode(.inline)
                .toolbar { SupportButton(back: true); listButton }
                .sheet(isPresented: $saving) { form }
                .alert("Slope and water", isPresented: Binding(get: { asking != nil }, set: { if !$0 { asking = nil } }), presenting: asking) { land in
                    Button("Read the ground") { Task { await model.readGround(land, account) } }
                    Button("Cancel", role: .cancel) { }
                } message: { _ in Text(model.content?.words.terrain ?? "") }
                .sheet(isPresented: Binding(get: { inviting != nil }, set: { if !$0 { inviting = nil } })) { InviteNeighbor(coops: inviting ?? []) }
                .sheet(isPresented: $listing) { MapList(model: model, areas: areas) { model.start($0.kind, $0) } }
        }
        .task(id: account.sessionID) {
            // This also runs each time the tab comes back; only another person's sign-in starts over.
            if model.shownFor != account.sessionID { model.shownFor = account.sessionID; position.stop(); model.clear() }
            await model.refresh(account)
        }
        .onAppear { if agreed, let content = model.content { areas.open(content.offline) } }
        .onChange(of: place.tab) { _, _ in changed() }
        .onDisappear { position.stop() }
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
            if agreed, model.answer?.land.isEmpty == false || model.book?.shown.isEmpty == false || !areas.list.isEmpty { Button { listing = true } label: { Label("On the map", systemImage: "list.bullet") } }
        }
    }
    @ViewBuilder private var form: some View {
        if let kind = model.marking {
            MarkForm(mark: {
                var mark = model.editing ?? FieldMark(kind: kind, points: []); mark.points = model.outline.corners; return mark
            }(), isNew: model.editing == nil, words: model.content?.words.marks ?? "") { mark in
                position.stop(); try model.save(mark); Task { await model.send(account) }
            }
        } else if let answer = model.answer { LandForm(coops: answer.coops.filter(\.canAdd), outline: model.outline, words: model.content?.words.private ?? "") { model.saved($0) } }
    }
    private var open: Bool { place.tab == .coops && place.page == .map }
    private func changed() {
        if open { followWalk() } else { position.stop() }
    }
    private func changed(_ phase: ScenePhase) {
        if phase == .background { position.stop() } else if phase == .active, open, !position.on { followWalk() }
    }
    private func refusedPosition() {
        if model.mode == .walk { model.stopDrawing() }
        model.message = "This app may not use your position. Allow it in Settings, or tap the corners instead."
    }
    private var signedOut: some View {
        List { Section { ValleyHeader(title: "See your land on a live map") }
          Section {
            Text("Draw it by tapping its corners, or by walking its edge. It stays private unless you choose to show it.").foregroundStyle(.secondary)
            Button { place.tab = .coops } label: { Text("Sign in or create an account").frame(maxWidth: .infinity, minHeight: 32) }.buttonStyle(.borderedProminent).foregroundStyle(Color.onVerge)
        } }.onPaper()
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
            .safeAreaInset(edge: .bottom, spacing: 0) {
                // With very large text the panel scrolls, so the map keeps its half of the screen.
                if letters.isAccessibilitySize { ScrollView { panel(content) }.frame(maxHeight: 380).background(.regularMaterial) } else { panel(content) }
            }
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
    /// The phone's position as the next place, once it is good enough. The position stays on so the next press is quick.
    private func addHere(_ content: LandMapContent) {
        model.message = nil
        func good(_ place: CLLocation) -> Bool { place.horizontalAccuracy >= 0 && place.horizontalAccuracy <= content.walk.accuracyMetres && abs(place.timestamp.timeIntervalSinceNow) < 15 }
        func use(_ place: CLLocation) {
            let point = LandPoint(lon: place.coordinate.longitude, lat: place.coordinate.latitude)
            model.add(point); model.show([point])
        }
        if position.on, let last = position.last, good(last) { return use(last) }
        if !position.on { position.start() }
        guard position.on else { return }
        model.message = content.words.walkWeak
        position.received = { [weak position, weak model] place in
            guard good(place), model?.mode == .tap else { return }
            position?.received = nil; model?.message = nil; use(place)
        }
    }
    private func saveArea(_ content: LandMapContent) {
        guard let view = model.view else { return }
        let land = model.subject
        areas.open(content.offline); areas.save(view, name: land.map { "Around \($0.title)" } ?? "Map area", content)
    }
    @ViewBuilder private func picked(_ entry: FieldBook.Entry) -> some View {
        Text(entry.mark.title).font(.headline); Text(entry.mark.about).font(.subheadline)
        if !entry.mark.note.isEmpty { Text(entry.mark.note).font(.subheadline) }
        HStack { Button("Change") { model.start(entry.mark.kind, entry.mark) }; Button("Remove", role: .destructive) { model.remove(entry.id); Task { await model.send(account) } }; Button("Done") { model.picked = nil; model.notice = nil } }.buttonStyle(.bordered).controlSize(.regular)
    }
    /// Marks not yet on the server, and copies to choose between.
    @ViewBuilder private func waiting(_ content: LandMapContent) -> some View {
        if let entry = model.book?.conflicts.first {
            Text(content.words.markConflict).font(.subheadline)
            Text("Yours: \(entry.state == .removing ? "removed" : entry.mark.title)\(entry.mark.note.isEmpty || entry.state == .removing ? "" : ", \(entry.mark.note)")").font(.subheadline)
            Text("The other: \(entry.other.map { $0.note.isEmpty ? $0.title : "\($0.title), \($0.note)" } ?? "removed")").font(.subheadline)
            HStack {
                Button("Keep mine") { model.change { $0.keepMine(entry.id) }; Task { await model.send(account) } }
                Button("Use the other") { model.change { $0.useOther(entry.id) } }
            }.buttonStyle(.bordered).controlSize(.regular)
        }
        if let book = model.book, !book.waiting.isEmpty, !model.sending {
            let n = book.waiting.count
            Button(n == 1 ? "Send 1 change" : "Send \(n) changes") { model.change { $0.retryProblems() }; Task { await model.send(account); if model.book?.changes.isEmpty == false { model.message = "No answer. Your marks are safe on this phone. Try again when you have signal." } } }.buttonStyle(.bordered)
        } else if model.sending { ProgressView("Sending your marks…") }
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
            if let message = model.message { Text(message).foregroundStyle(message == LandMapModel.lastVisit ? Color.secondary : .red); if model.answer == nil { Button("Try again") { Task { await model.refresh(account) } }.disabled(model.loading) } }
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
        if let land = model.answer?.land.first(where: { $0.id == model.picked }) {
            // The ground's figures take the place of whose land it is, so the map keeps its room.
            Text(land.title).font(.headline); if model.terrain == nil || model.picked != model.ground { Text(land.about).font(.subheadline) }
        }
        else if model.answer?.land.isEmpty == true { Text(content.words.empty) }
        if let terrain = model.terrain, model.picked == model.ground { groundWords(terrain) }
        else if let sides = askNext?.sides { Text(sides).font(.footnote) }
        if let hidden = model.answer?.hiddenWords { Text(hidden).font(.footnote).foregroundStyle(.secondary) }
        let open = model.picked.flatMap { id in model.book?.shown.first { $0.id == id } }
        if let open { picked(open) }
        waiting(content)
        // While a mark is open its own buttons are enough, and the map keeps its room.
        if model.answer != nil, open == nil {
            // Side by side while the letters fit, one above the other with large text.
            let layout = letters.isAccessibilitySize ? AnyLayout(VStackLayout(spacing: 8)) : AnyLayout(HStackLayout(spacing: 8))
            layout {
                Button { model.message = nil; model.notice = nil; model.picked = nil; model.mode = .tap } label: { Label("Draw my land", systemImage: "hand.draw.fill").frame(maxWidth: .infinity) }.buttonStyle(.borderedProminent).foregroundStyle(Color.onVerge)
                Button { startWalk(content) } label: { Label("Walk the edge", systemImage: "figure.walk").frame(maxWidth: .infinity) }.buttonStyle(.bordered)
            }.lineLimit(1).minimumScaleFactor(0.8)
            layout {
                Menu { ForEach(FieldMark.Kind.allCases) { kind in Button(kind.label) { model.start(kind) } } } label: { ToolTile(name: "Mark…", symbol: "mappin.and.ellipse") }.accessibilityLabel("Mark…")
                Button { saveArea(content) } label: { ToolTile(name: "Save this area", symbol: "arrow.down.circle") }.accessibilityLabel("Save this area")
                groundButton
                if let land = askNext { Button { Task { await invite(land) } } label: { ToolTile(name: "Invite that neighbor", symbol: "person.badge.plus") }.accessibilityLabel("Invite that neighbor") }
            }.buttonStyle(.plain)
            if let area = areas.list.first(where: { !$0.done }) { ProgressView(value: area.share) { Text("Saving the map for no signal").font(.footnote) } }
            if let words = areas.message { Text(words).font(.footnote) }
        } else if model.answer == nil, model.loading { ProgressView("Loading your land…") }
    }
    /// The picked land, while its corridor sides are on the screen (MP7).
    private var askNext: LandMapAnswer.Land? {
        model.terrain != nil && model.picked == model.ground ? nil : model.answer?.land.first { $0.id == model.picked && $0.sides?.isEmpty == false }
    }
    /// GP3: the words name the co-op and nothing about whose land is next.
    private func invite(_ land: LandMapAnswer.Land) async {
        do {
            let able = try await account.socialClient().feed().open.filter { $0.id == land.coopId && ($0.invite.message != nil || $0.invite.invitation) }
            if able.isEmpty { model.message = "Ask a steward of \(land.coopName) for an invitation. This co-op is private." } else { inviting = able }
        } catch { model.message = WorkspaceError.readMessage(error) }
    }
    @ViewBuilder private func groundWords(_ terrain: LandTerrain) -> some View {
        ForEach((terrain.words ?? []).prefix(2), id: \.self) { Text($0).font(.subheadline) }
        Text(terrain.short ?? terrain.note).font(.footnote).foregroundStyle(.secondary)
    }
    @ViewBuilder private var groundButton: some View {
        if model.reading { ProgressView("Reading the ground…") }
        else if model.terrain != nil { Button { model.ground = nil } label: { ToolTile(name: "Hide slope and water", symbol: "mountain.2.fill") }.accessibilityLabel("Hide slope and water") }
        else if let land = model.subject, land.who == "mine" {
            Button { if model.book?.terrain(for: land) != nil { model.showGround(land) } else { asking = land } } label: { ToolTile(name: "Slope and water", symbol: "mountain.2") }.accessibilityLabel("Slope and water")
        }
    }
    @ViewBuilder private func tapping(_ content: LandMapContent) -> some View {
        Text(model.drawingWords)
        if model.marking != nil {
            HStack {
                Button("Use my position") { addHere(content) }.buttonStyle(.bordered)
                if model.marking?.single == false, model.outline.corners.isEmpty { Button("Walk it instead") { startWalk(content) }.buttonStyle(.bordered) }
            }
        }
        HStack {
            if model.outline.chosen != nil, model.marking?.single != true { Button("Remove corner") { model.outline.removeChosen() }.buttonStyle(.bordered) }
            else {
                Button(model.marking == nil ? "Use this outline" : "Next") { saving = true }.buttonStyle(.borderedProminent).disabled(!model.ready)
                if model.marking?.single != true { Button("Undo") { model.outline.undo() }.buttonStyle(.bordered).disabled(model.outline.corners.isEmpty) }
            }
            Button("Cancel") { position.stop(); model.stopDrawing() }.buttonStyle(.bordered)
        }
    }
    @ViewBuilder private func walking(_ content: LandMapContent) -> some View {
        let weak = (position.last?.horizontalAccuracy ?? .infinity) > content.walk.accuracyMetres
        Text(weak ? content.words.walkWeak : content.words.walkStart)
        if let walk = model.walk, walk.path.count > 1 { Text("\(Int(walk.metres.rounded())) m walked").font(.headline) }
        Text(content.words.walkNote).font(.footnote).foregroundStyle(.secondary)
        HStack {
            Button(model.marking == .line ? "I’m at the end" : "I’m back at the start") { position.stop(); model.finishWalk() }.buttonStyle(.borderedProminent).disabled((model.walk?.path.count ?? 0) < (model.marking == .line ? 2 : 3))
            Button("Cancel") { position.stop(); model.stopDrawing() }.buttonStyle(.bordered)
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
                    Section("What is it today?") { Picker("What is it today?", selection: $land) { Text("Mostly woods").tag("woods"); Text("Open ground, a field or a yard").tag("open") }.pickerStyle(.inline).labelsHidden() }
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
        private var here: CLLocation?, target = 0, terrain: LandTerrain?, groundDrawn = false
        init(_ model: LandMapModel, _ content: LandMapContent) { self.model = model; self.content = content }
        private func color(_ hex: String) -> UIColor { let n = Int(hex.dropFirst(), radix: 16) ?? 0; return UIColor(red: CGFloat(n >> 16) / 255, green: CGFloat(n >> 8 & 255) / 255, blue: CGFloat(n & 255) / 255, alpha: 1) }
        private func at(_ p: LandPoint) -> CLLocationCoordinate2D { CLLocationCoordinate2D(latitude: p.lat, longitude: p.lon) }
        private func polygon(_ rings: [[LandPoint]], _ attributes: [String: Any] = [:]) -> MLNPolygonFeature? {
            guard let outer = rings.first, outer.count > 3 else { return nil }
            let shape = MLNPolygonFeature(coordinates: outer.map(at), count: UInt(outer.count), interiorPolygons: rings.dropFirst().map { MLNPolygon(coordinates: $0.map(at), count: UInt($0.count)) })
            shape.attributes = attributes; return shape
        }
        func mapView(_ map: MLNMapView, didFinishLoading style: MLNStyle) {
            groundDrawn = false
            func source(_ id: String) -> MLNShapeSource { let made = MLNShapeSource(identifier: id, shape: nil, options: nil); style.addSource(made); return made }
            let land = source("land"), corridor = source("corridor"), draft = source("draft"), corners = source("corners"), me = source("me")
            let c = content.colors
            let who = NSExpression(forMLNMatchingKey: NSExpression(forKeyPath: "who"), in: [NSExpression(forConstantValue: "mine"): NSExpression(forConstantValue: color(c.mine)), NSExpression(forConstantValue: "record"): NSExpression(forConstantValue: color(c.record))], default: NSExpression(forConstantValue: color(c.shown)))
            func fill(_ id: String, _ from: MLNShapeSource, _ paint: NSExpression, _ opacity: Double) { let layer = MLNFillStyleLayer(identifier: id, source: from); layer.predicate = NSPredicate(format: "$geometryType == 'Polygon'"); layer.fillColor = paint; layer.fillOpacity = NSExpression(forConstantValue: opacity); style.addLayer(layer) }
            func line(_ id: String, _ from: MLNShapeSource, _ paint: NSExpression, _ width: Double) { let layer = MLNLineStyleLayer(identifier: id, source: from); layer.lineColor = paint; layer.lineWidth = NSExpression(forConstantValue: width); layer.lineJoin = NSExpression(forConstantValue: "round"); style.addLayer(layer) }
            func dot(_ id: String, _ from: MLNShapeSource, _ paint: NSExpression, _ radius: Double, _ edge: UIColor) { let layer = MLNCircleStyleLayer(identifier: id, source: from); layer.circleColor = paint; layer.circleRadius = NSExpression(forConstantValue: radius); layer.circleStrokeColor = NSExpression(forConstantValue: edge); layer.circleStrokeWidth = NSExpression(forConstantValue: 3); style.addLayer(layer) }
            let mark = NSExpression(forConstantValue: color(c.mark)); let areas = source("mark-areas"), lines = source("mark-lines"), dots = source("mark-dots")
            fill("land-fill", land, who, 0.25); fill("land-corridor", corridor, NSExpression(forConstantValue: color(c.corridor)), 0.55)
            // LT4, LT5: contours thin, water wider, both under the outline
            let contours = source("contours"), water = source("water")
            line("contour-halo", contours, NSExpression(forConstantValue: color(c.line).withAlphaComponent(0.55)), 3.5); line("contour-line", contours, NSExpression(forConstantValue: color(c.contour)), 1.2)
            line("water-halo", water, NSExpression(forConstantValue: color(c.line).withAlphaComponent(0.55)), 4.5); line("water-line", water, NSExpression(forConstantValue: color(c.water)), 2.5)
            line("land-halo", land, NSExpression(forConstantValue: color(c.line)), 5); line("land-line", land, who, 2.5)
            let name = MLNSymbolStyleLayer(identifier: "land-name", source: land)
            name.text = NSExpression(forKeyPath: "name"); name.textFontNames = NSExpression(forConstantValue: ["Noto Sans Regular"]); name.textFontSize = NSExpression(forConstantValue: 14)
            name.textColor = NSExpression(forConstantValue: UIColor.black); name.textHaloColor = NSExpression(forConstantValue: UIColor.white); name.textHaloWidth = NSExpression(forConstantValue: 2); name.minimumZoomLevel = 12
            style.addLayer(name)
            let height = MLNSymbolStyleLayer(identifier: "contour-label", source: contours)
            height.text = NSExpression(forKeyPath: "label"); height.textFontNames = name.textFontNames; height.textFontSize = NSExpression(forConstantValue: 12); height.symbolPlacement = NSExpression(forConstantValue: "line")
            height.textColor = NSExpression(forConstantValue: color(c.contour)); height.textHaloColor = name.textHaloColor; height.textHaloWidth = name.textHaloWidth; height.minimumZoomLevel = 14
            style.addLayer(height)
            fill("mark-fill", areas, mark, 0.25); line("mark-halo", lines, NSExpression(forConstantValue: color(c.line)), 5); line("mark-line", lines, mark, 3)
            dot("mark-dot", dots, NSExpression(forMLNMatchingKey: NSExpression(forKeyPath: "kind"), in: [NSExpression(forConstantValue: "tree"): NSExpression(forConstantValue: color(c.tree))], default: mark), 7, color(c.line))
            for (id, from) in [("mark-name", areas), ("mark-dot-name", dots)] {
                let label = MLNSymbolStyleLayer(identifier: id, source: from)
                label.text = name.text; label.textFontNames = name.textFontNames; label.textFontSize = name.textFontSize; label.textColor = name.textColor; label.textHaloColor = name.textHaloColor; label.textHaloWidth = name.textHaloWidth; label.minimumZoomLevel = 14
                if id == "mark-dot-name" { label.textAnchor = NSExpression(forConstantValue: "top"); label.textOffset = NSExpression(forConstantValue: NSValue(cgVector: CGVector(dx: 0, dy: 0.7))) }
                style.addLayer(label)
            }
            fill("draft-fill", draft, NSExpression(forConstantValue: color(c.draft)), 0.15); line("draft-halo", draft, NSExpression(forConstantValue: color(c.line)), 6); line("draft-line", draft, NSExpression(forConstantValue: color(c.draft)), 3)
            dot("corner", corners, NSExpression(forMLNMatchingKey: NSExpression(forKeyPath: "chosen"), in: [NSExpression(forConstantValue: "yes"): NSExpression(forConstantValue: color(c.draft))], default: NSExpression(forConstantValue: UIColor.white)), 8, color(c.draft))
            dot("me", me, NSExpression(forConstantValue: UIColor.systemBlue), 8, .white)
            draw(map, here: here)
        }
        func mapView(_ map: MLNMapView, regionDidChangeAnimated animated: Bool) { let zoom = map.zoomLevel; model.view = map.visibleCoordinateBounds; Task { @MainActor in if model.zoom != zoom { model.zoom = zoom } } }
        func draw(_ map: MLNMapView, here: CLLocation?) {
            self.here = here
            // Not before the map has a size, or it cannot tell what fits.
            if target != model.target.number, map.bounds.width > 0, map.style != nil { target = model.target.number; move(map) }
            guard let style = map.style, let land = style.source(withIdentifier: "land") as? MLNShapeSource else { return }
            func set(_ id: String, _ shapes: [MLNShape & MLNFeature]) { (style.source(withIdentifier: id) as? MLNShapeSource)?.shape = MLNShapeCollectionFeature(shapes: shapes) }
            land.shape = MLNShapeCollectionFeature(shapes: (model.answer?.land ?? []).compactMap { polygon([$0.ring], ["id": $0.id, "who": $0.who, "name": $0.name]) })
            set("corridor", (model.answer?.corridor ?? []).compactMap { polygon($0.rings) })
            func ground(_ lines: [LandTerrain.Line]?) -> [MLNShape & MLNFeature] { (lines ?? []).filter { $0.line.count > 1 }.map { item in let shape = MLNPolylineFeature(coordinates: item.line.map(at), count: UInt(item.line.count)); shape.attributes = ["label": item.label ?? ""]; return shape } }
            // Many lines, so they are handed over only when they change.
            let terrain = model.terrain
            if !groundDrawn || terrain != self.terrain { groundDrawn = true; self.terrain = terrain; set("contours", ground(terrain?.contours)); set("water", ground(terrain?.water)) }
            let marks = (model.book?.shown ?? []).map(\.mark).filter { $0.id != model.editing?.id }
            set("mark-areas", marks.filter { $0.kind == .area }.compactMap { polygon([$0.points + $0.points.prefix(1)], ["id": $0.id, "name": $0.title]) })
            set("mark-lines", marks.filter { !$0.kind.single }.map { mark in
                let places = mark.kind == .area ? mark.points + mark.points.prefix(1) : mark.points, shape = MLNPolylineFeature(coordinates: places.map(at), count: UInt(places.count))
                shape.attributes = ["id": mark.id]; return shape
            })
            set("mark-dots", marks.filter(\.kind.single).map { mark in let point = MLNPointFeature(); point.coordinate = at(mark.points[0]); point.attributes = ["id": mark.id, "kind": mark.kind.rawValue, "name": mark.title]; return point })
            let line = model.walk?.points ?? model.outline.corners
            var draft: [MLNShape & MLNFeature] = []
            if model.mode == .tap, model.marking != .line, let shape = polygon([model.outline.ring]) { draft = [shape] }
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
                // A mark is small, so a tap near one counts; marks come before the land under them.
                let near = map.visibleFeatures(in: CGRect(x: spot.x - 14, y: spot.y - 14, width: 28, height: 28), styleLayerIdentifiers: ["mark-dot", "mark-line"]).first
                let id = (near ?? map.visibleFeatures(at: spot, styleLayerIdentifiers: ["mark-fill"]).first ?? map.visibleFeatures(at: spot, styleLayerIdentifiers: ["land-fill"]).first)?.attribute(forKey: "id") as? String
                model.notice = nil; model.picked = id
            case .tap:
                if model.marking?.single == true {
                    guard map.zoomLevel >= content.drawZoom else { return }
                    let c = map.convert(spot, toCoordinateFrom: map); return model.add(LandPoint(lon: c.longitude, lat: c.latitude))
                }
                let near = model.outline.corners.indices.map { ($0, map.convert(at(model.outline.corners[$0]), toPointTo: map)) }.map { ($0.0, hypot($0.1.x - spot.x, $0.1.y - spot.y)) }.min { $0.1 < $1.1 }
                if model.outline.chosen == nil, let near, near.1 < 24 { model.outline.chosen = near.0; return }
                guard map.zoomLevel >= content.drawZoom else { return }
                let c = map.convert(spot, toCoordinateFrom: map)
                model.outline.tap(LandPoint(lon: c.longitude, lat: c.latitude))
            }
        }
    }
}
