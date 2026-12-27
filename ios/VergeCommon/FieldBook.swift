import CryptoKit
import Foundation

/// A person's own field marks (FM1 to FM6 in lib/land-marks.mjs). Nobody else is ever sent one.
struct FieldMark: Codable, Equatable, Identifiable {
    enum Kind: String, Codable, CaseIterable, Identifiable {
        case tree, point, line, area
        var id: String { rawValue }
        var label: String { switch self { case .tree: return "Tree"; case .point: return "Place"; case .line: return "Line"; case .area: return "Area" } }
        var least: Int { switch self { case .line: return 2; case .area: return 3; default: return 1 } }
        var single: Bool { least == 1 }
    }
    var id = UUID().uuidString.lowercased()
    var version = 0
    var kind: Kind
    var points: [LandPoint]
    var name = "", note = "", species = ""
    var trunkCm: Double?
    /// Milliseconds.
    var markedAt: Int64 = Int64(Date().timeIntervalSince1970 * 1000)

    var title: String { !name.isEmpty ? name : !species.isEmpty ? species : kind.label }
    var about: String {
        var size = ""
        if kind == .line { size = Self.length(Self.metres(points), at: points.first) }
        if kind == .area { size = LandOutline.size(LandOutline(corners: points).squareMetres, at: LandOutline.middle(points)) }
        if let trunkCm { size = "trunk \(trunkCm.formatted(.number.precision(.fractionLength(0...1)))) cm across" }
        return [kind.label, name.isEmpty ? "" : species, size, Date(timeIntervalSince1970: Double(markedAt) / 1000).formatted(date: .abbreviated, time: .omitted)].filter { !$0.isEmpty }.joined(separator: " · ")
    }
    /// The same limits as the server, so a mark made with no signal is one it will take.
    func checked() throws -> FieldMark {
        var mark = self
        func words(_ text: String, _ most: Int, _ what: String) throws -> String {
            let clean = text.trimmingCharacters(in: .whitespacesAndNewlines)
            guard clean.utf16.count <= most else { throw FieldBookError.refused("Keep \(what) to \(most) characters.") }
            return clean
        }
        mark.points = points.map(\.rounded)
        guard points.count >= kind.least, points.count <= (kind.single ? 1 : LandOutline.maximumCorners) else { throw FieldBookError.refused("Place it on the map.") }
        if kind == .area { guard case .ready = LandOutline(corners: mark.points).verdict else { throw FieldBookError.refused("That area cannot be used. Its edges cross, or it is far too large.") } }
        if kind == .line, Self.metres(points) > 100_000 { throw FieldBookError.refused("That line is far longer than one piece of land.") }
        mark.name = try words(name, 100, "the name"); mark.note = try words(note, 1000, "the note")
        mark.species = kind == .tree ? try words(species, 80, "the kind of tree") : ""
        mark.trunkCm = kind == .tree ? trunkCm : nil
        if let width = mark.trunkCm { guard width > 0, width <= 1500 else { throw FieldBookError.refused("Give the trunk’s width in centimetres, up to 1,500.") }; mark.trunkCm = (width * 10).rounded() / 10 }
        return mark
    }
    static func metres(_ points: [LandPoint]) -> Double { zip(points, points.dropFirst()).reduce(0) { $0 + $1.0.metres(to: $1.1) } }
    static func length(_ metres: Double, at point: LandPoint?) -> String {
        func near(_ n: Double) -> String { let f = NumberFormatter(); f.locale = Locale(identifier: "en_US"); f.numberStyle = .decimal; f.maximumFractionDigits = 0; return f.string(from: NSNumber(value: (n + 0.5).rounded(.down))) ?? "" }
        let feet = metres / 0.3048, posix = Locale(identifier: "en_US_POSIX")
        let metric = metres >= 1000 ? String(format: "%.2f km", locale: posix, metres / 1000) : "\(near(metres)) m"
        let us = feet >= 5280 ? String(format: "%.2f miles", locale: posix, feet / 5280) : "\(near(feet)) feet"
        return point.map(LandOutline.inSurvey) == true ? "\(us) (\(metric))" : "\(metric) (\(us))"
    }
}
struct FieldMarks: Decodable { let marks: [FieldMark] }
struct MarkResults: Decodable {
    struct One: Decodable { let id: String; let status: String; let version: Int?; let error: String?; let mark: FieldMark? }
    let results: [One]
}
/// What is sent for one mark: its content, or its removal.
struct MarkChange: Encodable, Equatable {
    let mark: FieldMark
    let removed: Bool
    private enum Key: String, CodingKey { case id, base, removed, kind, points, name, note, species, trunkCm, markedAt }
    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: Key.self)
        try c.encode(mark.id, forKey: .id); try c.encode(mark.version, forKey: .base)
        if removed { try c.encode(true, forKey: .removed); return }
        try c.encode(mark.kind, forKey: .kind); try c.encode(mark.points, forKey: .points); try c.encode(mark.name, forKey: .name); try c.encode(mark.note, forKey: .note)
        try c.encode(mark.species, forKey: .species); try c.encodeIfPresent(mark.trunkCm, forKey: .trunkCm); try c.encode(mark.markedAt, forKey: .markedAt)
    }
}

enum FieldBookError: Error, LocalizedError {
    case refused(String), storage, unreadable, full
    var errorDescription: String? {
        switch self {
        case .refused(let words): return words
        case .storage: return "This could not be saved on your phone. Free some space and try again. Nothing already saved was lost."
        case .unreadable: return "The marks saved on this phone could not be opened. They have not been replaced. Unlock your phone and open the map again."
        case .full: return "You can keep up to 2,000 marks. Remove some first."
        }
    }
}

/// Everything the map needs with no signal, for one account: its marks, sent or waiting, and the
/// last map the server gave. Rules (tests in CoreTests/FieldBookTests.swift):
///  FB1 a mark is on the phone's disk before the screen says it is saved;
///  FB2 nothing is sent by itself. A waiting mark goes only when the person saves or presses Send;
///  FB3 a refresh from the server never replaces a change that is still waiting;
///  FB4 an answer settles only what was sent. A mark changed again meanwhile stays waiting;
///  FB5 one account's marks are never shown to, or sent by, another. Signing out removes all but
///      what is still waiting, and that opens only for the same account;
///  FB6 a file that cannot be read is left alone, never replaced.
struct FieldBook: Codable, Equatable {
    enum State: String, Codable { case sent, waiting, removing }
    struct Entry: Codable, Equatable, Identifiable {
        var mark: FieldMark
        var state: State
        var problem: String?
        /// The other device's copy, when both changed. `elsewhere` with no `other` means it was removed there.
        var elsewhere: Int?
        var other: FieldMark?
        var id: String { mark.id }
    }
    var format = 1
    let owner: String
    /// Which sign-in this belongs to, so it opens with no signal. Never the sign-in itself.
    var session: String?
    var entries: [Entry] = []
    var map: LandMapAnswer?
    /// Slope and water for land they were read for, so they draw with no signal. Each is good for one outline.
    struct Ground: Codable, Equatable { let ring: [LandPoint]; let terrain: LandTerrain }
    var ground: [Ground]?
    func terrain(for land: LandMapAnswer.Land) -> LandTerrain? { ground?.first { $0.terrain.landId == land.id && $0.ring == land.ring }?.terrain }
    mutating func keep(_ terrain: LandTerrain, for land: LandMapAnswer.Land) {
        ground = Array(([Ground(ring: land.ring, terrain: terrain)] + (ground ?? []).filter { $0.terrain.landId != land.id }).prefix(10))
    }
    static let limit = 2000, batch = 10

    init(owner: String) { self.owner = owner }
    var shown: [Entry] { entries.filter { $0.state != .removing } }
    var waiting: [Entry] { entries.filter { $0.state != .sent && $0.elsewhere == nil } }
    var conflicts: [Entry] { entries.filter { $0.elsewhere != nil } }
    var unsent: Int { entries.filter { $0.state != .sent }.count }

    mutating func save(_ mark: FieldMark) throws {
        let mark = try mark.checked()
        if let i = entries.firstIndex(where: { $0.id == mark.id }) {
            var next = mark; next.version = entries[i].mark.version
            entries[i] = Entry(mark: next, state: .waiting, elsewhere: entries[i].elsewhere, other: entries[i].other)
        } else {
            guard shown.count < Self.limit else { throw FieldBookError.full }
            entries.insert(Entry(mark: mark, state: .waiting), at: 0)
        }
    }
    mutating func remove(_ id: String) {
        guard let i = entries.firstIndex(where: { $0.id == id }) else { return }
        // Even a mark never confirmed may have reached the server, so its removal is sent too.
        entries[i].state = .removing; entries[i].problem = nil
    }
    /// The next changes to send, a few at a time.
    var changes: [MarkChange] { waiting.filter { $0.problem == nil }.prefix(Self.batch).map { MarkChange(mark: $0.mark, removed: $0.state == .removing) } }
    mutating func settle(_ sent: [MarkChange], _ answers: [MarkResults.One]) {
        for change in sent {
            guard let answer = answers.first(where: { $0.id == change.mark.id }), let i = entries.firstIndex(where: { $0.id == change.mark.id }) else { continue }
            let same = entries[i].mark == change.mark && (entries[i].state == .removing) == change.removed
            switch answer.status {
            case "saved":
                if same, change.removed { entries.remove(at: i); continue }
                entries[i].mark.version = answer.version ?? entries[i].mark.version
                if same { entries[i].state = .sent }
            case "conflict":
                // Both removed it: nothing is left to choose.
                if change.removed, answer.mark == nil { entries.remove(at: i); continue }
                entries[i].elsewhere = answer.version ?? 0; entries[i].other = answer.mark
            default: if same { entries[i].problem = answer.error ?? "This mark was not accepted." }
            }
        }
    }
    /// Try again what the server refused, after the person asks.
    mutating func retryProblems() { for i in entries.indices { entries[i].problem = nil } }
    mutating func keepMine(_ id: String) {
        guard let i = entries.firstIndex(where: { $0.id == id }), let version = entries[i].elsewhere else { return }
        if entries[i].other == nil { entries[i].mark.id = UUID().uuidString.lowercased(); entries[i].mark.version = 0 } else { entries[i].mark.version = version }
        entries[i].elsewhere = nil; entries[i].other = nil
    }
    mutating func useOther(_ id: String) {
        guard let i = entries.firstIndex(where: { $0.id == id }), entries[i].elsewhere != nil else { return }
        if let other = entries[i].other { entries[i] = Entry(mark: other, state: .sent) } else { entries.remove(at: i) }
    }
    /// FB3: the server's list, around what is still waiting here.
    mutating func refresh(_ marks: [FieldMark]) {
        let pending = entries.filter { $0.state != .sent }, held = Set(pending.map(\.id))
        entries = pending + marks.filter { !held.contains($0.id) }.map { Entry(mark: $0, state: .sent) }
    }
    /// FB5: what stays after signing out.
    mutating func signedOut() { session = nil; map = nil; ground = nil; entries.removeAll { $0.state == .sent } }

    static func digest(_ text: String) -> String { SHA256.hash(data: Data(text.utf8)).map { String(format: "%02x", $0) }.joined() }
}

/// One file for each account, named by a digest.
struct FieldBookFolder {
    let folder: URL
    var write: (Data, URL) throws -> Void = EvidenceQueueRepository.atomicWrite
    private func file(_ owner: String) -> URL { folder.appendingPathComponent("\(FieldBook.digest(owner)).json") }
    private func read(_ file: URL) throws -> FieldBook? {
        guard FileManager.default.fileExists(atPath: file.path) else { return nil }
        guard let data = try? Data(contentsOf: file), data.count <= 12_000_000, let book = try? JSONDecoder().decode(FieldBook.self, from: data), book.format == 1 else { throw FieldBookError.unreadable }
        return book
    }
    func open(owner: String) throws -> FieldBook { try read(file(owner)) ?? FieldBook(owner: owner) }
    /// The book of the sign-in this phone already holds, with no signal to ask whose it is.
    func open(session: String) throws -> FieldBook? {
        let files = (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? []
        for file in files where file.pathExtension == "json" { if let book = try? read(file), book.session == session { return book } }
        return nil
    }
    func save(_ book: FieldBook) throws {
        let encoder = JSONEncoder(); encoder.outputFormatting = [.sortedKeys]
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            try write(encoder.encode(book), file(book.owner))
        } catch { throw FieldBookError.storage }
    }
    /// FB5: every book but the one for `session` keeps only what is still waiting, and no file when nothing is.
    func closeOthers(than session: String?) {
        for file in (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? [] where file.pathExtension == "json" {
            guard var book = try? read(file), book.session != nil, book.session != session else { continue }
            book.signedOut()
            if book.entries.isEmpty { try? FileManager.default.removeItem(at: file) } else { try? save(book) }
        }
    }
    /// Deleting the account takes its marks from this phone as well.
    func erase(session: String) {
        if let book = try? open(session: session) { try? FileManager.default.removeItem(at: file(book.owner)) }
    }
    static let onThisPhone: FieldBookFolder? = (try? FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)).map { base in
        var folder = base.appendingPathComponent("field-book", isDirectory: true)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        var values = URLResourceValues(); values.isExcludedFromBackup = true; try? folder.setResourceValues(values)
        return FieldBookFolder(folder: folder)
    }
}

/// How many map pictures an area takes (OA1 to OA3 in lib/offline-area.mjs).
struct OfflineArea {
    let photo: Bool, tiles: Int, allowed: Bool
    init(west: Double, south: Double, east: Double, north: Double, _ o: LandMapContent.Offline) {
        func column(_ lon: Double, _ z: Int) -> Int { Int(((lon + 180) / 360 * pow(2, Double(z))).rounded(.down)) }
        func row(_ lat: Double, _ z: Int) -> Int { let r = max(-85, min(85, lat)) * .pi / 180; return Int(((1 - log(tan(r) + 1 / cos(r)) / .pi) / 2 * pow(2, Double(z))).rounded(.down)) }
        func count(_ from: Int, _ to: Int) -> Int { (from...to).reduce(0) { $0 + (column(east, $1) - column(west, $1) + 1) * (row(south, $1) - row(north, $1) + 1) } }
        photo = LandOutline.inSurvey(LandPoint(lon: (west + east) / 2, lat: (south + north) / 2))
        tiles = count(o.streetMinZoom, o.streetMaxZoom) + (photo ? count(o.photoMinZoom, o.photoMaxZoom) : 0)
        allowed = west < east && south < north && tiles <= o.maxTiles
    }
}

extension SocialClient {
    private struct Marks: Encodable { let marks: [MarkChange] }
    func marksRequest(_ changes: [MarkChange]? = nil) throws -> URLRequest {
        guard let changes else { return try request("api/marks") }
        let encoder = JSONEncoder(); encoder.outputFormatting = [.sortedKeys]
        return try request("api/marks", method: "POST", body: encoder.encode(Marks(marks: changes)))
    }
    func marks(configuration: URLSessionConfiguration = .ephemeral) async throws -> [FieldMark] { try await workspace().send(FieldMarks.self, request: marksRequest(), configuration: configuration).marks }
    func sendMarks(_ changes: [MarkChange], configuration: URLSessionConfiguration = .ephemeral) async throws -> [MarkResults.One] {
        try await workspace().send(MarkResults.self, request: marksRequest(changes), configuration: configuration).results
    }
}
