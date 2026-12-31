import Foundation

/// Home (docs/SOCIAL_CORE.md): what `GET /api/feed` answers. The server decides what this person may see.
struct HomeFeed: Decodable {
    let items: [HomeItem]
    let coming: [HomeEvent]
    let coops: [HomeCoop]
    let step: HomeStep?
    let next: HomePage?
    var active: [HomeCoop] { coops.filter { $0.status == "active" } }
    var waiting: [HomeCoop] { coops.filter { $0.status == "pending" } }
    /// Co-ops a person can still post in.
    var open: [HomeCoop] { active.filter { $0.visibility != "archived" } }
    /// The next page after this one, without repeating a post that moved between them.
    func adding(_ older: HomeFeed) -> HomeFeed {
        let known = Set(items.map(\.id))
        return HomeFeed(items: items + older.items.filter { !known.contains($0.id) }, coming: coming, coops: coops, step: step, next: older.next)
    }
}
struct HomePage: Decodable, Equatable { let before: Int64; let beforeId: String }
struct HomeStep: Decodable {
    let id: String
    let tab: String
    let title: String
    let detail: String
    let button: String
    let coopId: String
    let coopName: String
    var isInvite: Bool { id == "invite" || id == "neighbor" }
    var page: URL {
        var url = URLComponents(url: CommunityService.coopPage("workspace/", id: coopId), resolvingAgainstBaseURL: false)!
        url.queryItems?.append(URLQueryItem(name: "tab", value: tab))
        return url.url!
    }
}
struct InviteMessage: Decodable, Equatable {
    let title: String
    let text: String
    let url: String
    var whole: String { "\(text)\n\(url)" }
}
struct HomeCoop: Decodable, Identifiable {
    struct Invite: Decodable { let invitation: Bool; let publicPage: Bool; let askSteward: Bool; let message: InviteMessage? }
    let id: String
    let name: String
    let visibility: String
    let status: String
    let steward: Bool
    let version: Int
    let memberCount: Int
    let waiting: Int
    let invite: Invite
    var valley: ValleyPlace? = nil
}
struct PostPhotoNote: Decodable, Equatable { let alt: String }
struct HomeReply: Decodable, Identifiable {
    let id: String
    let author: String
    let text: String
    let isYou: Bool
}
struct HomeItem: Decodable, Identifiable {
    let kind: String
    let id: String
    let at: Double
    let coopId: String
    let coopName: String
    let author: String
    let authorMemberId: String?
    let isYou: Bool?
    var words: String? = nil
    let text: String?
    let visibility: String?
    let replies: Int?
    let latest: [HomeReply]?
    let thanks: Int?
    let thanked: Bool?
    let photo: PostPhotoNote?
    var date: Date { Date(timeIntervalSince1970: at / 1000) }
}
struct HomeEvent: Decodable, Identifiable {
    let id: String
    let coopId: String
    let coopName: String
    let title: String
    let summary: String
    let startsAt: Double
    let endsAt: Double
    let timeZone: String
    let meetingDetails: String
    let goingCount: Int
    let yourResponse: String
    /// The time where the event is, so it reads the same as on the website.
    var when: String {
        let format = DateFormatter(); format.dateStyle = .medium; format.timeStyle = .short
        format.timeZone = TimeZone(identifier: timeZone) ?? .current
        return format.string(from: Date(timeIntervalSince1970: startsAt / 1000))
    }
}
struct ThanksCount: Decodable, Equatable {
    let count: Int
    let you: Bool
    var words: String { count == 1 ? "1 neighbor said thanks" : "\(count) neighbors said thanks" }
}
struct JoinResult: Decodable { let status: String? }
struct MadeInvitation: Decodable { let link: String; let message: InviteMessage }
struct SavedPhoto: Decodable { let id: String }

/// One post being sent. Every part keeps its own request identity, so a retry after a lost
/// answer checks the first attempt instead of posting twice.
struct PostAttempt {
    let coop: HomeCoop
    let text: String
    let visibility: String
    let photo: PreparedEvidenceFile?
    let alt: String
    let uploadID = UUID().uuidString.lowercased()
    let requestID = UUID().uuidString.lowercased()
    init(coop: HomeCoop, text: String, everyone: Bool = false, photo: PreparedEvidenceFile? = nil, alt: String = "") throws {
        let words = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !words.isEmpty, words.utf16.count <= 2000 else { throw WorkspaceError.rejected("Write a post of up to 2,000 characters.") }
        guard alt.utf16.count <= 200 else { throw WorkspaceError.rejected("Describe the photo in up to 200 characters.") }
        self.coop = coop; self.text = words; self.photo = photo; self.alt = alt.trimmingCharacters(in: .whitespacesAndNewlines)
        visibility = everyone && coop.steward && coop.visibility == "public" ? "public" : "members"
    }
    func command(assetID: String?) -> WorkspaceCommand {
        var payload: [String: CommandValue] = ["text": .text(text), "visibility": .text(visibility)]
        if let assetID { payload["assetId"] = .text(assetID); payload["alt"] = .text(alt) }
        return WorkspaceCommand(id: coop.id, version: coop.version, op: "post_update", payload: payload, requestId: requestID)
    }
}

/// What anyone can see before joining, from `GET /api/commons` (lib/commons-feed.mjs). It names nobody.
struct CommonsFeed: Decodable {
    struct Photo: Decodable { let alt: String }
    struct Item: Decodable, Identifiable {
        let kind, id, coopId, coopName, region, text: String
        let at: Double
        var photo: Photo?
        var date: Date { Date(timeIntervalSince1970: at / 1000) }
    }
    struct Coming: Decodable, Identifiable { let id, coopId, coopName, region, title, summary, timeZone: String; let startsAt: Double }
    let items: [Item]
    let coming: [Coming]
}
struct SocialClient {
    /// Nil only for a photo on a public page.
    let token: String?
    static let maximumPhotoBytes = 2 * 1024 * 1024
    private struct ThanksBody: Encodable { let id: String; let updateId: String; let thanked: Bool }
    private struct InvitationBody: Encodable { let action = "create"; let id: String; let label: String }

    func request(_ path: String, method: String = "GET", query: [URLQueryItem] = [], body: Data? = nil, type: String = "application/json") throws -> URLRequest {
        var parts = URLComponents(url: CommunityService.page(path), resolvingAgainstBaseURL: false)!
        if !query.isEmpty { parts.queryItems = query }
        var request = URLRequest(url: parts.url!)
        request.httpMethod = method; request.cachePolicy = .reloadIgnoringLocalCacheData
        if let token { request.setValue("Bearer \(try DeviceCredential.validate(token))", forHTTPHeaderField: "Authorization") }
        request.setValue(CommunityService.origin.absoluteString, forHTTPHeaderField: "Origin")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let body { request.httpBody = body; request.setValue(type, forHTTPHeaderField: "Content-Type") }
        return request
    }
    func workspace() throws -> WorkspaceClient {
        guard let token else { throw WorkspaceError.unauthorized }
        return WorkspaceClient(token: token)
    }
    private func json<T: Encodable>(_ value: T) throws -> Data {
        let encoder = JSONEncoder(); encoder.outputFormatting = [.sortedKeys]; return try encoder.encode(value)
    }
    func feedRequest(_ page: HomePage? = nil) throws -> URLRequest {
        try request("api/feed", query: page.map { [.init(name: "before", value: String($0.before)), .init(name: "beforeId", value: $0.beforeId)] } ?? [])
    }
    /// Asked with no sign-in, signed in or not.
    static func commons(configuration: URLSessionConfiguration = .ephemeral) async throws -> CommonsFeed {
        try await WorkspaceClient(token: "").send(CommonsFeed.self, request: SocialClient(token: nil).request("api/commons"), configuration: configuration)
    }
    func feed(_ page: HomePage? = nil, configuration: URLSessionConfiguration = .ephemeral) async throws -> HomeFeed {
        try await workspace().send(HomeFeed.self, request: feedRequest(page), configuration: configuration)
    }
    func thanksRequest(_ item: HomeItem, thanked: Bool) throws -> URLRequest {
        try request("api/thanks", method: "POST", body: json(ThanksBody(id: item.coopId, updateId: item.id, thanked: thanked)))
    }
    func thank(_ item: HomeItem, thanked: Bool, configuration: URLSessionConfiguration = .ephemeral) async throws -> ThanksCount {
        try await workspace().send(ThanksCount.self, request: thanksRequest(item, thanked: thanked), configuration: configuration)
    }
    func uploadRequest(_ photo: PreparedEvidenceFile, coopID: String, uploadID: String) throws -> URLRequest {
        guard photo.contentType == "image/jpeg", photo.bytes.count <= Self.maximumPhotoBytes else { throw EvidenceQueueError.invalid }
        let boundary = "VergeCommon-\(uploadID)"
        var body = Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"file\"; filename=\"photo.jpg\"\r\nContent-Type: image/jpeg\r\n\r\n".utf8)
        body.append(photo.bytes); body.append(Data("\r\n--\(boundary)--\r\n".utf8))
        return try request("api/files", method: "POST", query: [.init(name: "workspace", value: coopID), .init(name: "uploadId", value: uploadID), .init(name: "for", value: "post")], body: body, type: "multipart/form-data; boundary=\(boundary)")
    }
    /// Sends the photo, then the post. Repeating the same attempt never posts twice.
    func post(_ attempt: PostAttempt, configuration: () -> URLSessionConfiguration = { .ephemeral }) async throws {
        var assetID: String?
        if let photo = attempt.photo {
            assetID = try await workspace().send(SavedPhoto.self, request: uploadRequest(photo, coopID: attempt.coop.id, uploadID: attempt.uploadID), configuration: configuration()).id
        }
        _ = try await workspace().submit(attempt.command(assetID: assetID), configuration: configuration())
    }
    func joinRequest(_ coopID: String, name: String, requestID: String) throws -> URLRequest {
        let command = WorkspaceCommand(id: coopID, version: 0, op: "request_membership", payload: ["name": .text(name)], requestId: requestID)
        return try request("api/workspaces", method: "POST", body: json(command))
    }
    /// True when the co-op takes people straight in; false when a steward answers first.
    func join(_ coopID: String, name: String, requestID: String, configuration: URLSessionConfiguration = .ephemeral) async throws -> Bool {
        let name = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty, name.utf16.count <= 80 else { throw WorkspaceError.rejected("Enter the name your neighbors will see, up to 80 characters.") }
        return try await workspace().send(JoinResult.self, request: joinRequest(coopID, name: name, requestID: requestID), configuration: configuration).status == "active"
    }
    func invitation(_ coopID: String, label: String, configuration: URLSessionConfiguration = .ephemeral) async throws -> InviteMessage {
        let made = try await workspace().send(MadeInvitation.self, request: request("api/invitations", method: "POST", body: json(InvitationBody(id: coopID, label: label))), configuration: configuration)
        guard made.message.url.hasPrefix(CommunityService.origin.absoluteString) else { throw WorkspaceError.invalid }
        return made.message
    }
    func photo(coopID: String, postID: String, configuration: URLSessionConfiguration = .ephemeral) async throws -> Data {
        configuration.httpCookieStorage = nil; configuration.urlCredentialStorage = nil; configuration.urlCache = nil
        configuration.httpShouldSetCookies = false; configuration.timeoutIntervalForRequest = 20
        let session = URLSession(configuration: configuration); defer { session.invalidateAndCancel() }
        let request = try request("api/photos", query: [.init(name: "coop", value: coopID), .init(name: "post", value: postID)])
        let (file, response) = try await session.download(for: request, delegate: CommunityRedirectPolicy())
        defer { try? FileManager.default.removeItem(at: file) }
        guard let http = response as? HTTPURLResponse, http.statusCode == 200, http.mimeType?.hasPrefix("image/") == true,
              let size = try file.resourceValues(forKeys: [.fileSizeKey]).fileSize, size <= Self.maximumPhotoBytes else { throw WorkspaceError.unavailable }
        return try Data(contentsOf: file)
    }
}
