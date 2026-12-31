import SwiftUI

/// What a person can do today on their own, however few neighbors are here yet.
struct SeasonSection: View {
    private var guide: SeasonGuide? { SeasonGuide.bundled }
    var body: some View {
        if let guide {
            let season = guide.season(region: Locale.current.region?.identifier)
            if let activity = guide.pick(season) {
                Section("This \(season.rawValue) on your land") {
                    NavigationLink { SeasonActivityView(activity: activity, season: season, permission: guide.permission) } label: {
                        VStack(alignment: .leading, spacing: 5) {
                            Label("Something to do outside", systemImage: "figure.walk").font(.caption.weight(.semibold)).foregroundStyle(Color.verge)
                            Text(activity.title).font(.headline)
                            Text("About \(activity.minutes) minutes · no account needed").font(.caption).foregroundStyle(.secondary)
                            Text(activity.why).font(.subheadline)
                        }.padding(.vertical, 4)
                    }
                    NavigationLink("More things to do") { SeasonList(guide: guide, season: season) }
                }
            }
        }
    }
}
struct SeasonList: View {
    let guide: SeasonGuide
    @State var season: Season
    var body: some View {
        List {
            Section {
                Picker("Season where you are", selection: $season) { ForEach(Season.allCases) { Text($0.title).tag($0) } }
                Text(guide.permission).font(.caption).foregroundStyle(.secondary)
            }
            Section(season.title) {
                ForEach(guide.during(season)) { activity in
                    NavigationLink { SeasonActivityView(activity: activity, season: season, permission: guide.permission) } label: {
                        VStack(alignment: .leading) { Text(activity.title); Text("About \(activity.minutes) minutes").font(.caption).foregroundStyle(.secondary) }
                    }
                }
            }
        }.onPaper().navigationTitle("Things to do")
    }
}
struct SeasonActivityView: View {
    @EnvironmentObject var store: JournalStore
    let activity: SeasonActivity
    let season: Season
    let permission: String
    @State private var note: FieldDraft?
    /// The note begun here, so the page can say where it went.
    @State private var begun: UUID?
    var body: some View {
        List {
            Section {
                Text(activity.why)
                Text("About \(activity.minutes) minutes").font(.caption).foregroundStyle(.secondary)
            }
            Section("What to do") {
                ForEach(Array(activity.steps.enumerated()), id: \.offset) { index, step in
                    HStack(alignment: .firstTextBaseline) { Text("\(index + 1).").foregroundStyle(.secondary); Text(step) }.accessibilityElement(children: .combine)
                }
            }
            Section("Stay safe") {
                if !activity.safety.isEmpty { Text(activity.safety) }
                Text(permission)
            }
            Section("What to write down") {
                Text(activity.record)
                Button("Start a note") { let draft = activity.note(); begun = draft.id; note = draft }
                if store.drafts.contains(where: { $0.id == begun }) { Label("Saved in your Journal", systemImage: "checkmark.circle").foregroundStyle(Color.verge) }
                Text("Notes stay on this phone until you choose to send one.").font(.caption).foregroundStyle(.secondary)
            }
            Section("Better with a neighbor") {
                ShareLink(item: activity.invitation(season: season)) { Text("Invite someone along") }
                Text("You choose who gets it. You can change the words before you send them.").font(.caption).foregroundStyle(.secondary)
            }
        }.onPaper().navigationTitle(activity.title).navigationBarTitleDisplayMode(.inline)
            .sheet(item: $note) { DraftEditor(draft: $0) }
    }
}
/// For places with no co-op near by, which is most places today.
struct StartNearYou: View {
    var body: some View {
        Section("No co-op near you?") {
            Text("Most places do not have one yet. You and one neighbor are enough to start, and it is free.").foregroundStyle(.secondary)
            Link("Start a co-op", destination: CommunityService.page("workspace/"))
            ShareLink(item: "I’m looking at starting a conservation co-op with our neighbors: we each keep our own land and plan the woods between us together. Find your land on the map and see how it could join its neighbors, free: https://vergecommon.com/landscape/") { Text("Ask a neighbor") }
        }
    }
}
