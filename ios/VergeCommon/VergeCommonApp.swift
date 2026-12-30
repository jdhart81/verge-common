import SwiftUI
import UniformTypeIdentifiers

@MainActor final class JournalStore: ObservableObject {
    @Published private(set) var drafts: [FieldDraft] = []
    @Published var error: String?
    private var repository: JournalRepository?
    init() { reload() }
    func reload() {
        do {
            let directory = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
            repository = try JournalRepository(file: directory.appendingPathComponent("field-journal.json"))
            drafts = repository!.drafts; error = nil
        } catch {
            repository = nil
            self.error = "Your saved journal could not be opened. It has not been replaced. Unlock your device and try Reload journal. \(error.localizedDescription)"
        }
    }
    private func ready() throws -> JournalRepository {
        guard let repository else { throw DraftError.unsupported }; return repository
    }
    func save(_ draft: FieldDraft) throws { let repo = try ready(); try repo.save(draft); drafts = repo.drafts }
    func remove(_ draft: FieldDraft) throws { let repo = try ready(); try repo.remove(draft.id); drafts = repo.drafts }
    func removeAll() throws { let repo = try ready(); try repo.removeAll(); drafts = repo.drafts }
    func backup() throws -> Data { try ready().backup() }
    func restore(_ file: URL) throws -> Int {
        let repo = try ready()
        let count = try repo.merge(JournalRepository.readFile(file))
        drafts = repo.drafts
        return count
    }
}
struct DraftDocument: FileDocument {
    static var readableContentTypes: [UTType] { [.json] }
    var data: Data
    init(data: Data = Data()) { self.data = data }
    init(configuration: ReadConfiguration) throws { data = configuration.file.regularFileContents ?? Data() }
    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper { FileWrapper(regularFileWithContents: data) }
}
@main struct VergeCommonApp: App {
    @StateObject private var store = JournalStore()
    @StateObject private var account = DeviceAccount()
    @StateObject private var evidence = EvidenceQueueStore()
    @StateObject private var replies = ReplyQueueStore()
    @StateObject private var safety = PublicSafetyStore()
    @StateObject private var receipts = SafetyReceiptStore()
    @StateObject private var photos = PostPhotos()
    @StateObject private var place = AppPlace()
    @StateObject private var areas = SavedAreas()
    @StateObject private var news = NewsWatch()
    @Environment(\.scenePhase) private var phase
    var body: some Scene {
        WindowGroup {
            JournalHome().environmentObject(store).environmentObject(account).environmentObject(safety).environmentObject(receipts).environmentObject(evidence).environmentObject(replies).environmentObject(photos).environmentObject(place).environmentObject(areas).environmentObject(news).tint(.verge)
                .onAppear { news.start(account, place) }
                .onChange(of: account.sessionID) { _, _ in replies.lock(); photos.clear(); news.settle(account); if case .post = place.opening { place.opening = nil }; FieldBookFolder.onThisPhone?.closeOthers(than: account.bookSession); areas.removeAll()
                    if !account.connected { ValleyMemory.clear() } else if let visit = place.valleyAfterSignIn { place.valleyAfterSignIn = nil; if visit.coopID == nil { place.tab = .valley } else { place.valley = visit } }
                }
                .fullScreenCover(item: $place.valley) { ValleyScreen(visit: $0).environmentObject(account).environmentObject(place).tint(.verge) }
                .onOpenURL { url in if let link = AppLink(url) { place.opening = .link(link) } else { UIApplication.shared.open(url) } }
                .onChange(of: phase) { _, phase in
                    guard phase == .background else { return }
                    news.schedule()
                    #if DEBUG
                    if ProcessInfo.processInfo.environment["VERGE_NEWS_ON_LEAVE"] == "1" { Task { await news.check(account) } }
                    #endif
                }
        }
        .backgroundTask(.appRefresh(NewsWatch.task)) { await news.schedule(); await news.check(account) }
    }
}
struct JournalHome: View {
    @EnvironmentObject private var account: DeviceAccount
    @EnvironmentObject var store: JournalStore
    @State private var editor: FieldDraft?
    @State private var removing: FieldDraft?
    @State private var export = DraftDocument()
    @State private var exporting = false
    @State private var exportName = "verge-field-draft"
    // Named tabs keep a person where they are when a sign-in rebuilds My co-ops.
    @EnvironmentObject private var place: AppPlace
    /// Kept here so that a walk half done is still there when a person comes back to the map.
    @StateObject private var landMap = LandMapModel()
    var body: some View {
        // Tapping the tab a person is on leads back to its first page
        TabView(selection: Binding(get: { place.tab }, set: { next in if next == place.tab { withAnimation(.easeOut(duration: 0.22)) { place.page = nil } } else { place.tab = next } })) {
            ValleyDoor().tabItem { Label("Landscape", systemImage: "mountain.2") }.tag(AppPlace.Tab.valley)
            // Made anew for each sign-in: nothing of the last member's posts stays behind the page
            inside(.home) { HomeView().id(account.sessionID) } page: { if place.page == .discover { CommunityDiscovery() } }
                .tabItem { Label("Neighbors", systemImage: "person.3") }.tag(AppPlace.Tab.home)
            inside(.coops) { MyCoops() } page: { if place.page == .map { LandMapTab(model: landMap) } else if place.page == .journal { journal } }
                .tabItem { Label("Me", systemImage: "person.crop.circle") }.tag(AppPlace.Tab.coops)
        }
                .fileExporter(isPresented: $exporting, document: export, contentType: .json, defaultFilename: exportName) { result in
                    if case .failure(let error) = result { store.error = error.localizedDescription }
                }
        .alert("Journal", isPresented: Binding(get: { store.error != nil && !place.supporting }, set: { if !$0 { store.error = nil } })) { Button("OK") { store.error = nil } } message: { Text(store.error ?? "") }
        .sheet(isPresented: $place.supporting) { SupportView() }
        .sheet(item: $place.opening) { opening in
            NavigationStack {
                Group {
                    switch opening {
                    case .link(let link): LinkedCoop(link: link)
                    case .post(let coop, let post): HomeDiscussion(opening: HomeOpening(coopID: coop, postID: post))
                    }
                }.toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { place.opening = nil } } }
            }
        }
    }
    /// A tab with a page of its own over it. The tab underneath keeps its place.
    private func inside(_ tab: AppPlace.Tab, @ViewBuilder root: () -> some View, @ViewBuilder page: () -> some View) -> some View {
        let covered = place.page.map { ($0 == .discover) == (tab == .home) } ?? false
        return ZStack {
            root().opacity(covered ? 0 : 1).accessibilityHidden(covered).allowsHitTesting(!covered)
            if covered { page().transition(.move(edge: .trailing)).zIndex(1) }
        }
    }
    private var journal: some View {
        NavigationStack {
            List {
                Section {
                    Text("Keep field observations on this device, even without a connection. Submit a draft from Me or export it for review when you’re ready.")
                        .font(.subheadline).foregroundStyle(.secondary)
                }
                if store.drafts.isEmpty {
                    ContentUnavailableView("Your first field visit", systemImage: "leaf", description: Text("Add a place, describe how you checked it, and record what you found."))
                    SeasonSection()
                }
                ForEach(store.drafts) { draft in
                    Button { editor = draft } label: {
                        VStack(alignment: .leading, spacing: 5) {
                            HStack(spacing: 12) {
                                if let day = FieldDraft.dateFormatter(in: draft.observationTimeZone).date(from: draft.date) { DateTile(date: day, zone: draft.observationTimeZone) }
                                VStack(alignment: .leading, spacing: 3) { Text(draft.place).font(.headline).foregroundStyle(.primary); Text(draft.date).font(.subheadline).foregroundStyle(.secondary) }
                            }
                            Text(draft.finding).lineLimit(2).foregroundStyle(.secondary)
                            Text("Local draft • Check co-op for submission status").font(.caption).foregroundStyle(.secondary)
                        }.padding(.vertical, 5).frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .swipeActions(edge: .trailing, allowsFullSwipe: false) {
                        Button("Delete", role: .destructive) { removing = draft }
                        Button("Export") {
                            do { export = DraftDocument(data: try FieldExport(draft).data()); exportName = "verge-field-draft"; exporting = true }
                            catch { store.error = error.localizedDescription }
                        }.tint(.blue)
                    }
                }
            }
            .navigationTitle("Field journal").onPaper()
            .toolbar { SupportButton(back: true); ToolbarItem(placement: .primaryAction) { Button { editor = FieldDraft(place: "", date: Self.today, method: "", finding: "") } label: { Label("Add observation", systemImage: "plus") } } }
            .sheet(item: $editor) { draft in DraftEditor(draft: draft) }
            .confirmationDialog("Delete this local draft? Export a copy first if you need to keep it.", isPresented: Binding(get: { removing != nil }, set: { if !$0 { removing = nil } }), titleVisibility: .visible) {
                Button("Delete draft", role: .destructive) {
                    if let draft = removing { do { try store.remove(draft) } catch { store.error = error.localizedDescription } }
                    removing = nil
                }
            }
        }
    }
    static var today: String { FieldDraft.today() }
}
/// Help, journal backup and records, from the button at the top of every tab.
struct SupportButton: ToolbarContent {
    @EnvironmentObject private var place: AppPlace
    /// On a page inside a tab the way back stands where Support is otherwise.
    var back = false
    var body: some ToolbarContent {
        ToolbarItem(placement: .topBarLeading) {
            if back { Button { withAnimation(.easeOut(duration: 0.22)) { place.page = nil } } label: { Label("Back", systemImage: "chevron.backward") } }
            else { Button { place.supporting = true } label: { Label("Support", systemImage: "questionmark.circle") } }
        }
    }
}
struct SupportView: View {
    @EnvironmentObject var store: JournalStore
    @Environment(\.dismiss) private var dismiss
    @State private var export = DraftDocument()
    @State private var exporting = false
    @State private var importing = false
    @State private var removingAll = false
    @State private var exportName = "verge-journal-backup"
    @State private var reporting = false
    var body: some View {
        NavigationStack {
            List {
                Section("Your community") {
                    Link("Discover conservation co-ops", destination: CommunityService.page("network/"))
                    Link("Open my co-op workspace", destination: CommunityService.page("workspace/"))
                    Text("Opens your browser. Sign-in and the site’s access rules apply. Sign in from Me to participate directly in the app.").font(.subheadline).foregroundStyle(.secondary)
                }
                Section("Submit a field draft") {
                    Text("In Me, open a co-op and choose Submit a field journal draft. Select the draft and reviewed parcel, check the details, then explicitly submit for steward review.")
                    Text("You can also use the manual export workflow:").font(.subheadline)
                    Text("1. Swipe a journal entry and choose Export. Save the JSON file somewhere private.")
                    Text("2. Open your co-op’s Monitoring page in the browser and select the correct parcel.")
                    Text("3. Import the draft, check its details, then save the observation for steward review.")
                    Text("Exporting does not submit an observation or verify a conservation outcome.").foregroundStyle(.secondary)
                }
                Section("Journal backup") {
                    Button("Export all drafts") {
                        do { export = DraftDocument(data: try store.backup()); exportName = "verge-journal-backup"; exporting = true }
                        catch { store.error = error.localizedDescription }
                    }
                    Button("Import journal backup") { importing = true }
                    Button("Reload journal") { store.reload() }
                    Button("Delete all local drafts", role: .destructive) { removingAll = true }.disabled(store.drafts.isEmpty)
                    Text("Import adds missing notes and skips identical copies. Conflicting edits cancel the import. Store backups privately; they contain all your field notes.").font(.subheadline).foregroundStyle(.secondary)
                }
                Section("Your records") {
                    Text("Drafts stay in this app’s storage until you export or delete them. Your device backup settings may include this storage. Removing the app may remove its drafts. Exported copies are controlled by the destination you choose.")
                    Text("The map uses your position only while you ask it to, and keeps it only as a mark you save. There are no analytics or advertising identifiers. Posts, replies, reports, photos, files and observations are sent only when you confirm them. Nothing uploads in the background.")
                    Link("Privacy and your records", destination: CommunityService.page("privacy/"))
                    Link("Support and safety", destination: CommunityService.page("support/"))
                    Button("Report a concern to the project operator") { reporting = true }
                    NavigationLink("Report receipts") { SafetyReportHistory() }
                    Link("Manage website account", destination: CommunityService.page("account"))
                    Link("Open-source project", destination: URL(string: "https://github.com/jdhart81/verge-common")!)
                }
            }.onPaper().navigationTitle("Support & tools").toolbar { Button("Done") { dismiss() } }
        }
        .fileExporter(isPresented: $exporting, document: export, contentType: .json, defaultFilename: exportName) { result in
            if case .failure(let error) = result { store.error = error.localizedDescription }
        }
        .fileImporter(isPresented: $importing, allowedContentTypes: [.json]) { result in
            do {
                let url = try result.get()
                let access = url.startAccessingSecurityScopedResource()
                defer { if access { url.stopAccessingSecurityScopedResource() } }
                let count = try store.restore(url)
                store.error = "Imported \(count) new draft(s). Existing notes were preserved."
            } catch { store.error = error.localizedDescription }
        }
        .confirmationDialog("Delete all local drafts from this device? This cannot be undone. Export a backup first if you want to keep them.", isPresented: $removingAll, titleVisibility: .visible) {
            Button("Delete all local drafts", role: .destructive) {
                do { try store.removeAll() } catch { store.error = error.localizedDescription }
            }
        } message: { Text("This does not delete submitted co-op records, exported files or copies in device backups.") }
        .alert("Journal", isPresented: Binding(get: { store.error != nil }, set: { if !$0 { store.error = nil } })) { Button("OK") { store.error = nil } } message: { Text(store.error ?? "") }
        .sheet(isPresented: $reporting) { SafetyReportForm(kind: .general, coopId: nil, targetId: nil) }
    }
}
struct DraftEditor: View {
    @EnvironmentObject var store: JournalStore
    @Environment(\.dismiss) private var dismiss
    @State var draft: FieldDraft
    private let original: FieldDraft
    init(draft: FieldDraft) { _draft = State(initialValue: draft); original = draft }
    @State private var error: String?
    @State private var leaving = false
    var body: some View {
        NavigationStack {
            ScrollViewReader { page in Form {
                if let error { Section { Text(error).foregroundStyle(.red) }.id("problem") }
                Section("Place and date") {
                    TextField("Place name (up to 200 characters)", text: $draft.place)
                    DatePicker("Observation date", selection: Binding(get: { draft.observationDay ?? Date() }, set: { draft.date = FieldDraft.dateFormatter(in: draft.observationTimeZone).string(from: $0) }), displayedComponents: .date)
                        .environment(\.timeZone, draft.observationTimeZone)
                        .environment(\.calendar, Calendar(identifier: .gregorian))
                    Text("Time zone: \(draft.timeZone ?? "UTC (original draft)"). The date stays with this note when you travel.").font(.caption).foregroundStyle(.secondary)
                }
                Section("How did you check?") { TextField("Method, sampling locations and units", text: $draft.method, axis: .vertical).accessibilityLabel("Method, sampling locations and units").lineLimit(3...8); Text("Up to 1,000 characters").font(.caption) }
                Section("What did you find?") { TextField("Findings, measurements and uncertainty", text: $draft.finding, axis: .vertical).accessibilityLabel("Findings, measurements and uncertainty").lineLimit(5...12); Text("Up to 2,000 characters").font(.caption) }
                Section("Optional reference") { TextField("https://…", text: $draft.reference).keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled() }
                Section { Text("Save keeps a draft on this device. A co-op steward must review any submitted observation.").font(.subheadline) }
            }.onChange(of: error) { _, problem in if problem != nil { withAnimation { page.scrollTo("problem", anchor: .top) } } } }.onPaper().navigationTitle("Field observation")
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Cancel") { if draft == original { dismiss() } else { leaving = true } } }
                    ToolbarItem(placement: .confirmationAction) { Button("Save") { do { if let missing = draft.missing { error = missing; return }; try store.save(draft); dismiss() } catch { self.error = error.localizedDescription } } }
                }
                .interactiveDismissDisabled()
                .confirmationDialog("Leave without saving?", isPresented: $leaving, titleVisibility: .visible) {
                    Button("Leave without saving", role: .destructive) { dismiss() }
                    Button("Keep writing", role: .cancel) {}
                } message: { Text("Your changes to this note have not been saved.") }
        }
    }
}

@MainActor final class CommunityModel: ObservableObject {
    @Published private var results = CommunityResults()
    @Published var loading = false
    @Published var message: String?
    @Published var loaded = false
    private var query = ""
    private var generation = UUID()
    private var failedNextPage = false
    var coops: [PublicCoop] { results.coops }
    var hasMore: Bool { results.next != nil }
    func refresh(query: String? = nil) async {
        if let query, query != self.query {
            self.query = query; results = CommunityResults(); loaded = false
        }
        let generation = UUID(); self.generation = generation
        loading = true; message = nil
        failedNextPage = false
        defer { if self.generation == generation { loading = false } }
        do {
            let page = try await CommunityClient().recent(query: self.query)
            guard self.generation == generation, !Task.isCancelled else { return }
            results.replace(page); loaded = true
        }
        catch {
            guard self.generation == generation, !Task.isCancelled else { return }
            message = (error as? CommunityError)?.localizedDescription ?? "Couldn’t load communities. Check your connection and try again."
        }
    }
    func loadMore() async {
        guard !loading, let before = results.next else { return }
        let generation = self.generation
        loading = true; message = nil; failedNextPage = true
        defer { if self.generation == generation { loading = false } }
        do {
            let page = try await CommunityClient().recent(query: query, before: before, beforeId: results.nextId)
            guard self.generation == generation, !Task.isCancelled else { return }
            try results.append(page); failedNextPage = false
        } catch {
            guard self.generation == generation, !Task.isCancelled else { return }
            message = "Couldn’t load the next page. Your loaded communities are still available. Try again."
        }
    }
    func retry() async { if failedNextPage { await loadMore() } else { await refresh() } }
}
struct BrandLogo: View {
    var body: some View {
        Image("BrandLogo")
            .resizable()
            .scaledToFit()
            .frame(width: 240, height: 96)
            .frame(height: 60)
            .clipped()
            .padding(.horizontal, 8)
            .background(Color(red: 247.0 / 255, green: 249.0 / 255, blue: 246.0 / 255))
            .clipShape(RoundedRectangle(cornerRadius: 8))
            .accessibilityLabel("VergeCommon")
    }
}

struct CommunityDiscovery: View {
    @EnvironmentObject private var place: AppPlace
    @EnvironmentObject var safety: PublicSafetyStore
    @StateObject private var model = CommunityModel()
    @State private var query = ""
    var body: some View {
        NavigationStack {
            List {
                if model.loading { ProgressView("Loading communities…") }
                if let message = model.message {
                    Section("Unable to load communities") {
                        Text(message)
                        Button("Try again") { Task { await model.retry() } }.disabled(model.loading)
                        Link("Check access on the website", destination: CommunityService.page("network/"))
                    }
                }
                // While searching, the results come first.
                if query.isEmpty {
                    Section { ValleyHeader(title: "Your land, joined to your neighbors’", line: "One piece of land at a time.", grows: true) }
                    Section {
                        Text("The quickest way in is your own land: find your town in the landscape and tap your land.")
                        Button { place.tab = .valley } label: { Text("Find my land").frame(maxWidth: .infinity, minHeight: 32) }.buttonStyle(.borderedProminent).foregroundStyle(Color.onVerge)
                    }
                    SeasonSection()
                    Section("Find a co-op") {
                        Text("Find people caring for a place. Only information a co-op has made public appears here.").foregroundStyle(.secondary)
                        Link("Open my co-ops in the browser", destination: CommunityService.page("workspace/"))
                    }
                }
                if query.isEmpty || !safety.hidden.isEmpty || safety.error != nil { Section {
                    NavigationLink("Hidden co-ops on this device") { HiddenCoopsView() }
                    if let error = safety.error { Text(error).foregroundStyle(.red); Button("Reload hidden co-ops") { safety.reload() } }
                } }
                if model.loaded && model.coops.isEmpty {
                    ContentUnavailableView(model.hasMore ? "No matches in this portion" : query.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? "No public co-ops yet" : "No matching public co-ops", systemImage: "person.3", description: Text(model.hasMore ? "Load more communities to search the next part of the public directory, or try another name, region or conservation interest." : "Try a co-op name, region or conservation interest. Private co-ops are not listed; use their invitation to join."))
                }
                if model.loaded && !model.coops.isEmpty && PublicSafety.visible(model.coops, hidden: safety.hidden).isEmpty {
                    Text("The loaded co-ops are hidden on this device. Load more communities or open Hidden co-ops to show them again.").foregroundStyle(.secondary)
                }
                ForEach(PublicSafety.visible(model.coops, hidden: safety.hidden)) { coop in
                    NavigationLink {
                        CommunityDetail(coop: coop)
                    } label: {
                        VStack(alignment: .leading, spacing: 6) {
                            HStack(spacing: 12) {
                                CoopTile(name: coop.name)
                                VStack(alignment: .leading, spacing: 2) { Text(coop.name).font(.headline); Text(coop.region).font(.subheadline).foregroundStyle(.secondary) }
                            }
                            Text(coop.summary).lineLimit(3)
                            Text(coop.standing).font(.caption).foregroundStyle(.secondary)
                        }.padding(.vertical, 6)
                    }
                }
                if model.loaded && query.isEmpty { StartNearYou() }
                if model.loaded {
                    Section {
                        if model.hasMore { Button("Load more communities") { Task { await model.loadMore() } }.disabled(model.loading) }
                        Text("\(model.coops.count) matching public \(model.coops.count == 1 ? "co-op" : "co-ops") loaded, ordered by most recently updated. Search checks each portion as you load it. Details reflect the last refresh.").font(.subheadline).foregroundStyle(.secondary)
                        Link("Browse the full network", destination: CommunityService.page("network/")) }
                }
            }
            .navigationTitle("Find a co-op").onPaper()
            .toolbar { SupportButton(back: true) }
            .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always), prompt: "Name, region or conservation interest")
            .refreshable { await model.refresh() }
            .task(id: query) {
                do { try await Task.sleep(for: .milliseconds(300)) } catch { return }
                await model.refresh(query: query)
            }
        }
    }
}
struct CommunityDetail: View {
    @EnvironmentObject var safety: PublicSafetyStore
    @Environment(\.dismiss) private var dismiss
    @State private var confirmingHide = false
    let coop: PublicCoop
    var body: some View {
        List {
            Section { ValleyHeader(title: coop.name, line: [coop.region, coop.country].filter { !$0.isEmpty }.joined(separator: " · ")) }
            Section { Text(coop.summary); if !coop.isQuiet { Label("\(coop.memberCount) \(coop.memberCount == 1 ? "neighbor" : "neighbors") so far", systemImage: "person.2.fill").foregroundStyle(Color.verge) }
                Link("See its page on the website", destination: CommunityService.coopPage("network/", id: coop.id)) }
            if let valley = coop.valley { Section { ValleyInvitation(coopID: coop.id, name: coop.name, valley: valley) }.listRowBackground(Color.moss) }
            JoinCoopSection(coop: coop)
            if coop.valley == nil { Section("Your land and this co-op") { LandMapLink(coopID: coop.id) } }
            if coop.isQuiet {
                Section("Just getting started") {
                    Text("\(coop.memberCount) \(coop.memberCount == 1 ? "neighbor" : "neighbors") so far, and nothing shared publicly yet. The people who join now shape what it does first.")
                    ShareLink(item: "Have a look at \(coop.name), neighbors caring for the land around \(coop.region): \(CommunityService.coopPage("network/", id: coop.id).absoluteString)") { Text("Tell a neighbor about it") }
                }
                SeasonSection()
            } else {
            Section("Public projects") {
                if coop.projects.isEmpty { Text("No public projects shared yet.").foregroundStyle(.secondary) }
                ForEach(coop.projects) { project in VStack(alignment: .leading) { Text(project.name).font(.headline); Text(project.summary); Text(project.status).font(.caption).foregroundStyle(.secondary); PublicReportLink(coopID: coop.id, kind: .project, itemID: project.id) } }
            }
            Section("Community updates") {
                if coop.updates.isEmpty { Text("No public updates shared yet.").foregroundStyle(.secondary) }
                ForEach(coop.updates.sorted { $0.createdAt > $1.createdAt }) { update in
                    VStack(alignment: .leading) { Text(update.text); if let photo = update.photo { PostPhotoView(coopID: coop.id, postID: update.id, alt: photo.alt) }; Text(Date(timeIntervalSince1970: update.createdAt / 1000), style: .date).font(.caption).foregroundStyle(.secondary); PublicReportLink(coopID: coop.id, kind: .update, itemID: update.id) }
                }
            }
            Section("Events") {
                if coop.events.isEmpty { Text("No public events shared yet.").foregroundStyle(.secondary) }
                ForEach(coop.events.sorted { $0.startsAt < $1.startsAt }) { event in
                    VStack(alignment: .leading) { Text(event.title).font(.headline); Text(event.summary)
                        Text(Date(timeIntervalSince1970: event.startsAt / 1000), format: .dateTime).font(.subheadline)
                        Text("Time shown in your device’s time zone · \(event.status)").font(.caption).foregroundStyle(.secondary)
                        PublicReportLink(coopID: coop.id, kind: .event, itemID: event.id) }
                }
            }
            }
            Section("Safety") {
                PublicReportLink(coopID: coop.id, kind: .coop, itemID: nil)
                Text("Reports go directly to the project operator after you describe the concern and confirm Send. Check their status in Support, at the top of Me, under Report receipts. For other help, contact \(PublicSafety.supportEmail).").font(.caption).foregroundStyle(.secondary)
                Button("Hide this co-op on this device") { confirmingHide = true }
                    .accessibilityHint("Takes this co-op out of the list. You can show it again from Hidden co-ops.")
                Text("Hiding affects the list of co-ops on this device only. It does not block an author or change a public website. Member blocking is available inside your co-op workspace.").font(.caption).foregroundStyle(.secondary)
                if let error = safety.error { Text(error).foregroundStyle(.red) }
                Link("Support and reporting help", destination: CommunityService.page("support/"))
            }
        }.onPaper().navigationTitle(coop.name).navigationBarTitleDisplayMode(.inline)
            .confirmationDialog("Hide this co-op from the list on this device?", isPresented: $confirmingHide, titleVisibility: .visible) {
                Button("Hide co-op") { if safety.hide(coop) { dismiss() } }
            } message: { Text("This does not block members or remove you from a co-op. Show it again from Hidden co-ops whenever you choose.") }
    }
}
