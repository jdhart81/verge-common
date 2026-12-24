import SafariServices
import SwiftUI

/// The land map lives on the website. It opens in Safari's own view, so the
/// app neither sees nor stores what a person draws.
struct LandMapLink: View {
    var coopID: String?
    @State private var showing = false
    private var address: URL { coopID.map { CommunityService.coopPage("try/", id: $0) } ?? CommunityService.page("try/") }
    var body: some View {
        Text(coopID == nil ? "Draw your woods and see how they could join a corridor. No account needed." : "Draw your woods and see how they could join this co-op’s corridor. No account needed.")
        Button { showing = true } label: { Text("Map your land").frame(maxWidth: .infinity, minHeight: 32) }
            .buttonStyle(.borderedProminent)
            .foregroundStyle(Color(UIColor { $0.userInterfaceStyle == .dark ? .black : .white }))
            .listRowSeparator(.hidden)
            .sheet(isPresented: $showing) { SafariPage(url: address).ignoresSafeArea() }
        Text("Opens the VergeCommon map. The sketch is worked out on your device and your land is not sent.").font(.caption).foregroundStyle(.secondary)
    }
}
private struct SafariPage: UIViewControllerRepresentable {
    let url: URL
    func makeUIViewController(context: Context) -> SFSafariViewController { SFSafariViewController(url: url) }
    func updateUIViewController(_ controller: SFSafariViewController, context: Context) {}
}
extension Color {
    /// Dark green on light backgrounds, light green on dark ones; both readable.
    static let verge = Color(UIColor { $0.userInterfaceStyle == .dark ? UIColor(red: 0.60, green: 0.83, blue: 0.71, alpha: 1) : UIColor(red: 0.09, green: 0.32, blue: 0.23, alpha: 1) })
}
