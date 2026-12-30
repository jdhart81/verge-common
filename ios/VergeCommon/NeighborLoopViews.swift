import BackgroundTasks
import SwiftUI
import UserNotifications

/// Something outside the app asked it to show one thing.
enum Opening: Identifiable, Equatable {
    case link(AppLink), post(coopID: String, postID: String)
    var id: String { "\(self)" }
}

/// "Tell me what's new" (NT1 to NT5 in docs/GROWTH.md). Off until the person turns it on.
@MainActor final class NewsWatch: NSObject, ObservableObject, @preconcurrency UNUserNotificationCenterDelegate {
    static let task = "org.vergecommon.app.news"
    private static let key = "newsBook"
    @Published private(set) var on = false
    @Published var message: String?
    private var place: AppPlace?
    private var book: NewsBook? {
        get { UserDefaults.standard.data(forKey: Self.key).flatMap { try? JSONDecoder().decode(NewsBook.self, from: $0) } }
        set { if let newValue { UserDefaults.standard.set(try? JSONEncoder().encode(newValue), forKey: Self.key) } else { UserDefaults.standard.removeObject(forKey: Self.key) } }
    }
    func start(_ account: DeviceAccount, _ place: AppPlace) {
        self.place = place; UNUserNotificationCenter.current().delegate = self
        settle(account)
    }
    /// NT1: a sign-out or another person's sign-in turns it off and takes back what is still showing.
    func settle(_ account: DeviceAccount) {
        if let book, book.session != account.bookSession { turnOff() }
        on = book != nil
    }
    func turnOn(_ account: DeviceAccount) async {
        guard let session = account.bookSession else { return }
        message = nil
        guard (try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])) == true else {
            message = "This phone does not let VergeCommon show notifications. Allow them in Settings, then try again."; return
        }
        guard account.bookSession == session else { return }
        do { try account.keepForBackground() } catch { message = error.localizedDescription; return }
        book = NewsBook(session: session, since: Date().timeIntervalSince1970 * 1000); on = true; schedule()
    }
    func turnOff() {
        book = nil; on = false
        BGTaskScheduler.shared.cancel(taskRequestWithIdentifier: Self.task)
        UNUserNotificationCenter.current().removeAllDeliveredNotifications()
    }
    /// NT3: Home just showed everything up to now.
    func looked() { guard var next = book else { return }; next.looked(at: Date().timeIntervalSince1970 * 1000); book = next; UNUserNotificationCenter.current().removeAllDeliveredNotifications() }
    /// NT4: the phone decides when, usually a few times a day. Never more often than each hour.
    func schedule() {
        guard book != nil else { return }
        let request = BGAppRefreshTaskRequest(identifier: Self.task); request.earliestBeginDate = Date(timeIntervalSinceNow: 3600)
        try? BGTaskScheduler.shared.submit(request)
    }
    func check(_ account: DeviceAccount) async {
        guard let known = book, known.session == account.bookSession, let answer = try? await account.socialClient().news(since: known.since) else { return }
        guard var now = book, now.session == account.bookSession else { return }
        let fresh = now.fresh(answer); book = now
        for item in fresh.reversed() {
            let content = UNMutableNotificationContent(); content.title = item.title; content.body = item.line; content.sound = .default; content.threadIdentifier = item.coopId
            content.userInfo = item.postId.map { ["coop": item.coopId, "post": $0] } ?? [:]
            try? await UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: item.key, content: content, trigger: nil))
        }
    }
    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        let info = response.notification.request.content.userInfo
        place?.tab = .home
        if on, let coop = info["coop"] as? String, let post = info["post"] as? String { place?.opening = .post(coopID: coop, postID: post) }
    }
}

/// The switch, on Home.
struct NewsSwitch: View {
    @EnvironmentObject var account: DeviceAccount
    @EnvironmentObject var news: NewsWatch
    var body: some View {
        Section {
            Toggle("Tell me what’s new", isOn: Binding(get: { news.on }, set: { on in if on { Task { await news.turnOn(account) } } else { news.turnOff() } }))
            if let message = news.message { Text(message).font(.footnote).foregroundStyle(.red) }
        } footer: { Text("Replies to you, new posts, neighbors who join, your landscape growing, and events you are going to. Your phone checks a few times a day and shows who and which co-op, never the words of a post.") }
    }
}

/// A public co-op opened from a link.
struct LinkedCoop: View {
    let link: AppLink
    @EnvironmentObject private var place: AppPlace
    @State private var coop: PublicCoop?
    @State private var problem: String?
    var body: some View {
        Group {
            if let coop, case .short = link { ValleyPane(visit: ValleyVisit(coopID: coop.id, name: coop.name, invited: true), close: { place.opening = nil }).navigationTitle(coop.name).navigationBarTitleDisplayMode(.inline) // SN1
                    .toolbar { ToolbarItem(placement: .cancellationAction) { NavigationLink("About") { CommunityDetail(coop: coop) } } }
            } else if let coop { CommunityDetail(coop: coop) }
            else if let problem { List { Text(problem); Button("Try again") { Task { await load() } } } }
            else { ProgressView("Opening the co-op…") }
        }.task { await load() }
        .onChange(of: place.tab) { _, _ in place.opening = nil }   // "Sign in" here leads to another tab
    }
    private func load() async {
        problem = nil
        do { coop = try await CommunityClient().coop(link) } catch { problem = (error as? CommunityError)?.localizedDescription ?? "Couldn’t open the co-op. Check your connection and try again." }
    }
}

/// The picture of a co-op's progress, drawn like the website's (progressSvg in lib/share-picture.mjs).
func progressPicture(_ words: ProgressWords) -> Data {
    let size = CGSize(width: 1200, height: 630), format = UIGraphicsImageRendererFormat(); format.scale = 1; format.opaque = true
    let pale = UIColor(red: 0.86, green: 0.92, blue: 0.82, alpha: 1)
    return UIGraphicsImageRenderer(size: size, format: format).pngData { context in
        UIColor(red: 0.09, green: 0.32, blue: 0.23, alpha: 1).setFill(); context.fill(CGRect(origin: .zero, size: size))
        // LK5: the same quiet hills as the website's picture. They say nothing about this co-op.
        if let art = Landscape.bundled {
            func y(_ v: Double) -> CGFloat { 630 - (520 - v) * 0.9 }
            for (heights, green) in [(art.near, UIColor(red: 0.11, green: 0.36, blue: 0.26, alpha: 1)), (art.front, UIColor(red: 0.13, green: 0.4, blue: 0.29, alpha: 1))] {
                let hill = UIBezierPath(); hill.move(to: CGPoint(x: 0, y: 630))
                for (i, v) in heights.enumerated() { hill.addLine(to: CGPoint(x: Double(i) * art.step * 1.2, y: y(v))) }
                hill.addLine(to: CGPoint(x: 1200, y: 630)); hill.close(); green.setFill(); hill.fill()
            }
        }
        func text(_ value: String, _ y: CGFloat, _ points: CGFloat, _ color: UIColor, bold: Bool = false, right: Bool = false) {
            var points = points, line = NSAttributedString()
            repeat { line = NSAttributedString(string: value, attributes: [.font: UIFont.systemFont(ofSize: points, weight: bold ? .bold : .regular), .foregroundColor: color]); points -= 1 } while line.size().width > 1080 && points > 16
            line.draw(at: CGPoint(x: right ? 1140 - line.size().width : 60, y: y - line.size().height * 0.8))
        }
        text(words.name, 110, 34, pale); text(words.headline, 190, 54, .white, bold: true)
        for (i, fact) in words.facts.enumerated() { text(fact, 280 + CGFloat(i) * 58, 40, .white) }
        if let progress = words.progress, progress.woodlots > 0 {
            UIColor(red: 0.18, green: 0.42, blue: 0.32, alpha: 1).setFill(); UIBezierPath(roundedRect: CGRect(x: 60, y: 470, width: 1080, height: 26), cornerRadius: 13).fill()
            if progress.joined > 0 { UIColor(red: 0.72, green: 0.85, blue: 0.6, alpha: 1).setFill(); UIBezierPath(roundedRect: CGRect(x: 60, y: 470, width: max(26, 1080 * CGFloat(progress.joined) / CGFloat(progress.woodlots)), height: 26), cornerRadius: 13).fill() }
        }
        text(words.caption, 570, 24, pale); text("VergeCommon", 570, 28, .white, bold: true, right: true)
    }
}
struct ShareProgress: View {
    @EnvironmentObject var account: DeviceAccount
    @Environment(\.dismiss) private var dismiss
    let coops: [HomeCoop]
    @State private var coopID = ""
    @State private var words: ProgressWords?
    @State private var picture: UIImage?
    @State private var file: URL?
    @State private var problem: String?
    var body: some View {
        NavigationStack {
            Form {
                if coops.count > 1 { Picker("Which co-op?", selection: $coopID) { ForEach(coops) { Text($0.name).tag($0.id) } } }
                if let picture, let words, let file {
                    Section {
                        Image(uiImage: picture).resizable().scaledToFit().clipShape(RoundedRectangle(cornerRadius: 10)).accessibilityLabel("\(words.headline). \(words.facts.joined(separator: ", ")).")
                        Text(words.text)
                        ShareLink(item: file, message: Text(words.whole)) { Label("Share this picture", systemImage: "square.and.arrow.up") }
                    } footer: { Text("Your co-op’s own totals, with no names or land on it. You choose where it goes. The app posts nothing itself.") }
                } else if let problem { Text(problem).foregroundStyle(.red); Button("Try again") { Task { await make() } } }
                else { ProgressView("Making the picture…") }
            }
            .onPaper().navigationTitle("Share our progress").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
            .onAppear { if coopID.isEmpty { coopID = coops.first?.id ?? "" } }
            .task(id: coopID) { if !coopID.isEmpty { await make() } }
            .onDisappear { if let file { try? FileManager.default.removeItem(at: file) } }
        }
    }
    private func make() async {
        problem = nil; words = nil; picture = nil
        do {
            let made = try await account.socialClient().progress(coopID)
            guard !Task.isCancelled else { return }
            let data = progressPicture(made)
            guard let image = UIImage(data: data) else { problem = "This phone could not make the picture."; return }
            let place = FileManager.default.temporaryDirectory.appendingPathComponent("our-co-op.png")
            try data.write(to: place, options: .atomic)
            words = made; picture = image; file = place
        } catch { if !Task.isCancelled { problem = error.localizedDescription } }
    }
}
