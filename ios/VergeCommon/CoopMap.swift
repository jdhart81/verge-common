import Foundation

/// JSON of any shape, so one odd outline never stops a co-op from opening.
enum JSONValue: Decodable, Equatable {
    case number(Double), text(String), bool(Bool), list([JSONValue]), object([String: JSONValue]), null
    init(from decoder: Decoder) throws {
        let value = try decoder.singleValueContainer()
        if value.decodeNil() { self = .null }
        else if let number = try? value.decode(Double.self) { self = .number(number) }
        else if let list = try? value.decode([JSONValue].self) { self = .list(list) }
        else if let object = try? value.decode([String: JSONValue].self) { self = .object(object) }
        else if let text = try? value.decode(String.self) { self = .text(text) }
        else { self = .bool(try value.decode(Bool.self)) }
    }
    subscript(_ key: String) -> JSONValue? { if case .object(let object) = self { return object[key] }; return nil }
    var list: [JSONValue]? { if case .list(let list) = self { return list }; return nil }
    var text: String? { if case .text(let text) = self { return text }; return nil }
    var number: Double? { if case .number(let number) = self { return number }; return nil }
}

/// The co-op map, as lib/coop-land-map.mjs draws it on the website (LM1 to LM6 there). It draws
/// only what this member's own copy of the co-op holds: their land, outlines whose owners chose
/// to show them, and the reviewed corridor. Everything else is a count. Nothing is sent.
/// The member's own corridor sketch is left to the website. The tests share
/// CoreTests/Fixtures/coop-map.json with the website and the Android app.
struct CoopMap: Equatable {
    struct Point: Equatable { let x: Double; let y: Double }
    enum Owner: String { case mine, record, shown }
    struct Piece: Equatable { let who: Owner; let name: String; let points: [Point] }
    static let width = 720.0, height = 420.0, padding = 48.0
    /// Outlines at most this many metres apart are side by side. It compares outlines only.
    static let near = 30.0
    private static let metresPerDegree = 111_195.0

    let pieces: [Piece]
    let meets: [Point]
    let network: [[Point]]
    let lines: [String]
    let label: String
    let scale: (px: Double, words: String)

    static func == (a: CoopMap, b: CoopMap) -> Bool { a.pieces == b.pieces && a.meets == b.meets && a.network == b.network && a.label == b.label && a.scale == b.scale }

    /// Nil when there is no land to draw.
    init?(_ state: MemberWorkspace) {
        var land: [(who: Owner, name: String, ring: [Point])] = []
        var unreadable = 0
        for parcel in state.parcels where parcel.status != "withdrawn" {
            guard let boundary = parcel.boundaries?.last, boundary.status != "rejected",
                  let drawn = boundary.geometry?["coordinates"]?.list?.first, (drawn.list?.count ?? 0) >= 4 else { continue }
            guard let ring = Self.ring(drawn) else { unreadable += 1; continue }
            land.append((parcel.mine == true ? .mine : .record, parcel.name, ring))
        }
        for other in state.sharedLand?["others"]?.list ?? [] {
            guard let ring = Self.ring(other["ring"]) else { unreadable += 1; continue }
            land.append((.shown, "", ring))
        }
        guard !land.isEmpty else { return nil }
        let hidden = Int(state.sharedLand?["hidden"]?.number ?? 0) + unreadable

        // one projection and one scale for everything, north up
        let all = Self.box(land.flatMap(\.ring))
        let midLat = (all.y0 + all.y1) / 2, midLon = (all.x0 + all.x1) / 2
        let east = Self.metresPerDegree * max(1e-6, cos(midLat * .pi / 180))
        func metres(_ p: Point) -> Point { Point(x: (p.x - midLon) * east, y: (midLat - p.y) * Self.metresPerDegree) }
        let scale = min((Self.width - 2 * Self.padding) / max(1, (all.x1 - all.x0) * east), (Self.height - 2 * Self.padding) / max(1, (all.y1 - all.y0) * Self.metresPerDegree))
        func onPage(_ m: Point) -> Point { Point(x: Self.width / 2 + m.x * scale, y: Self.height / 2 + m.y * scale) }

        let inMetres = land.map { $0.ring.map(metres) }
        pieces = zip(land, inMetres).map { Piece(who: $0.who, name: $0.name, points: $1.map(onPage)) }
        var meets: [Point] = []
        for i in inMetres.indices { for j in inMetres.indices where j > i {
            if let point = Self.meetingPoint(inMetres[i], inMetres[j]) { meets.append(onPage(point)) }
        } }
        self.meets = meets

        // the co-op's reviewed corridor
        var network: [[Point]] = []
        for project in state.projects where project.kind == "woodland" {
            let layers = (state.woodlandLayers?.list ?? []).last { $0["projectId"]?.text == project.id && $0["status"]?.text == "reviewed" }?["layers"]
            for feature in (layers?["retained"]?.list ?? []) + (layers?["coreAreas"]?.list ?? []) {
                for polygon in Self.polygons(feature["geometry"]) {
                    let rings = polygon.map(Self.ring)
                    if rings.allSatisfy({ $0 != nil }) { network += rings.compactMap { $0?.map { onPage(metres($0)) } } }
                }
            }
        }
        self.network = network

        let steps = [10.0, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000]
        let bar = steps.last { $0 * scale <= Self.width / 4 } ?? steps[0]
        self.scale = (bar * scale, bar >= 1000 ? "\(Int(bar / 1000)) km" : "\(Int(bar)) m")
        var lines = ["\(land.count) \(land.count == 1 ? "piece" : "pieces") of land on this map"]
        if !meets.isEmpty { lines.append(meets.count == 1 ? "Two of them sit side by side" : "\(meets.count) pairs sit side by side") }
        if hidden > 0 { lines.append(hidden == 1 ? "1 more piece is not shown, because its owner has not chosen to show it" : "\(hidden) more pieces are not shown, because their owners have not chosen to show them") }
        self.lines = lines
        label = "Map of the co-op’s land, north at the top. \(lines.joined(separator: ". ")).\(network.isEmpty ? "" : " The reviewed corridor is drawn too.")"
    }

    private static func ring(_ value: JSONValue?) -> [Point]? {
        guard let list = value?.list, list.count >= 4 else { return nil }
        let points = list.compactMap { point -> Point? in
            guard let pair = point.list, pair.count >= 2, let x = pair[0].number, let y = pair[1].number else { return nil }
            return Point(x: x, y: y)
        }
        return points.count == list.count ? points : nil
    }
    private static func polygons(_ geometry: JSONValue?) -> [[JSONValue]] {
        let coordinates = geometry?["coordinates"]?.list ?? []
        switch geometry?["type"]?.text {
        case "Polygon": return [coordinates]
        case "MultiPolygon": return coordinates.compactMap(\.list)
        default: return []
        }
    }
    private static func box(_ ring: [Point]) -> (x0: Double, y0: Double, x1: Double, y1: Double) {
        (ring.map(\.x).min()!, ring.map(\.y).min()!, ring.map(\.x).max()!, ring.map(\.y).max()!)
    }
    private static func cross(_ a: Point, _ b: Point, _ c: Point, _ d: Point) -> Bool {
        func side(_ p: Point, _ q: Point, _ r: Point) -> Int {
            let v = (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)
            return v > 0 ? 1 : v < 0 ? -1 : 0
        }
        return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0
    }
    private static func onto(_ p: Point, _ q: Point, _ r: Point) -> Point {
        let dx = r.x - q.x, dy = r.y - q.y, length = dx * dx + dy * dy
        let t = length > 0 ? max(0, min(1, ((p.x - q.x) * dx + (p.y - q.y) * dy) / length)) : 0
        return Point(x: q.x + t * dx, y: q.y + t * dy)
    }
    /// Where two rings, in metres, come within `near` of each other: the middle of that stretch.
    static func meetingPoint(_ a: [Point], _ b: [Point]) -> Point? {
        let p = box(a), q = box(b)
        if p.x0 - q.x1 > near || q.x0 - p.x1 > near || p.y0 - q.y1 > near || q.y0 - p.y1 > near { return nil }
        var close: [Point] = []
        func check(_ from: Point, _ to: Point) {
            if hypot(from.x - to.x, from.y - to.y) <= near { close.append(Point(x: (from.x + to.x) / 2, y: (from.y + to.y) / 2)) }
        }
        for i in 0..<(a.count - 1) { for j in 0..<(b.count - 1) {
            if cross(a[i], a[i + 1], b[j], b[j + 1]) { check(a[i], a[i]) }
            check(a[i], onto(a[i], b[j], b[j + 1]))
            check(a[i + 1], onto(a[i + 1], b[j], b[j + 1]))
            check(b[j], onto(b[j], a[i], a[i + 1]))
            check(b[j + 1], onto(b[j + 1], a[i], a[i + 1]))
        } }
        guard !close.isEmpty else { return nil }
        return Point(x: close.reduce(0) { $0 + $1.x } / Double(close.count), y: close.reduce(0) { $0 + $1.y } / Double(close.count))
    }
}
