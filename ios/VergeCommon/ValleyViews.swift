import CoreLocation
import SwiftUI
import WebKit

/// One visit to a co-op's valley.
/// With no co-op it is the front door (docs/FRONT_DOOR.md).
struct ValleyVisit: Identifiable, Equatable { let coopID: String?; let name: String; var invited = false; var id: String { coopID ?? "door" } }

/// The way in, the same on Home and on a co-op's page.
struct ValleyInvitation: View {
    @EnvironmentObject private var place: AppPlace
    let coopID: String
    let name: String
    let valley: ValleyPlace
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Label("See the whole landscape · \(name)", systemImage: "mountain.2.fill").font(.caption.weight(.semibold)).foregroundStyle(Color.verge)
            Text(valley.mine ? "Your part is on the map" : "Find your part of the path").font(.headline)
            Text(valley.mine ? "See your land in the path, or change what you added." : "A living path is planned through \(valley.place). See it in 3D, tap your land, and pick the pieces you are open to adding.").font(.subheadline)
            Button { place.valley = ValleyVisit(coopID: coopID, name: name) } label: { Text(valley.mine ? "See my part" : "See the landscape").frame(minHeight: 28) }
                .buttonStyle(.borderedProminent).foregroundStyle(Color.onVerge).padding(.top, 2)
        }.padding(.vertical, 6)
    }
}
/// The valley page, with the app's own bar above it.
struct ValleyScreen: View {
    @Environment(\.dismiss) private var dismiss
    let visit: ValleyVisit
    var body: some View {
        NavigationStack {
            ValleyPane(visit: visit, close: { dismiss() }).navigationTitle(visit.name).navigationBarTitleDisplayMode(.inline)
                .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } } }
        }
    }
}
/// The page alone: under a bar for one co-op, or bare as the first tab.
struct ValleyPane: View {
    @EnvironmentObject private var account: DeviceAccount
    @EnvironmentObject private var place: AppPlace
    let visit: ValleyVisit
    let close: () -> Void
    @State private var loading = true
    @State private var problem: String?
    @State private var tries = 0
    @State private var cheers = 0
    @State private var inviting: [HomeCoop]?
    @State private var sharing: SharedWords?
    private struct SharedWords: Identifiable { let id = UUID(); let text: String }
    var body: some View {
            ZStack {
                if let problem {
                    VStack(spacing: 14) { Text(problem).multilineTextAlignment(.center); if visit.coopID == nil { Text("Your field journal, under Me, works without a connection.").font(.subheadline).foregroundStyle(.secondary).multilineTextAlignment(.center) }; Button("Try again") { self.problem = nil; loading = true; tries += 1 }.buttonStyle(.borderedProminent).foregroundStyle(Color.onVerge) }.padding(28)
                } else {
                    ValleyWeb(visit: visit, client: account.socialClient(), heard: heard, state: { loading = $0; problem = $1 }).id(tries).ignoresSafeArea(edges: .bottom)
                    if loading { ProgressView("Opening the landscape…") }
                }
            }
            .sheet(isPresented: Binding(get: { inviting != nil }, set: { if !$0 { inviting = nil } })) { if let inviting { InviteNeighbor(coops: inviting) } }
            .sensoryFeedback(.success, trigger: cheers)
            .sheet(item: $sharing) { ShareWords(text: $0.text).presentationDetents([.medium, .large]) }
    }
    private func heard(_ message: ValleyMessage) {
        switch message {
        case .signIn: place.valleyAfterSignIn = visit; close(); place.page = nil; place.tab = .coops
        case .share(let words): sharing = SharedWords(text: words)
        case .invite(let said): Task {
            let coopID = said ?? visit.coopID
            let coops = (try? await account.socialClient().feed())?.open.filter { $0.id == coopID && ($0.invite.message != nil || $0.invite.invitation) } ?? []
            if coops.isEmpty { sharing = SharedWords(text: "See the living path through our landscape, and where your land fits in it.\n\((coopID.map { CommunityService.coopPage("landscape/", id: $0) } ?? CommunityService.page("landscape/")).absoluteString)") } else { inviting = coops }
        }
        case .cheer: cheers += 1
        case .neighbors: close(); place.page = nil; place.tab = .home
        case .ask, .whereNow: break
        }
    }
}
/// The first tab: a living valley, with nothing above it (FD1). Signing in or out opens it anew.
struct ValleyDoor: View {
    @EnvironmentObject private var account: DeviceAccount
    var body: some View { ValleyPane(visit: ValleyVisit(coopID: nil, name: "Landscape"), close: { }).id(account.sessionID).background(VStack(spacing: 0) { Color(red: 0.73, green: 0.83, blue: 0.86); Color(red: 1, green: 0.996, blue: 0.984) }.ignoresSafeArea()) }
}
private struct ShareWords: UIViewControllerRepresentable {
    let text: String
    func makeUIViewController(context: Context) -> UIActivityViewController { UIActivityViewController(activityItems: [text], applicationActivities: nil) }
    func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}
}
private struct ValleyWeb: UIViewRepresentable {
    let visit: ValleyVisit
    let client: SocialClient
    let heard: (ValleyMessage) -> Void
    let state: (Bool, String?) -> Void
    func makeCoordinator() -> Guide { Guide(self) }
    func makeUIView(context: Context) -> WKWebView {
        let settings = WKWebViewConfiguration()
        settings.userContentController.add(context.coordinator, name: "verge")
        settings.userContentController.addUserScript(WKUserScript(source: ValleyMessage.canDo, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let web = WKWebView(frame: .zero, configuration: settings)
        web.navigationDelegate = context.coordinator
        web.isOpaque = false; web.backgroundColor = .clear; web.scrollView.bounces = false
        web.allowsLinkPreview = false
        web.load(URLRequest(url: ValleyAsk.page(visit.coopID, invited: visit.invited)))
        return web
    }
    func updateUIView(_ web: WKWebView, context: Context) { context.coordinator.view = self }
    static func dismantleUIView(_ web: WKWebView, coordinator: Guide) { coordinator.stop(); web.configuration.userContentController.removeScriptMessageHandler(forName: "verge"); web.stopLoading() }

    @MainActor final class Guide: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
        var view: ValleyWeb
        init(_ view: ValleyWeb) { self.view = view }
        /// AB4: on only after the person pressed for it, until one good answer. Nothing is kept or sent.
        private let position = PhonePosition()
        private var finding: Task<Void, Never>?
        private func find(_ web: WKWebView) {
            finding?.cancel()
            let refused = position.refusals
            position.start()
            finding = Task { [weak self, weak web] in
                var at: CLLocation?
                for step in 0..<140 {   // up to 35 seconds, with time to answer the phone's own question
                    try? await Task.sleep(for: .milliseconds(250))
                    guard !Task.isCancelled, let self else { return }
                    if self.position.refusals > refused { break }
                    if let last = self.position.last { at = last; if last.horizontalAccuracy <= 40 || step > 40 { break } }
                }
                guard !Task.isCancelled, let self else { return }
                self.position.stop()
                _ = try? await web?.evaluateJavaScript(ValleyMessage.place(at.map { ($0.coordinate.longitude, $0.coordinate.latitude) }) + ";0")
            }
        }
        func stop() { finding?.cancel(); position.stop() }
        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
            // AB1: only VergeCommon's own page, and only what ValleyMessage can read
            guard message.frameInfo.isMainFrame, let web = message.webView, let address = web.url, ValleyAsk.stays(address), let text = message.body as? String, let said = ValleyMessage(text) else { return }
            if said == .whereNow { find(web); return }
            guard case .ask(let ask) = said else { view.heard(said); return }
            let client = view.client
            Task { [weak web] in
                let (status, data) = await Self.send(ask, client)
                _ = try? await web?.evaluateJavaScript(ask.reply(status: status, data: data) + ";0")
            }
        }
        private static func send(_ ask: ValleyAsk, _ client: SocialClient) async -> (Int, Data) {
            guard let request = try? ask.request(client) else { return (401, Data()) }
            let settings = URLSessionConfiguration.ephemeral
            settings.httpCookieStorage = nil; settings.urlCache = nil; settings.httpShouldSetCookies = false; settings.timeoutIntervalForRequest = 30
            let session = URLSession(configuration: settings); defer { session.invalidateAndCancel() }
            guard let (data, answer) = try? await session.data(for: request, delegate: CommunityRedirectPolicy()), let http = answer as? HTTPURLResponse else { return (0, Data()) }
            return (http.statusCode, data)
        }
        func webView(_ web: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
            guard let url = action.request.url else { return .cancel }
            if ValleyAsk.stays(url) { return .allow }
            if action.navigationType == .linkActivated, ["https", "mailto"].contains(url.scheme) { await UIApplication.shared.open(url) }
            return .cancel
        }
        func webView(_ web: WKWebView, decidePolicyFor response: WKNavigationResponse) async -> WKNavigationResponsePolicy {
            if let http = response.response as? HTTPURLResponse, http.statusCode >= 400 { view.state(false, http.statusCode == 404 ? "This co-op’s landscape is not open to you. Ask its steward." : "The landscape could not be loaded. Try again in a moment."); return .cancel }
            return .allow
        }
        func webView(_ web: WKWebView, didCommit navigation: WKNavigation!) { view.state(false, nil) }   // the page has its own words from here
        func webView(_ web: WKWebView, didFinish navigation: WKNavigation!) { view.state(false, nil) }
        func webView(_ web: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { failed(error) }
        func webView(_ web: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { failed(error) }
        func webViewWebContentProcessDidTerminate(_ web: WKWebView) { view.state(false, "The landscape closed to save memory. Your choice is kept on this phone.") }
        private func failed(_ error: Error) {
            let code = (error as NSError).code
            if code == NSURLErrorCancelled || code == 102 { return }                       // our own cancel above
            view.state(false, "The landscape could not be loaded. Check your connection and try again.")
        }
    }
}
enum ValleyMemory {
    /// What the page kept on this phone (an outline and a choice not added yet) goes when a person signs out.
    @MainActor static func clear() { WKWebsiteDataStore.default().removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes(), modifiedSince: .distantPast) {} }
}
