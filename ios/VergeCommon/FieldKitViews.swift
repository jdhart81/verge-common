import MapLibre
import SwiftUI

/// About one mark. Saving puts it on this phone first (FB1), then sends it when there is signal.
struct MarkForm: View {
    @Environment(\.dismiss) private var dismiss
    let words: String
    let save: (FieldMark) throws -> Void
    @State private var mark: FieldMark
    @State private var trunk: String
    @State private var problem: String?
    private let isNew: Bool
    init(mark: FieldMark, isNew: Bool, words: String, save: @escaping (FieldMark) throws -> Void) {
        _mark = State(initialValue: mark); _trunk = State(initialValue: mark.trunkCm.map { $0.formatted(.number.precision(.fractionLength(0...1)).grouping(.never)) } ?? "")
        self.isNew = isNew; self.words = words; self.save = save
    }
    var body: some View {
        NavigationStack {
            Form {
                if let problem { Section { Text(problem).foregroundStyle(.red) } }
                Section { TextField("Name (optional)", text: $mark.name) }
                if mark.kind == .tree {
                    Section("The tree") {
                        TextField("Kind of tree (optional)", text: $mark.species)
                        TextField("Trunk width in cm, at chest height (optional)", text: $trunk).keyboardType(.decimalPad)
                    }
                }
                Section { TextField("Note (optional)", text: $mark.note, axis: .vertical).lineLimit(3...8) } footer: { Text(words) }
                Section { Button("Save my mark") { keep() } }
            }
            .navigationTitle(isNew ? "About this mark" : "Change this mark").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Back") { dismiss() } } }
            .interactiveDismissDisabled()
        }
    }
    private func keep() {
        do {
            let width = trunk.trimmingCharacters(in: .whitespaces)
            if width.isEmpty { mark.trunkCm = nil }
            else if let number = (try? Double(width, format: .number)) ?? Double(width) { mark.trunkCm = number }
            else { throw FieldBookError.refused("Write the trunk’s width as a number, such as 81.") }
            try save(mark); dismiss()
        } catch { problem = error.localizedDescription }
    }
}

/// Land, marks and saved areas, from the list button on the map.
struct MapList: View {
    @Environment(\.dismiss) private var dismiss
    @ObservedObject var model: LandMapModel
    @ObservedObject var areas: SavedAreas
    let edit: (FieldMark) -> Void
    @State private var removing: FieldBook.Entry?
    var body: some View {
        NavigationStack {
            List {
                if let land = model.answer?.land, !land.isEmpty {
                    Section("Land") { ForEach(land) { land in
                        Button { model.picked = land.id; model.show(land.ring); dismiss() } label: { row(land.title, land.about) }
                    } }
                    ForEach(land.filter { model.book?.terrain(for: $0) != nil }) { land in
                        if let terrain = model.book?.terrain(for: land) {
                            Section { VStack(alignment: .leading, spacing: 6) { ForEach(terrain.words ?? [], id: \.self) { Text($0).font(.subheadline) }; Text("\(terrain.note) \(terrain.source).").font(.footnote).foregroundStyle(.secondary) } } header: { Text("Slope and water, \(land.title)") }
                        }
                    }
                }
                if let hidden = model.answer?.hiddenWords { Text(hidden).foregroundStyle(.secondary) }
                if let entries = model.book?.shown, !entries.isEmpty {
                    Section { ForEach(entries) { entry in
                        Button { model.picked = entry.id; model.show(entry.mark.points); dismiss() } label: {
                            VStack(alignment: .leading, spacing: 4) {
                                row(entry.mark.title, entry.mark.about)
                                if !entry.mark.note.isEmpty { Text(entry.mark.note).font(.subheadline).foregroundStyle(.secondary) }
                                if let problem = entry.problem { Text(problem).font(.subheadline).foregroundStyle(.red) } else if entry.state == .waiting { Label("On this phone only", systemImage: "iphone").font(.caption).foregroundStyle(.secondary) }
                            }
                        }
                        .swipeActions(allowsFullSwipe: false) { Button("Remove", role: .destructive) { removing = entry }; Button("Change") { dismiss(); edit(entry.mark) }.tint(.blue) }
                        .contextMenu { Button("Change") { dismiss(); edit(entry.mark) }; Button("Remove", role: .destructive) { removing = entry } }
                    } } header: { Text("Your marks") } footer: { Text(model.content?.words.marks ?? "") }
                }
                if !areas.list.isEmpty {
                    Section("Maps saved for no signal") { ForEach(areas.list) { area in
                        HStack { row(area.name, area.about); Spacer(); Button("Delete", role: .destructive) { areas.remove(area) }.buttonStyle(.borderless).accessibilityLabel("Delete the saved map \(area.name)") }
                    } }
                }
            }
            .navigationTitle("On the map").toolbar { Button("Done") { dismiss() } }
            .confirmationDialog("Remove this mark? This can’t be undone.", isPresented: Binding(get: { removing != nil }, set: { if !$0 { removing = nil } }), titleVisibility: .visible) {
                Button("Remove mark", role: .destructive) { if let removing { model.remove(removing.id) }; removing = nil }
            }
        }
    }
    private func row(_ title: String, _ about: String) -> some View {
        VStack(alignment: .leading, spacing: 4) { Text(title).font(.headline).foregroundStyle(Color.primary); Text(about).font(.subheadline).foregroundStyle(Color.secondary) }
    }
}

/// "Save this area" (OA1 to OA3 in lib/offline-area.mjs): map pictures kept on this phone by
/// MapLibre's own downloader. An area is one or two packs, for the street map and the photos.
@MainActor final class SavedAreas: ObservableObject {
    struct Area: Identifiable, Equatable {
        let id: String, name: String, savedAt: Date
        let done: Bool, share: Double, bytes: UInt64
        var about: String { done ? "Ready with no signal · \(ByteCountFormatter.string(fromByteCount: Int64(bytes), countStyle: .file)) · \(savedAt.formatted(date: .abbreviated, time: .omitted))" : "Saving, \(Int(share * 100))%" }
    }
    private struct Note: Codable { let id: String; let name: String; let at: Date }
    @Published private(set) var list: [Area] = []
    @Published var message: String?
    private var watching: [NSObjectProtocol] = []
    private var limit: UInt64 = 0
    func open(_ limits: LandMapContent.Offline) {
        limit = limits.maxBytes
        guard watching.isEmpty else { return refresh() }
        for name in [NSNotification.Name.MLNOfflinePackProgressChanged, .MLNOfflinePackError] {
            watching.append(NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { [weak self] note in
                let failed = note.name == .MLNOfflinePackError
                Task { @MainActor in if failed { self?.message = "Some map pictures could not be saved. They will be tried again when you have signal." }; self?.refresh() }
            })
        }
        // Packs are read from disk a moment after the map starts.
        for pack in MLNOfflineStorage.shared.packs ?? [] { pack.requestProgress(); if pack.state != .complete { pack.resume() } }
        refresh()
    }
    private func packs() -> [(note: Note, pack: MLNOfflinePack)] {
        (MLNOfflineStorage.shared.packs ?? []).compactMap { pack in pack.state == .invalid ? nil : (try? JSONDecoder().decode(Note.self, from: pack.context)).map { ($0, pack) } }
    }
    func refresh() {
        let all = packs()
        // OA2: a download that grows past the limit stops and leaves nothing behind.
        if limit > 0, let big = all.first(where: { $0.pack.state != .complete && $0.pack.progress.countOfBytesCompleted > limit }) {
            message = "That area holds too much map to save at once. Zoom in and save a smaller one."
            return drop(big.note.id)
        }
        list = Dictionary(grouping: all, by: \.note.id).values.map { group in
            let part = group.map { $0.pack.progress }, wanted = part.reduce(0) { $0 + $1.countOfResourcesExpected }, got = part.reduce(0) { $0 + $1.countOfResourcesCompleted }
            return Area(id: group[0].note.id, name: group[0].note.name, savedAt: group[0].note.at, done: group.allSatisfy { $0.pack.state == .complete }, share: wanted > 0 ? min(1, Double(got) / Double(wanted)) : 0, bytes: part.reduce(0) { $0 + $1.countOfBytesCompleted })
        }.sorted { $0.savedAt > $1.savedAt }
    }
    func save(_ bounds: MLNCoordinateBounds, name: String, _ content: LandMapContent) {
        let o = content.offline, plan = OfflineArea(west: bounds.sw.longitude, south: bounds.sw.latitude, east: bounds.ne.longitude, north: bounds.ne.latitude, o)
        guard plan.allowed else { message = content.words.offlineTooBig; return }
        guard list.count < o.maxAreas else { message = "You can keep \(o.maxAreas) saved maps. Delete one first."; return }
        guard let street = URL(string: content.streetStyle), let note = try? JSONEncoder().encode(Note(id: UUID().uuidString, name: name, at: Date())) else { return }
        message = nil
        // A 256-pixel photo tile belongs to the map zoom one below its own number.
        var regions = [MLNTilePyramidOfflineRegion(styleURL: street, bounds: bounds, fromZoomLevel: Double(o.streetMinZoom), toZoomLevel: Double(o.streetMaxZoom))]
        if plan.photo { regions.append(MLNTilePyramidOfflineRegion(styleURL: CommunityService.page("land-map/photo.json"), bounds: bounds, fromZoomLevel: Double(o.photoMinZoom - 1), toZoomLevel: Double(o.photoMaxZoom - 1))) }
        for region in regions {
            MLNOfflineStorage.shared.addPack(for: region, withContext: note) { pack, error in
                Task { @MainActor [weak self] in
                    if let pack { pack.resume() } else { self?.message = "The map could not be saved. \(error?.localizedDescription ?? "")" }
                    self?.refresh()
                }
            }
        }
    }
    func remove(_ area: Area) { drop(area.id) }
    private func drop(_ id: String) {
        for (_, pack) in packs().filter({ $0.note.id == id }) { MLNOfflineStorage.shared.removePack(pack) { [weak self] _ in Task { @MainActor in self?.refresh() } } }
        list.removeAll { $0.id == id }
    }
    /// Signing out removes the pictures of places looked at and saved (LV4).
    func removeAll() {
        for pack in MLNOfflineStorage.shared.packs ?? [] where pack.state != .invalid { MLNOfflineStorage.shared.removePack(pack) { _ in } }
        list = []; message = nil
        Task { try? await MLNOfflineStorage.shared.clearAmbientCache() }
    }
}
