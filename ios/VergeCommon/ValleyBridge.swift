import Foundation

/// A co-op with a reviewed valley plan (docs/PICK_YOUR_PART.md).
struct ValleyPlace: Decodable, Equatable { let place: String; let mine: Bool }

/// What the valley page may ask of the app (lib/app-bridge.mjs, AB1). The page is VergeCommon's own.
/// It never receives the sign-in: the app adds it to these requests, and to no others.
enum ValleyMessage: Equatable {
    case ask(ValleyAsk), signIn, share(String)
    /// The co-op to bring a neighbor into, when the page knows it.
    case invite(String?)
    /// AB3, AB4: what this app can do beyond asking. `canDo` tells the page, so an older app shows no button for these.
    case whereNow, cheer, neighbors
    static let canDo = "window.vergeCan=['where','cheer','neighbors'];"
    /// The answer to `whereNow`: the person's position once, or that there is none.
    static func place(_ at: (longitude: Double, latitude: Double)?) -> String {
        "window.vergeWhere && window.vergeWhere(\(at.map { String(format: "[%.6f,%.6f]", locale: Locale(identifier: "en_US_POSIX"), $0.longitude, $0.latitude) } ?? "null"))"
    }
    static let maximumBytes = 200_000
    init?(_ text: String) {
        guard text.utf8.count <= Self.maximumBytes, let value = (try? JSONSerialization.jsonObject(with: Data(text.utf8))) as? [String: Any] else { return nil }
        switch value["action"] as? String {
        case "signin": self = .signIn
        case "where": self = .whereNow
        case "cheer": self = .cheer
        case "neighbors": self = .neighbors
        case "invite": self = .invite((value["coop"] as? String).flatMap { UUID(uuidString: $0) == nil ? nil : $0 })
        case "share":
            guard let words = value["text"] as? String, words.utf16.count <= 500, let address = (value["url"] as? String).flatMap(URL.init(string:)), ValleyAsk.isOurs(address) else { return nil }
            self = .share("\(words)\n\(address.absoluteString)")
        case "ask":
            guard let ask = ValleyAsk(value) else { return nil }
            self = .ask(ask)
        default: return nil
        }
    }
}
struct ValleyAsk: Equatable {
    static let paths: Set<String> = ["/api/valley", "/api/valley/part", "/guide/valley"]
    let id: String
    let path: String
    /// One co-op, or one town by its name and state.
    let about: URLQueryItem?
    let body: Data?
    init?(_ value: [String: Any]) {
        guard let id = value["id"] as? String, UUID(uuidString: id) != nil, let address = value["path"] as? String, let parts = URLComponents(string: address),
              parts.scheme == nil, parts.host == nil, parts.fragment == nil, Self.paths.contains(parts.path) else { return nil }
        let query = parts.queryItems ?? []
        guard query.count <= 1 else { return nil }
        if let one = query.first {
            let said = one.value ?? ""
            guard (one.name == "coop" && UUID(uuidString: said) != nil) || (one.name == "town" && parts.path == "/api/valley" && said.range(of: "^[\\p{L}.' -]{1,60}, [A-Za-z ]{2,30}$", options: .regularExpression) != nil) else { return nil }
        }
        switch value["method"] as? String {
        case "GET": body = nil
        case "POST":
            guard let text = value["body"] as? String else { return nil }
            body = Data(text.utf8)
        default: return nil
        }
        self.id = id; path = parts.path; about = query.first
    }
    func request(_ client: SocialClient) throws -> URLRequest {
        try client.request(String(path.dropFirst()), method: body == nil ? "GET" : "POST", query: about.map { [$0] } ?? [], body: body)
    }
    /// The answer as a call the page is waiting for. Only JSON goes back in.
    func reply(status: Int, data: Data) -> String {
        let object = data.count <= 1_000_000 ? (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] : nil
        let json = object.flatMap { try? JSONSerialization.data(withJSONObject: $0) }.map { String(decoding: $0, as: UTF8.self) } ?? "{}"
        return "window.vergeReply && window.vergeReply('\(id)',\(object == nil && status == 200 ? 0 : status),\(json.replacingOccurrences(of: "\u{2028}", with: " ").replacingOccurrences(of: "\u{2029}", with: " ")))"
    }
    static func page(_ coopID: String?, invited: Bool = false) -> URL {
        var parts = URLComponents(url: coopID.map { CommunityService.coopPage("landscape/", id: $0) } ?? CommunityService.page("landscape/"), resolvingAgainstBaseURL: false)!
        parts.queryItems = (parts.queryItems ?? []) + [.init(name: "app", value: "1")] + (invited && coopID != nil ? [.init(name: "invited", value: "1")] : [])
        return parts.url!
    }
    static func isOurs(_ url: URL) -> Bool { url.scheme == CommunityService.origin.scheme && url.host == CommunityService.origin.host && url.port == CommunityService.origin.port }
    /// The page itself. Any other address opens in the browser, never in this view.
    static func stays(_ url: URL) -> Bool { isOurs(url) && ["/landscape", "/landscape/", "/valley", "/valley/"].contains(url.path) }
}
