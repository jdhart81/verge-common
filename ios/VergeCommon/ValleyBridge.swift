import Foundation

/// A co-op with a reviewed valley plan (docs/PICK_YOUR_PART.md).
struct ValleyPlace: Decodable, Equatable { let place: String; let mine: Bool }

/// What the valley page may ask of the app (lib/app-bridge.mjs, AB1). The page is VergeCommon's own.
/// It never receives the sign-in: the app adds it to these requests, and to no others.
enum ValleyMessage: Equatable {
    case ask(ValleyAsk), signIn, invite, share(String)
    static let maximumBytes = 200_000
    init?(_ text: String) {
        guard text.utf8.count <= Self.maximumBytes, let value = (try? JSONSerialization.jsonObject(with: Data(text.utf8))) as? [String: Any] else { return nil }
        switch value["action"] as? String {
        case "signin": self = .signIn
        case "invite": self = .invite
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
    let coopID: String?
    let body: Data?
    init?(_ value: [String: Any]) {
        guard let id = value["id"] as? String, UUID(uuidString: id) != nil, let address = value["path"] as? String, let parts = URLComponents(string: address),
              parts.scheme == nil, parts.host == nil, parts.fragment == nil, Self.paths.contains(parts.path) else { return nil }
        let query = parts.queryItems ?? []
        guard query.isEmpty || (query.count == 1 && query[0].name == "coop" && UUID(uuidString: query[0].value ?? "") != nil) else { return nil }
        switch value["method"] as? String {
        case "GET": body = nil
        case "POST":
            guard let text = value["body"] as? String else { return nil }
            body = Data(text.utf8)
        default: return nil
        }
        self.id = id; path = parts.path; coopID = query.first?.value
    }
    func request(_ client: SocialClient) throws -> URLRequest {
        try client.request(String(path.dropFirst()), method: body == nil ? "GET" : "POST", query: coopID.map { [.init(name: "coop", value: $0)] } ?? [], body: body)
    }
    /// The answer as a call the page is waiting for. Only JSON goes back in.
    func reply(status: Int, data: Data) -> String {
        let object = data.count <= 1_000_000 ? (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] : nil
        let json = object.flatMap { try? JSONSerialization.data(withJSONObject: $0) }.map { String(decoding: $0, as: UTF8.self) } ?? "{}"
        return "window.vergeReply && window.vergeReply('\(id)',\(object == nil && status == 200 ? 0 : status),\(json.replacingOccurrences(of: "\u{2028}", with: " ").replacingOccurrences(of: "\u{2029}", with: " ")))"
    }
    static func page(_ coopID: String) -> URL {
        var parts = URLComponents(url: CommunityService.coopPage("valley/", id: coopID), resolvingAgainstBaseURL: false)!
        parts.queryItems?.append(.init(name: "app", value: "1"))
        return parts.url!
    }
    static func isOurs(_ url: URL) -> Bool { url.scheme == CommunityService.origin.scheme && url.host == CommunityService.origin.host && url.port == CommunityService.origin.port }
    /// The page itself. Any other address opens in the browser, never in this view.
    static func stays(_ url: URL) -> Bool { isOurs(url) && (url.path == "/valley" || url.path == "/valley/") }
}
