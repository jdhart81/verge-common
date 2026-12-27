import Foundation

/// Sources, colors, limits and words of the land map, shared with the website and the Android app
/// (content/land-map.json). Rules: docs/LAND_MAP.md.
struct LandMapContent: Decodable {
    struct Colors: Decodable { let mine, record, shown, corridor, line, draft, mark, tree, contour, water: String }
    struct Walk: Decodable { let accuracyMetres, stepMetres, closeMetres, looseMetres, jumpMetresPerSecond: Double; let maxCorners, maxFixes: Int }
    struct Words: Decodable { let title, providers, location, walkStart, walkWeak, walkNote, draw, zoom, `private`, empty, corridor, marks, markWaiting, markConflict, terrain, offline, offlineTooBig: String }
    struct Offline: Decodable { let streetMinZoom, streetMaxZoom, photoMinZoom, photoMaxZoom, maxTiles, maxAreas: Int; let maxBytes: UInt64 }
    let streetStyle, photoTiles, photoCredit: String
    let photoZoom: Int
    let colors: Colors
    let drawZoom, landZoom: Double
    let walk: Walk
    let offline: Offline
    let words: Words
    static func read(_ data: Data) throws -> LandMapContent { try JSONDecoder().decode(Self.self, from: data) }
    static let bundled: LandMapContent? = Bundle.main.url(forResource: "land-map", withExtension: "json").flatMap { try? read(Data(contentsOf: $0)) }
}

/// Slope, contours and where water gathers, worked out and worded by the server (lib/land-terrain.mjs, LT1 to LT7).
struct LandTerrain: Codable, Equatable {
    struct Line: Codable, Equatable { let line: [LandPoint]; var label: String? }
    let landId, status, note, source: String
    var words: [String]?
    var short: String?
    var contours: [Line]?
    var water: [Line]?
}

struct LandPoint: Hashable, Codable {
    let lon, lat: Double
    init(lon: Double, lat: Double) { self.lon = lon; self.lat = lat }
    init(from decoder: Decoder) throws { var c = try decoder.unkeyedContainer(); lon = try c.decode(Double.self); lat = try c.decode(Double.self) }
    func encode(to encoder: Encoder) throws { var c = encoder.unkeyedContainer(); try c.encode(lon); try c.encode(lat) }
    /// About 10 cm; no stray digits.
    var rounded: LandPoint { LandPoint(lon: (lon * 1e6).rounded() / 1e6, lat: (lat * 1e6).rounded() / 1e6) }
    func metres(to other: LandPoint) -> Double {
        hypot((other.lon - lon) * Self.perDegree * cos((lat + other.lat) / 2 * .pi / 180), (other.lat - lat) * Self.perDegree)
    }
    static let perDegree = 111_195.0
}

/// What `GET /api/map` answers. The server decides what this person may see.
struct LandMapAnswer: Codable, Equatable {
    struct Coop: Codable, Equatable, Identifiable { let id, name, visibility: String; let steward: Bool; let hidden: Int; let canAdd: Bool }
    struct Land: Codable, Equatable, Identifiable {
        let id, coopId, coopName, who, name: String
        let woods, reviewed, shown: Bool
        let squareMetres: Double?
        let ring: [LandPoint]
        /// Which sides the reviewed corridor runs on past, in the server's words (MP7). Own land only.
        var sides: String?
        var title: String { name.isEmpty ? (woods ? "Woods" : "Land") : name }
        var about: String {
            let says = who == "shown" ? "A neighbor’s land, shown with their agreement"
                : who == "record" ? "A neighbor’s land. You see it because you are a steward"
                : shown ? "Yours. Members of this co-op can see its outline" : "Yours. Only you and the stewards see it"
            return [coopName == name ? "" : coopName, squareMetres.map { LandOutline.size($0, at: LandOutline.middle(ring)) } ?? "", says].filter { !$0.isEmpty }.joined(separator: " · ")
        }
    }
    struct Corridor: Codable, Equatable { let rings: [[LandPoint]] }
    let coops: [Coop]
    let land: [Land]
    let more: Int
    let corridor: [Corridor]
    var hidden: Int { coops.reduce(more) { $0 + $1.hidden } }
    var hiddenWords: String? {
        hidden == 0 ? nil : hidden == 1 ? "1 more piece is not shown, because its owner has not chosen to show it." : "\(hidden) more pieces are not shown."
    }
}

/// WK1 to WK4, as lib/walk-land.mjs. The tests share CoreTests/Fixtures/land-walk.json.
struct LandWalk {
    struct Fix: Decodable { let lon, lat, accuracy, at: Double }
    let limits: LandMapContent.Walk
    private(set) var path: [(point: LandPoint, at: Double)] = []
    init(_ limits: LandMapContent.Walk, _ path: [(point: LandPoint, at: Double)] = []) { self.limits = limits; self.path = path }
    var points: [LandPoint] { path.map(\.point) }
    var metres: Double { zip(path, path.dropFirst()).reduce(0) { $0 + $1.0.point.metres(to: $1.1.point) } }
    /// `at` is in milliseconds.
    mutating func add(_ fix: Fix) {
        guard [fix.lon, fix.lat, fix.accuracy, fix.at].allSatisfy(\.isFinite), (0...limits.accuracyMetres).contains(fix.accuracy), path.count < limits.maxFixes else { return }
        let point = LandPoint(lon: fix.lon, lat: fix.lat)
        if let last = path.last {
            let metres = last.point.metres(to: point)
            guard metres >= limits.stepMetres, metres <= limits.jumpMetresPerSecond * max(0, fix.at - last.at) / 1000 else { return }
        }
        path.append((point, fix.at))
    }
    var corners: [LandPoint] {
        var points = self.points
        while points.count > 3, points[0].metres(to: points[points.count - 1]) <= limits.closeMetres { points.removeLast() }
        guard points.count >= 3 else { return points.map(\.rounded) }
        let start = points[0]
        var far = 0
        for (i, p) in points.enumerated() where start.metres(to: p) > start.metres(to: points[far]) { far = i }
        var loose = limits.looseMetres
        while true {
            let corners = Self.thinned(Array(points[...far]), loose) + Self.thinned(Array(points[far...]) + [start], loose).dropFirst().dropLast()
            if corners.count <= limits.maxCorners { var seen = Set<LandPoint>(); return corners.map(\.rounded).filter { seen.insert($0).inserted } }
            loose *= 2
        }
    }
    /// The places along a walked line, never joined at its ends (walkedLine in lib/walk-land.mjs).
    var line: [LandPoint] {
        guard points.count >= 2 else { return points.map(\.rounded) }
        var loose = limits.looseMetres
        while true { let kept = Self.thinned(points, loose); if kept.count <= limits.maxCorners { return kept.map(\.rounded) }; loose *= 2 }
    }
    private static func offLine(_ p: LandPoint, _ a: LandPoint, _ b: LandPoint) -> Double {
        let kx = LandPoint.perDegree * cos(a.lat * .pi / 180), ky = LandPoint.perDegree
        let px = (p.lon - a.lon) * kx, py = (p.lat - a.lat) * ky, bx = (b.lon - a.lon) * kx, by = (b.lat - a.lat) * ky
        let length = bx * bx + by * by, t = length > 0 ? max(0, min(1, (px * bx + py * by) / length)) : 0
        return hypot(px - t * bx, py - t * by)
    }
    private static func thinned(_ points: [LandPoint], _ metres: Double) -> [LandPoint] {
        var keep: Set = [0, points.count - 1], todo = [(0, points.count - 1)]
        while let (from, to) = todo.popLast() {
            var far = metres, at = -1
            for i in stride(from: from + 1, to: to, by: 1) { let off = offLine(points[i], points[from], points[to]); if off > far { far = off; at = i } }
            if at >= 0 { keep.insert(at); todo += [(from, at), (at, to)] }
        }
        return points.indices.filter(keep.contains).map { points[$0] }
    }
}

/// An outline being drawn. The server checks it again when it is saved.
struct LandOutline: Equatable {
    enum Verdict: Equatable { case few, crossed, big, ready(Double) }
    static let maximumCorners = 200, maximumSquareMetres = 200_000_000.0
    var corners: [LandPoint] = []
    var chosen: Int?
    /// A tap adds a corner, or moves the chosen one.
    mutating func tap(_ point: LandPoint) {
        if let i = chosen, corners.indices.contains(i) { corners[i] = point.rounded; chosen = nil }
        else if corners.count < Self.maximumCorners { corners.append(point.rounded) }
    }
    mutating func undo() { chosen = nil; if !corners.isEmpty { corners.removeLast() } }
    mutating func removeChosen() { if let i = chosen, corners.indices.contains(i) { corners.remove(at: i) }; chosen = nil }
    var ring: [LandPoint] { corners.isEmpty ? [] : corners + [corners[0]] }
    var verdict: Verdict {
        guard corners.count >= 3 else { return .few }
        let ring = self.ring, sides = corners.count
        guard Set(corners).count == sides else { return .crossed }
        for i in 0..<sides { for j in stride(from: i + 2, to: sides, by: 1) where !(i == 0 && j == sides - 1) {
            if Self.touch(ring[i], ring[i + 1], ring[j], ring[j + 1]) { return .crossed }
        } }
        let area = Self.area(ring)
        return area < 0.5 ? .crossed : area > Self.maximumSquareMetres ? .big : .ready(area)
    }
    var squareMetres: Double { Self.area(ring) }
    var words: String {
        let n = corners.count
        switch verdict {
        case .few: return n == 0 ? "Tap each corner of your land, going around its edge." : "\(n) \(n == 1 ? "corner" : "corners"). Tap the next one."
        case .crossed: return "\(n) corners, but its edges cross. Undo, or tap a corner to move it."
        case .big: return "That is far larger than one piece of land. Zoom in until you can see your land, then start again."
        case .ready(let area): return "\(n) corners, \(Self.size(area, at: Self.middle(corners))). Tap a corner to move it, or tap to add another."
        }
    }
    /// The same sum as the server (turf's geodesic area).
    static func area(_ ring: [LandPoint]) -> Double {
        let n = ring.count - 1
        guard n > 2 else { return 0 }
        let total = (0..<n).reduce(0.0) { sum, i in
            let lower = ring[i], middle = ring[i + 1 == n ? 0 : i + 1], upper = ring[i + 2 >= n ? (i + 2) % n : i + 2]
            return sum + (upper.lon - lower.lon) * .pi / 180 * sin(middle.lat * .pi / 180)
        }
        return abs(total * 6371008.8 * 6371008.8 / 2)
    }
    static func middle(_ points: [LandPoint]) -> LandPoint? {
        guard let x0 = points.map(\.lon).min(), let x1 = points.map(\.lon).max(), let y0 = points.map(\.lat).min(), let y1 = points.map(\.lat).max() else { return nil }
        return LandPoint(lon: (x0 + x1) / 2, lat: (y0 + y1) / 2)
    }
    /// Where the US Geological Survey has photos, and acres come first (SURVEY_BOXES in lib/coverage.mjs).
    static func inSurvey(_ p: LandPoint) -> Bool {
        [(-125.0, 24.0, -66.5, 49.5), (-180.0, 51.0, -129.0, 71.6), (-160.6, 18.8, -154.6, 22.4), (-67.4, 17.5, -64.4, 18.7)].contains { p.lon >= $0.0 && p.lon <= $0.2 && p.lat >= $0.1 && p.lat <= $0.3 }
    }
    static func size(_ squareMetres: Double, at point: LandPoint?) -> String {
        func show(_ value: Double) -> String {
            if value < 100 { return String(format: value >= 10 ? "%.1f" : "%.2f", locale: Locale(identifier: "en_US_POSIX"), value) }
            let format = NumberFormatter(); format.locale = Locale(identifier: "en_US"); format.numberStyle = .decimal; format.maximumFractionDigits = 0
            return format.string(from: NSNumber(value: (value + 0.5).rounded(.down))) ?? ""
        }
        let acres = "\(show(squareMetres / 4046.8564224)) acres", hectares = "\(show(squareMetres / 10000)) hectares"
        return point.map(inSurvey) == false ? "about \(hectares) (\(acres))" : "about \(acres) (\(hectares))"
    }
    private static func touch(_ a: LandPoint, _ b: LandPoint, _ c: LandPoint, _ d: LandPoint) -> Bool {
        func cross(_ a: LandPoint, _ b: LandPoint, _ c: LandPoint) -> Double { (b.lon - a.lon) * (c.lat - a.lat) - (b.lat - a.lat) * (c.lon - a.lon) }
        func on(_ a: LandPoint, _ b: LandPoint, _ c: LandPoint) -> Bool {
            abs(cross(a, b, c)) < 1e-12 && c.lon >= min(a.lon, b.lon) && c.lon <= max(a.lon, b.lon) && c.lat >= min(a.lat, b.lat) && c.lat <= max(a.lat, b.lat)
        }
        return (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) || on(a, b, c) || on(a, b, d) || on(c, d, a) || on(c, d, b)
    }
}

/// One piece of land being saved. Its request identity stays the same for every retry (MP5).
struct LandAttempt: Encodable {
    struct Geometry: Encodable { let type = "Polygon"; let coordinates: [[LandPoint]] }
    let name: String
    let land: String
    let coopId: String?
    let geometry: Geometry
    let confirmed: Bool
    let outside: Bool
    let locale: String
    let requestId = UUID().uuidString.lowercased()
    init(name: String, land: String, coopId: String?, outline: LandOutline, confirmed: Bool, outside: Bool, locale: String = Locale.current.identifier.replacingOccurrences(of: "_", with: "-")) throws {
        let name = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty, name.utf16.count <= 100 else { throw WorkspaceError.rejected("Give your land a name of up to 100 characters.") }
        guard ["woods", "open"].contains(land) else { throw WorkspaceError.rejected("Say whether it is mostly woods, or a field or yard.") }
        guard confirmed else { throw WorkspaceError.rejected("Confirm that this is your land, or that you have the owner’s permission.") }
        guard case .ready = outline.verdict else { throw WorkspaceError.rejected("Draw the outline of your land first.") }
        self.name = name; self.land = land; self.coopId = coopId; self.confirmed = confirmed; self.outside = outside; self.locale = locale
        geometry = Geometry(coordinates: [outline.ring])
    }
}
struct SavedLand: Decodable { let coopId, landId: String; let map: LandMapAnswer }

extension SocialClient {
    func mapRequest() throws -> URLRequest { try request("api/map") }
    func landRequest(_ attempt: LandAttempt) throws -> URLRequest {
        let encoder = JSONEncoder(); encoder.outputFormatting = [.sortedKeys]
        return try request("api/land", method: "POST", body: encoder.encode(attempt))
    }
    func landMap(configuration: URLSessionConfiguration = .ephemeral) async throws -> LandMapAnswer {
        try await workspace().send(LandMapAnswer.self, request: mapRequest(), configuration: configuration)
    }
    func terrainRequest(_ landId: String) throws -> URLRequest { try request("api/land/terrain", query: [URLQueryItem(name: "land", value: landId)]) }
    func terrain(_ landId: String, configuration: URLSessionConfiguration = .ephemeral) async throws -> LandTerrain {
        try await workspace().send(LandTerrain.self, request: terrainRequest(landId), configuration: configuration)
    }
    func addLand(_ attempt: LandAttempt, configuration: URLSessionConfiguration = .ephemeral) async throws -> SavedLand {
        try await workspace().send(SavedLand.self, request: landRequest(attempt), configuration: configuration)
    }
}
