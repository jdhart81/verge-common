import Foundation

enum Season: String, Codable, CaseIterable, Identifiable {
    case winter, spring, summer, autumn
    var id: String { rawValue }
    var title: String { rawValue.prefix(1).uppercased() + rawValue.dropFirst() }
    /// The season by calendar month. South of the equator it is half a year away. The person can choose another.
    static func now(_ date: Date = Date(), southern: Bool) -> Season {
        let month = Calendar(identifier: .gregorian).component(.month, from: date)
        let north = (month % 12) / 3
        return allCases[(north + (southern ? 2 : 0)) % 4]
    }
}
struct SeasonActivity: Codable, Identifiable, Hashable {
    let id: String
    let title: String
    let minutes: Int
    let seasons: [Season]
    let why: String
    let steps: [String]
    let record: String
    let method: String
    let together: String
    let safety: String

    /// A journal note with only the method filled in. What was found is never suggested.
    func note() -> FieldDraft { FieldDraft(place: "", date: FieldDraft.today(), method: method, finding: "") }
    /// For a person outside the co-op. The sender sees and can change it before it goes anywhere.
    func invitation(season: Season) -> String {
        "I’m going to \(together) this \(season.rawValue). It takes about \(minutes) minutes. Want to come along, or do the same on your land? You can also find your land on the map and see how it could join its neighbors, free: https://vergecommon.com/landscape/"
    }
    /// A first post in a co-op where nobody has written yet.
    func opening(season: Season) -> String {
        "Hello neighbors. This \(season.rawValue) I’d like to \(together). It takes about \(minutes) minutes. Does anyone want to come along, or do the same on their own land and compare notes?"
    }
}
/// Real things to do on your own land, kept in the app so they work with no account, no co-op and no signal.
/// The Android app reads the same file (content/season-activities.json).
struct SeasonGuide: Codable {
    let version: Int
    let permission: String
    let southern: [String]
    let activities: [SeasonActivity]
    static func read(_ data: Data) throws -> SeasonGuide { try JSONDecoder().decode(Self.self, from: data) }
    static let bundled: SeasonGuide? = Bundle.main.url(forResource: "season-activities", withExtension: "json").flatMap { try? read(Data(contentsOf: $0)) }

    func season(_ date: Date = Date(), region: String?) -> Season { .now(date, southern: southern.contains(region ?? "")) }
    func during(_ season: Season) -> [SeasonActivity] { activities.filter { $0.seasons.contains(season) } }
    /// One suggestion that stays for a week, then moves on.
    func pick(_ season: Season, on date: Date = Date()) -> SeasonActivity? {
        let choices = during(season)
        return choices.isEmpty ? nil : choices[Int(date.timeIntervalSince1970 / 604_800) % choices.count]
    }
}
