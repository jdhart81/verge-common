import PhotosUI
import SwiftUI

/// Which tab is showing, so one screen can send a person to another.
@MainActor final class AppPlace: ObservableObject {
    /// Three places (docs/FRONT_DOOR.md): the valley, the people in it, and what is yours.
    enum Tab { case valley, home, coops }
    @Published var tab: Tab = .valley
    /// A page one step inside a tab. The co-ops belong to Neighbors, the map and the journal to Me.
    enum Page { case discover, map, journal }
    @Published var page: Page?
    func open(_ page: Page) { tab = page == .discover ? .home : .coops; withAnimation(.easeOut(duration: 0.22)) { self.page = page } }
    @Published var supporting = false
    /// The valley page, open over everything (docs/PICK_YOUR_PART.md).
    @Published var valley: ValleyVisit?
    /// Where to go back to once the person has signed in.
    @Published var valleyAfterSignIn: ValleyVisit?
    /// A link or a notification asked for this.
    @Published var opening: Opening?
}
/// Post photos, in memory only and only while this person is signed in.
@MainActor final class PostPhotos: ObservableObject {
    private let cache = NSCache<NSString, UIImage>()
    init() { cache.totalCostLimit = 60 * 1024 * 1024 }
    func clear() { cache.removeAllObjects() }
    func image(coopID: String, postID: String, client: SocialClient) async -> UIImage? {
        let key = "\(coopID)/\(postID)" as NSString
        if let known = cache.object(forKey: key) { return known }
        guard let data = try? await client.photo(coopID: coopID, postID: postID), let image = UIImage(data: data) else { return nil }
        cache.setObject(image, forKey: key, cost: Int(image.size.width * image.size.height * 4))
        return image
    }
}
struct PostPhotoView: View {
    @EnvironmentObject var photos: PostPhotos
    @EnvironmentObject var account: DeviceAccount
    let coopID: String
    let postID: String
    let alt: String
    @State private var image: UIImage?
    @State private var failed = false
    var body: some View {
        Group {
            if let image { Image(uiImage: image).resizable().scaledToFit().clipShape(RoundedRectangle(cornerRadius: 10)) }
            else {
                RoundedRectangle(cornerRadius: 10).fill(Color.secondary.opacity(0.12)).frame(height: 180)
                    .overlay { if failed { Button("Photo didn’t load. Try again") { failed = false; Task { await load() } }.buttonStyle(.borderless) } else { ProgressView() } }
            }
        }
        .accessibilityElement(children: failed ? .contain : .ignore)
        .accessibilityLabel(alt.isEmpty ? "Photo with this post" : "Photo: \(alt)")
        .task(id: postID) { await load() }
    }
    private func load() async {
        guard image == nil else { return }
        image = await photos.image(coopID: coopID, postID: postID, client: account.socialClient())
        failed = image == nil && !Task.isCancelled
    }
}

@MainActor final class HomeModel: ObservableObject {
    @Published private(set) var feed: HomeFeed?
    @Published private(set) var loading = false
    @Published var message: String?
    private var turn = UUID()
    func clear() { turn = UUID(); feed = nil; loading = false; message = nil }
    func refresh(_ account: DeviceAccount) async {
        guard account.connected else { return clear() }
        let turn = UUID(); self.turn = turn; loading = true
        defer { if self.turn == turn { loading = false } }
        do {
            let latest = try await account.socialClient().feed()
            guard self.turn == turn else { return }
            feed = latest; message = nil
        } catch {
            guard self.turn == turn, !Task.isCancelled else { return }
            // Losing access clears private posts; a lost connection keeps what was last loaded.
            if (error as? WorkspaceError)?.requiresAccessRefresh == true { feed = nil }
            message = WorkspaceError.readMessage(error)
        }
    }
    func older(_ account: DeviceAccount) async {
        guard let feed, let page = feed.next, !loading else { return }
        let turn = self.turn; loading = true
        defer { if self.turn == turn { loading = false } }
        do {
            let more = try await account.socialClient().feed(page)
            guard self.turn == turn else { return }
            self.feed = feed.adding(more)
        } catch { if self.turn == turn { message = WorkspaceError.readMessage(error) } }
    }
}

struct HomeView: View {
    @EnvironmentObject var account: DeviceAccount
    @EnvironmentObject var place: AppPlace
    @StateObject private var model = HomeModel()
    @State private var composing = false
    @State private var inviting = false
    @State private var sharing = false
    @EnvironmentObject private var news: NewsWatch
    @State private var safety: HomeSafetyAction?
    @State private var opened: HomeOpening?
    var body: some View {
        NavigationStack {
            List {
                if let message = model.message { Section { Text(message).foregroundStyle(.red); Button("Try again") { Task { await model.refresh(account) } }.disabled(model.loading) } }
                if !account.connected { signedOut }
                else if let feed = model.feed { content(feed) }
                else if model.loading { ProgressView("Loading what’s new…") }
            }
            // Under the list of co-ops this page is still alive: nothing of it may be read out there
            .accessibilityHidden(place.page == .discover)
            .navigationTitle("Neighbors").navigationBarTitleDisplayMode(.inline).onPaper()
            .toolbar {
                SupportButton()
                if let feed = model.feed, !feed.open.isEmpty { ToolbarItem(placement: .primaryAction) { Button { composing = true } label: { Label("New post", systemImage: "square.and.pencil") } } }
            }
            .refreshable { await model.refresh(account) }
            .navigationDestination(item: $opened) { HomeDiscussion(opening: $0) }
            .onChange(of: opened) { before, now in if before != nil, now == nil { reload() } }
            .task(id: account.sessionID) { opened = nil; model.clear(); await model.refresh(account) }
            .onChange(of: place.valley) { _, now in if now == nil { reload() } }
            // Coming back from the list of co-ops, a person may have joined one
            .onChange(of: place.page) { before, now in if before == .discover, now == nil { reload() } }
            .onChange(of: place.tab) { _, tab in if tab == .home, account.connected { Task { await model.refresh(account) } } }
            .sheet(isPresented: $composing) { if let feed = model.feed { HomeComposer(coops: feed.open) { reload() } } }
            .sheet(isPresented: $inviting) { if let feed = model.feed { InviteNeighbor(coops: feed.open.filter { $0.invite.message != nil || $0.invite.invitation }) } }
            .sheet(isPresented: $sharing) { if let feed = model.feed { ShareProgress(coops: feed.open) } }
            .onChange(of: model.loading) { _, loading in if !loading, model.feed != nil { news.looked() } }
            .sheet(item: $safety) { HomeSafetyForm(action: $0) { reload() } }
        }
    }
    private func reload() { Task { await model.refresh(account) } }
    @ViewBuilder private var signedOut: some View {
        Section { ValleyHeader(title: "See what neighbors are doing", line: "Two woods can grow into one.", grows: true) }
        HappeningNow()
        Section {
            Text("Join in with your land, or without any. Your own co-op’s posts and walks show here too.")
            Button { place.tab = .valley } label: { Text("Find my land").frame(maxWidth: .infinity, minHeight: 32) }.buttonStyle(.borderedProminent).foregroundStyle(Color.onVerge).listRowSeparator(.hidden)
            Button { place.open(.discover) } label: { Text("Look at the co-ops").frame(maxWidth: .infinity, minHeight: 32) }.buttonStyle(.bordered).listRowSeparator(.hidden)
            Button("I have an account") { place.tab = .coops }
        }
        SeasonSection()
    }
    @ViewBuilder private func content(_ feed: HomeFeed) -> some View {
        ForEach(feed.waiting) { coop in Section { Label("You asked to join \(coop.name). A steward will answer.", systemImage: "clock") } }
        if feed.active.isEmpty {
            Section { ValleyHeader(title: "Start with your own land, or with your neighbors", grows: true) }
            Section {
                Button("Find my land") { place.tab = .valley }
                Button("Look at the co-ops") { place.open(.discover) }
                Link("Start a co-op", destination: CommunityService.page("workspace/"))
            }
            HappeningNow()
            SeasonSection()
        } else {
            Section { ValleyHeader(title: greeting, line: feed.active.count == 1 ? feed.active[0].name : "\(feed.active.count) co-ops", grows: true) }
            if !feed.open.isEmpty {
                Section {
                    Button { composing = true } label: {
                        HStack(spacing: 12) {
                            Face(name: account.displayName ?? ""); Text("Share something you saw").foregroundStyle(.primary); Spacer()
                            Image(systemName: "camera.fill").font(.title3).foregroundStyle(Color.verge)
                        }.contentShape(Rectangle())
                    }.accessibilityLabel("Share something you saw")
                }
            }
            if let coop = feed.open.first(where: { $0.valley?.mine == false }), let valley = coop.valley {
                Section { ValleyInvitation(coopID: coop.id, name: coop.name, valley: valley) }.listRowBackground(Color.moss)
            }
            if let step = feed.step {
                Section {
                    VStack(alignment: .leading, spacing: 8) {
                        Label("Your next step · \(step.coopName)", systemImage: "signpost.right.fill").font(.caption.weight(.semibold)).foregroundStyle(Color.verge)
                        Text(step.title).font(.headline)
                        Text(step.detail).font(.subheadline)
                        Group {
                            if step.isInvite && canInvite(feed) { Button { inviting = true } label: { Text(step.button).frame(minHeight: 28) } }
                            else { Link(destination: step.page) { Text(step.button).frame(minHeight: 28) } }
                        }.buttonStyle(.borderedProminent).foregroundStyle(Color.onVerge).padding(.top, 2)
                    }.padding(.vertical, 6)
                }.listRowBackground(Color.moss)
            }
            if !feed.coming.isEmpty {
                Section("Coming up") { ForEach(feed.coming) { HomeEventRow(event: $0, version: version(feed, $0.coopId), saved: reload) } }
            }
            Section("What’s new") {
                if feed.items.isEmpty { Text("Nothing yet. Say hello, or share a photo of something you saw today.").foregroundStyle(.secondary) }
                ForEach(feed.items) { item in
                    if item.kind == "post" { HomePost(item: item, coop: feed.coops.first { $0.id == item.coopId }, safety: $safety, opened: $opened, saved: reload) }
                    else if let words = item.words, ["part", "grew"].contains(item.kind) {
                        // SN3: who added a part is told only to a steward; the server decides
                        VStack(alignment: .leading, spacing: 6) {
                            Label(words, systemImage: "mountain.2.fill").font(.headline)
                            Text("\(item.coopName) · \(item.date, format: .dateTime.month().day())").font(.caption)
                            Button("See the landscape") { place.valley = ValleyVisit(coopID: item.coopId, name: item.coopName) }.buttonStyle(.borderless).frame(minHeight: 28)
                        }.padding(.vertical, 6).listRowBackground(Color.moss)
                    }
                    else if item.kind == "joined" {
                        HStack(spacing: 12) {
                            Face(name: item.author).overlay(alignment: .bottomTrailing) { Image(systemName: "leaf.circle.fill").font(.footnote).symbolRenderingMode(.palette).foregroundStyle(.white, Color(hex: "#2F7D55")).offset(x: 4, y: 3).accessibilityHidden(true) }
                            VStack(alignment: .leading, spacing: 3) {
                                Text("\(item.author) joined \(item.coopName)").font(.headline)
                                Text(item.date, format: .dateTime.month().day()).font(.caption)
                            }
                        }.padding(.vertical, 6).listRowBackground(Color.moss)
                    }
                }
                if feed.next != nil { Button(model.loading ? "Loading…" : "Show older") { Task { await model.older(account) } }.disabled(model.loading) }
            }
            ForEach(feed.open.filter { $0.valley?.mine == true }) { coop in Section { ValleyInvitation(coopID: coop.id, name: coop.name, valley: coop.valley!) } }
            if canInvite(feed) {
                Section("Bring in a neighbor") {
                    Text("A corridor grows from one piece of land to the next.").foregroundStyle(.secondary)
                    Button("Invite a neighbor") { inviting = true }
                }
            }
            Section { Button("Look at other co-ops") { place.open(.discover) } }
            if !feed.open.isEmpty {
                Section("Show what you are building") { Button("Share our progress") { sharing = true } }
            }
            NewsSwitch()
            if feed.items.count < 3 { SeasonSection() }
        }
    }
    private var greeting: String {
        let hour = Calendar.current.component(.hour, from: Date())
        let words = hour < 5 || hour >= 18 ? "Good evening" : hour < 12 ? "Good morning" : "Good afternoon"
        let first = account.displayName?.split(whereSeparator: \.isWhitespace).first.map(String.init) ?? ""
        return first.isEmpty ? words : "\(words), \(first)"
    }
    private func canInvite(_ feed: HomeFeed) -> Bool { feed.open.contains { $0.invite.message != nil || $0.invite.invitation } }
    private func version(_ feed: HomeFeed, _ id: String) -> Int { feed.coops.first { $0.id == id }?.version ?? 0 }
}

/// "Happening now" (docs/OPEN_DOOR.md): what co-ops have chosen to show everyone. Shows nothing when there is nothing.
struct HappeningNow: View {
    @EnvironmentObject private var place: AppPlace
    @EnvironmentObject private var safety: PublicSafetyStore
    @State private var feed: CommonsFeed?
    var body: some View {
        let hidden = Set(safety.hidden.map(\.id))
        let coming = feed?.coming.filter { !hidden.contains($0.coopId) } ?? [], items = feed?.items.filter { !hidden.contains($0.coopId) } ?? []
        Group {
            if !coming.isEmpty || !items.isEmpty {
                Section("Happening now") {
                    ForEach(coming) { event in
                        Button { open(event.coopId) } label: {
                            HStack(spacing: 12) {
                                DateTile(date: Date(timeIntervalSince1970: event.startsAt / 1000), zone: TimeZone(identifier: event.timeZone) ?? .current)
                                VStack(alignment: .leading, spacing: 3) { Text(event.title).font(.headline); Text(event.summary).font(.subheadline).lineLimit(2); Text("\(event.coopName) · \(event.region)").font(.caption).foregroundStyle(.secondary) }
                                Spacer(minLength: 0)
                            }.contentShape(Rectangle())
                        }.buttonStyle(.plain)
                    }
                    ForEach(items.prefix(8)) { item in
                        Button { open(item.coopId) } label: {
                            VStack(alignment: .leading, spacing: 8) {
                                HStack(spacing: 10) {
                                    CoopTile(name: item.coopName)
                                    VStack(alignment: .leading, spacing: 2) { Text(item.coopName).font(.headline); Text("\(item.region) · \(item.kind == "coop" ? "started " : "")\(item.date, format: .dateTime.month().day())").font(.caption).foregroundStyle(.secondary) }
                                }
                                Text(item.text).font(.subheadline).lineLimit(5)
                                if let photo = item.photo { PostPhotoView(coopID: item.coopId, postID: item.id, alt: photo.alt).allowsHitTesting(false) }
                            }.padding(.vertical, 4).frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
                        }.buttonStyle(.plain)
                    }
                }
            } else { Color.clear.frame(height: 0).listRowBackground(Color.clear).listRowInsets(EdgeInsets()).accessibilityHidden(true) }
        }.task { if feed == nil { feed = try? await SocialClient.commons() } }
    }
    /// The co-op's own page, where a person can join, report it or hide it.
    private func open(_ id: String) { place.opening = .link(.coop(id)) }
}

struct HomePost: View {
    @EnvironmentObject var account: DeviceAccount
    let item: HomeItem
    let coop: HomeCoop?
    @Binding var safety: HomeSafetyAction?
    @Binding var opened: HomeOpening?
    var saved: () -> Void
    @State private var thanks: ThanksCount?
    @State private var busy = false
    @State private var message: String?
    @Environment(\.dynamicTypeSize) private var letters
    @State private var removing = false
    private var mine: Bool { item.isYou == true }
    private var now: ThanksCount { thanks ?? ThanksCount(count: item.thanks ?? 0, you: item.thanked ?? false) }
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .center, spacing: 10) {
                Face(name: item.author)
                VStack(alignment: .leading, spacing: 2) {
                    Text(mine ? "You" : item.author).font(.headline)
                    Text("\(item.coopName) · \(item.date.formatted(.dateTime.month().day().hour().minute()))\(item.visibility == "public" ? " · Everyone can see this" : "")").font(.caption).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
                }
                Spacer()
                Menu {
                    if mine { Button("Remove my post", role: .destructive) { removing = true } }
                    else {
                        Button("Report this post") { safety = HomeSafetyAction(item: item, version: coop?.version ?? 0, block: false) }
                        if item.authorMemberId != nil { Button("Block \(item.author)", role: .destructive) { safety = HomeSafetyAction(item: item, version: coop?.version ?? 0, block: true) } }
                    }
                } label: { Image(systemName: "ellipsis").frame(width: 44, height: 44) }.accessibilityLabel(mine ? "Options for your post" : "Options for the post by \(item.author)")
            }
            Text(item.text ?? "")
            if let photo = item.photo { PostPhotoView(coopID: item.coopId, postID: item.id, alt: photo.alt) }
            ForEach(item.latest ?? []) { reply in
                HStack(alignment: .top, spacing: 8) {
                    Face(name: reply.author, size: 24)
                    (Text(reply.isYou ? "You  " : "\(reply.author)  ").bold() + Text(reply.text)).font(.subheadline).lineLimit(3).frame(maxWidth: .infinity, alignment: .leading)
                }.padding(8).background(Color.paper, in: RoundedRectangle(cornerRadius: 12))
            }
            let row = letters.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4)) : AnyLayout(HStackLayout(spacing: 18))
            row {
                if mine { if now.count > 0 { Label("\(now.count)", systemImage: "heart").accessibilityLabel(now.words) } }
                else {
                    Button { Task { await thank() } } label: {
                        Label(now.count > 0 ? "\(now.you ? "Thanked" : "Thank") · \(now.count)" : now.you ? "Thanked" : "Thank", systemImage: now.you ? "heart.fill" : "heart").symbolEffect(.bounce, value: now.you).foregroundStyle(now.you ? Color.berry : .verge).frame(minHeight: 44)
                    }.tint(now.you ? .berry : .verge).disabled(busy).accessibilityLabel(now.you ? "Take back thanks" : "Say thanks").accessibilityValue(now.count > 0 ? now.words : "")
                }
                // A link inside a list row would claim the whole row and drop its words, so this is a button.
                Button { opened = HomeOpening(coopID: item.coopId, postID: item.id) } label: {
                    Label(item.replies == 0 ? "Reply" : item.replies == 1 ? "1 reply" : "\(item.replies ?? 0) replies", systemImage: "bubble.left").frame(minHeight: 44)
                }
                if item.visibility == "public", coop?.visibility == "public" {
                    ShareLink(item: CommunityService.page("activity/\(item.coopId)/update/\(item.id)/")) { Label("Share", systemImage: "square.and.arrow.up").frame(minHeight: 44) }
                }
            }.buttonStyle(.borderless).font(.subheadline)
            if let message { Text(message).font(.caption).foregroundStyle(.red) }
        }
        .padding(.vertical, 4)
        .sensoryFeedback(trigger: thanks?.you) { _, you in you == true ? .success : nil }
        .onChange(of: item.thanks) { _, _ in thanks = nil }
        .onChange(of: item.thanked) { _, _ in thanks = nil }
        .confirmationDialog("Remove this post? Its words and photo are deleted, and its replies go out of view.", isPresented: $removing, titleVisibility: .visible) {
            Button("Remove my post", role: .destructive) { Task { await remove() } }
        }
    }
    private func thank() async {
        guard !busy else { return }
        busy = true; message = nil; defer { busy = false }
        do { thanks = try await account.socialClient().thank(item, thanked: !now.you) } catch { message = error.localizedDescription }
    }
    private func remove() async {
        guard !busy else { return }
        busy = true; message = nil; defer { busy = false }
        do { _ = try await account.client().submit(WorkspaceCommand(id: item.coopId, version: coop?.version ?? 0, op: "remove_own_update", payload: ["id": .text(item.id)])); saved() }
        catch WorkspaceError.conflict { message = "Your co-op changed a moment ago. Remove it again now."; saved() }
        catch { message = error.localizedDescription }
    }
}

struct HomeOpening: Hashable { let coopID: String; let postID: String }
/// The whole conversation, on the same screen My co-ops uses.
struct HomeDiscussion: View {
    @Environment(\.dismiss) private var dismiss
    let opening: HomeOpening
    var body: some View { MemberDiscussion(workspaceID: opening.coopID, updateID: opening.postID, saved: { _ in }, accessLost: { dismiss() }) }
}

struct HomeEventRow: View {
    @EnvironmentObject var account: DeviceAccount
    let event: HomeEvent
    let version: Int
    var saved: () -> Void
    @State private var busy = false
    @State private var message: String?
    private let answers = [("going", "I’m going"), ("interested", "Maybe"), ("not_going", "Can’t")]
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 12) {
                DateTile(date: Date(timeIntervalSince1970: event.startsAt / 1000), zone: TimeZone(identifier: event.timeZone) ?? .current)
                VStack(alignment: .leading, spacing: 3) {
                    Text(event.title).font(.headline)
                    Text("\(event.when) · \(event.coopName) · \(event.goingCount) going").font(.caption).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
                }
            }
            Text(event.summary)
            if !event.meetingDetails.isEmpty { Text("Where to meet: \(event.meetingDetails)").font(.subheadline).foregroundStyle(.secondary) }
            HStack {
                ForEach(answers, id: \.0) { response, label in
                    let chosen = event.yourResponse == response
                    Button { Task { await answer(response) } } label: { Text(label).fontWeight(chosen ? .semibold : .regular).foregroundStyle(chosen ? Color.onVerge : .verge).padding(.horizontal, 14).frame(minHeight: 44).background(chosen ? Color.verge : .moss, in: Capsule()) }
                        .buttonStyle(.plain).opacity(busy ? 0.5 : 1).disabled(busy)
                        .accessibilityAddTraits(event.yourResponse == response ? .isSelected : [])
                }
            }
            if let message { Text(message).font(.caption).foregroundStyle(.red) }
        }.padding(.vertical, 4)
    }
    private func answer(_ response: String) async {
        guard !busy else { return }
        busy = true; message = nil; defer { busy = false }
        do { _ = try await account.client().submit(WorkspaceCommand(id: event.coopId, version: version, op: "event_rsvp", payload: ["id": .text(event.id), "response": .text(response)])); saved() }
        catch { message = error.localizedDescription }
    }
}

/// Choosing one photo for a post. It is redrawn first, so the place it was taken is left out.
struct PostPhotoField: View {
    @Binding var photo: PreparedEvidenceFile?
    @Binding var alt: String
    @State private var chosen: PhotosPickerItem?
    @State private var preparing = false
    @State private var message: String?
    var body: some View {
        Section {
            if let photo, let image = UIImage(data: photo.bytes) {
                Image(uiImage: image).resizable().scaledToFit().frame(maxHeight: 260).accessibilityLabel("The photo you chose")
                TextField("What does it show? (optional)", text: $alt)
                Button("Remove photo", role: .destructive) { self.photo = nil; alt = ""; chosen = nil }
            } else {
                PhotosPicker(selection: $chosen, matching: .images, preferredItemEncoding: .current) { Label("Add a photo", systemImage: "camera") }
            }
            if preparing { ProgressView("Preparing photo…") }
            if let message { Text(message).foregroundStyle(.red) }
        } footer: { Text("Where it was taken is removed. Check that nobody is in it who has not agreed.") }
        .onChange(of: chosen) { _, item in
            guard let item else { return }
            preparing = true; message = nil
            Task {
                defer { preparing = false }
                do {
                    guard let source = try await item.loadTransferable(type: Data.self) else { throw EvidenceQueueError.invalid }
                    photo = try await Task.detached { try PreparedEvidenceFile.postPhoto(source) }.value
                } catch { message = "That photo could not be used. Choose another one."; chosen = nil }
            }
        }
    }
}

struct HomeComposer: View {
    static let starters = ["Hello, I’m new here. ", "Today I saw ", "On my land I ", "Could anyone help with "]
    @EnvironmentObject var account: DeviceAccount
    @Environment(\.dismiss) private var dismiss
    let coops: [HomeCoop]
    var saved: () -> Void
    @State private var coopID = ""
    @State private var text = ""
    @State private var everyone = false
    @State private var photo: PreparedEvidenceFile?
    @State private var alt = ""
    @State private var attempt: PostAttempt?
    @State private var sending = false
    @State private var message: String?
    private var coop: HomeCoop? { coops.first { $0.id == coopID } ?? coops.first }
    private var mayBePublic: Bool { coop.map { $0.steward && $0.visibility == "public" } ?? false }
    var body: some View {
        NavigationStack {
            Form {
                if let message { Section { Text(message).foregroundStyle(.red) } }
                Section {
                    TextField("What did you see or do on your land?", text: $text, axis: .vertical).accessibilityLabel("Your post").lineLimit(4...10)
                    // OD6: first words for an empty box. A press only fills it.
                    if text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || Self.starters.contains(text) {
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 8) { ForEach(Self.starters, id: \.self) { words in
                                Button { text = words } label: { Text(words.trimmingCharacters(in: .whitespaces) + "…").font(.subheadline).foregroundStyle(text == words ? Color.onVerge : .verge).padding(.horizontal, 14).frame(minHeight: 44).background(text == words ? Color.verge : .moss, in: Capsule()) }.buttonStyle(.plain)
                            } }
                        }.listRowSeparator(.hidden, edges: .top)
                    }
                    if coops.count > 1 {
                        Picker("Post to", selection: $coopID) { ForEach(coops) { Text($0.name).tag($0.id) } }
                    }
                    if mayBePublic { Toggle("Show it to everyone, on the public page", isOn: $everyone) }
                } footer: { Text(everyone && mayBePublic ? "Anyone can see this post. Replies stay with members." : "Only members of \(coop?.name ?? "your co-op") see this.") }
                PostPhotoField(photo: $photo, alt: $alt)
                if sending { ProgressView("Posting…") }
            }
            .disabled(sending || attempt != nil)
            .onPaper().navigationTitle("New post").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() }.disabled(sending) }
                ToolbarItem(placement: .confirmationAction) {
                    Button(attempt == nil ? "Post" : "Try again") { Task { await send() } }.disabled(sending || text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                }
            }
            .interactiveDismissDisabled(sending || attempt != nil)
            .onAppear { if coopID.isEmpty { coopID = coops.first?.id ?? "" } }
        }
    }
    private func send() async {
        guard !sending, let coop else { return }
        sending = true; message = nil; defer { sending = false }
        let session = account.sessionID
        do {
            let now = try attempt ?? PostAttempt(coop: coop, text: text, everyone: everyone, photo: photo, alt: alt)
            attempt = now
            try await account.socialClient().post(now)
            guard account.sessionID == session else { return }
            saved(); dismiss()
        } catch {
            guard account.sessionID == session else { return }
            // An answer that says no saved nothing, so the words can be changed. Without an answer it may have arrived.
            if (error as? WorkspaceError)?.isDefiniteRefusal != false { attempt = nil; message = error.localizedDescription }
            else { message = "No answer yet, so this may already be posted. Try again checks the same post and never posts it twice." }
        }
    }
}

struct InviteNeighbor: View {
    @EnvironmentObject var account: DeviceAccount
    @Environment(\.dismiss) private var dismiss
    let coops: [HomeCoop]
    @State private var coopID = ""
    @State private var who = ""
    @State private var made: InviteMessage?
    @State private var busy = false
    @State private var problem: String?
    private var coop: HomeCoop? { coops.first { $0.id == coopID } ?? coops.first }
    var body: some View {
        NavigationStack {
            Form {
                if coops.count > 1 { Picker("Which co-op?", selection: $coopID) { ForEach(coops) { Text($0.name).tag($0.id) } }.onChange(of: coopID) { _, _ in made = nil } }
                if let message = coop?.invite.message ?? made {
                    Section("What you send") {
                        Text(message.whole).textSelection(.enabled)
                        ShareLink(item: message.whole) { Label("Send to a neighbor", systemImage: "square.and.arrow.up") }
                        Text("You choose who gets it. The app sends nothing itself.").font(.caption).foregroundStyle(.secondary)
                    }
                } else if let coop {
                    Section {
                        TextField("Who is it for?", text: $who)
                        Button("Make an invitation") { Task { await make(coop) } }.disabled(busy || who.trimmingCharacters(in: .whitespaces).isEmpty || who.utf16.count > 120)
                    } footer: { Text("\(coop.name) is private, so each invitation works once, for seven days. Only stewards see the name.") }
                }
                if let problem { Text(problem).foregroundStyle(.red) }
            }
            .onPaper().navigationTitle("Bring in a neighbor").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
            .onAppear { if coopID.isEmpty { coopID = coops.first?.id ?? "" } }
        }
    }
    private func make(_ coop: HomeCoop) async {
        busy = true; problem = nil; defer { busy = false }
        do { made = try await account.socialClient().invitation(coop.id, label: who.trimmingCharacters(in: .whitespaces)) } catch { problem = error.localizedDescription }
    }
}

struct HomeSafetyAction: Identifiable {
    let item: HomeItem
    let version: Int
    let block: Bool
    var id: String { "\(block)-\(item.id)" }
}
struct HomeSafetyForm: View {
    @EnvironmentObject var account: DeviceAccount
    @Environment(\.dismiss) private var dismiss
    let action: HomeSafetyAction
    var saved: () -> Void
    @State private var reason = ""
    @State private var requestID = UUID().uuidString.lowercased()
    @State private var busy = false
    @State private var done = false
    @State private var problem: String?
    var body: some View {
        NavigationStack {
            Form {
                if done {
                    Text(action.block ? "\(action.item.author) is blocked in this co-op. You no longer see each other’s posts, replies and events there." : "Your report went to the co-op’s stewards. Reporting does not remove the post by itself.")
                } else if action.block {
                    Text("Block \(action.item.author) in \(action.item.coopName)? You will not see each other’s posts, replies or events there. Shared land and decision records stay.")
                    Button("Block \(action.item.author)", role: .destructive) { Task { await send() } }.disabled(busy)
                } else {
                    Section { TextField("What should a steward review?", text: $reason, axis: .vertical).accessibilityLabel("Describe the concern").lineLimit(4...10) }
                    footer: { Text("Up to 2,000 characters. For a concern about a steward, use Report a concern to the project operator in Support, at the top of Me.") }
                    Button("Send report") { Task { await send() } }.disabled(busy || reason.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || reason.utf16.count > 2000)
                }
                if let problem { Text(problem).foregroundStyle(.red) }
            }
            .onPaper().navigationTitle(action.block ? "Block member" : "Report post").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button(done ? "Done" : "Close") { dismiss() }.disabled(busy) } }
        }
    }
    private func send() async {
        guard !busy else { return }
        busy = true; problem = nil; defer { busy = false }
        let payload: [String: CommandValue] = action.block ? ["id": .text(action.item.authorMemberId ?? "")] : ["kind": .text("update"), "targetId": .text(action.item.id), "reason": .text(reason.trimmingCharacters(in: .whitespacesAndNewlines))]
        do {
            _ = try await account.client().submit(WorkspaceCommand(id: action.item.coopId, version: action.version, op: action.block ? "block_member" : "report_content", payload: payload, requestId: requestID))
            done = true; saved()
        } catch {
            problem = error.localizedDescription
            if (error as? WorkspaceError)?.isDefiniteRefusal == true { requestID = UUID().uuidString.lowercased() }
        }
    }
}

/// Joining a public co-op without leaving the app.
struct JoinCoopSection: View {
    @EnvironmentObject var account: DeviceAccount
    @EnvironmentObject var place: AppPlace
    let coop: PublicCoop
    @State private var name = ""
    @State private var requestID = UUID().uuidString.lowercased()
    @State private var busy = false
    @State private var joined: Bool?
    @State private var problem: String?
    var body: some View {
        Section("Join \(coop.name)") {
            if joined == true || (joined == nil && account.workspaces.contains { $0.id == coop.id }) {
                Label(joined == true ? "You’re in. Welcome!" : "You are in this co-op, or waiting for a steward.", systemImage: "checkmark.circle").foregroundStyle(Color.verge)
                Button("Open Neighbors") { place.tab = .home }
            } else if joined == false {
                Label("Request sent. A steward will answer.", systemImage: "clock")
            } else if account.connected {
                TextField("The name your neighbors will see", text: $name).textContentType(.name)
                Button(coop.joinPolicy == "open" ? "Join now" : "Ask to join") { Task { await join() } }.disabled(busy || name.trimmingCharacters(in: .whitespaces).isEmpty)
                Text(coop.joinPolicy == "open" ? "You can join straight away. Joining is free and commits you to nothing." : "A steward approves each request. Joining is free and commits you to nothing.").font(.caption).foregroundStyle(.secondary)
            } else {
                Text("Sign in first, then come back here to join. Joining is free and commits you to nothing.")
                Button("Sign in or create an account") { place.tab = .coops }
            }
            if let problem { Text(problem).foregroundStyle(.red) }
        }.onAppear { if name.isEmpty { name = String((account.displayName ?? "").prefix(80)) } }
    }
    private func join() async {
        guard !busy else { return }
        busy = true; problem = nil; defer { busy = false }
        do { joined = try await account.socialClient().join(coop.id, name: name, requestID: requestID); await account.refresh() }
        catch {
            problem = error.localizedDescription
            if (error as? WorkspaceError)?.isDefiniteRefusal == true { requestID = UUID().uuidString.lowercased() }
        }
    }
}
