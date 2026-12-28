import Foundation

/// An address on the website that this app can show itself: a co-op's short link or its public page
/// (AL1 in lib/app-links.mjs). Anything else belongs in the browser (AL2).
enum AppLink: Equatable {
    case coop(String), short(String)
    init?(_ url: URL) {
        let home = CommunityService.origin
        guard url.scheme == home.scheme, url.host == home.host, url.port == home.port, let parts = URLComponents(url: url, resolvingAgainstBaseURL: false) else { return nil }
        let path = parts.path.split(separator: "/", omittingEmptySubsequences: true).map(String.init)
        if path.count == 2, path[0] == "v", path[1].range(of: "^[a-z0-9](?:[a-z0-9]|-(?!-)){1,38}[a-z0-9]$", options: .regularExpression) != nil { self = .short(path[1]) }
        else if path == ["network"], let id = parts.queryItems?.first(where: { $0.name == "coop" })?.value, PublicSafety.validIdentifier(id) { self = .coop(id) }
        else { return nil }
    }
}

/// What is new, from `GET /api/news` (NW1 to NW5 in lib/news.mjs). The phone asks and writes the
/// notification itself, so no push service learns anything.
struct NewsAnswer: Decodable {
    struct Item: Decodable, Equatable {
        let key, kind, title, body, coopId: String
        var postId: String?
        var startsAt: Double?
        var timeZone: String?
        /// An event says when, in its own time zone.
        var line: String {
            guard let startsAt else { return body }
            let format = DateFormatter(); format.dateStyle = .medium; format.timeStyle = .short
            format.timeZone = timeZone.flatMap(TimeZone.init(identifier:)) ?? .current
            return "\(format.string(from: Date(timeIntervalSince1970: startsAt / 1000))) · \(body)"
        }
    }
    let now: Double
    let news: [Item]
}
/// NT1 to NT3 (docs/GROWTH.md): what this phone has told one sign-in already.
struct NewsBook: Codable, Equatable {
    /// NT1: a digest of the sign-in that turned it on. Another person's sign-in is never told anything.
    let session: String
    var since: Double
    var seen: [String] = []
    /// NT2: each piece of news once. NT3: whatever was on screen in Home is not told again.
    mutating func fresh(_ answer: NewsAnswer) -> [NewsAnswer.Item] {
        let new = answer.news.filter { !seen.contains($0.key) }
        since = answer.now   // the server's clock wins, so a phone whose clock is ahead does not stay silent
        seen = Array((seen + new.map(\.key)).suffix(60))
        return new
    }
    mutating func looked(at now: Double) { since = max(since, now) }
}
/// The facts a member may share about their co-op (SP1 to SP5 in lib/share-picture.mjs).
struct ProgressWords: Decodable, Equatable {
    struct Progress: Decodable, Equatable { let joined, woodlots: Int }
    let title, headline, name, text, url, caption: String
    let facts: [String]
    let progress: Progress?
    var whole: String { "\(text)\n\(url)" }
}
extension SocialClient {
    func newsRequest(since: Double) throws -> URLRequest { try request("api/news", query: [.init(name: "after", value: String(Int64(since)))]) }
    func news(since: Double, configuration: URLSessionConfiguration = .ephemeral) async throws -> NewsAnswer {
        try await workspace().send(NewsAnswer.self, request: newsRequest(since: since), configuration: configuration)
    }
    func progress(_ coopID: String, configuration: URLSessionConfiguration = .ephemeral) async throws -> ProgressWords {
        let words = try await workspace().send(ProgressWords.self, request: request("api/share", query: [.init(name: "coop", value: coopID)]), configuration: configuration)
        guard words.url.hasPrefix(CommunityService.origin.absoluteString) else { throw WorkspaceError.invalid }
        return words
    }
}
extension CommunityClient {
    private struct One: Decodable { let coop: PublicCoop }
    private func fetch(_ url: URL, _ configuration: URLSessionConfiguration) async throws -> (Data, HTTPURLResponse) {
        configuration.httpCookieStorage = nil; configuration.urlCredentialStorage = nil; configuration.urlCache = nil
        configuration.httpShouldSetCookies = false; configuration.timeoutIntervalForRequest = 20
        let session = URLSession(configuration: configuration); defer { session.invalidateAndCancel() }
        let (data, response) = try await session.data(for: URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData), delegate: CommunityRedirectPolicy())
        guard let http = response as? HTTPURLResponse, data.count <= Self.maximumBytes else { throw CommunityError.invalid }
        return (data, http)
    }
    /// The public co-op a link leads to. A short link is asked of the website itself, so its visit is
    /// counted like any other (VL5) and a link that no longer opens says so.
    func coop(_ link: AppLink, configuration: () -> URLSessionConfiguration = { .ephemeral }) async throws -> PublicCoop {
        var link = link
        if case .short(let name) = link {
            let (_, answer) = try await fetch(CommunityService.page("v/\(name)"), configuration())
            guard (300..<400).contains(answer.statusCode) else { throw answer.statusCode == 404 ? CommunityError.gone : CommunityError.unavailable }
            guard let place = answer.value(forHTTPHeaderField: "Location"), let url = URL(string: place, relativeTo: CommunityService.origin)?.absoluteURL, let next = AppLink(url), case .coop = next else { throw CommunityError.invalid }
            link = next
        }
        guard case .coop(let id) = link else { throw CommunityError.invalid }
        var page = URLComponents(url: CommunityService.page("api/network"), resolvingAgainstBaseURL: false)!
        page.queryItems = [.init(name: "id", value: id)]
        let (data, answer) = try await fetch(page.url!, configuration())
        guard answer.statusCode == 200 else { throw answer.statusCode == 404 ? CommunityError.gone : CommunityError.unavailable }
        guard answer.mimeType?.lowercased() == "application/json", let one = try? JSONDecoder().decode(One.self, from: data), one.coop.id == id else { throw CommunityError.invalid }
        return one.coop
    }
}

/// LK4 (docs/LOOK.md): which of the shared colors a name has. The website and the Android app do the same sum.
enum Person {
    static func color(_ name: String, of count: Int) -> Int { name.unicodeScalars.reduce(0) { ($0 * 31 + Int($1.value)) % 9973 } % count }
    /// The first letters of at most two words.
    static func letters(_ name: String) -> String {
        name.split(whereSeparator: \.isWhitespace).prefix(2).compactMap { word in word.first { $0.isLetter || $0.isNumber } }.map(String.init).joined().uppercased()
    }
}
