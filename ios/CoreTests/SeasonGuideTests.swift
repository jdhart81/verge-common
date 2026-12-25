import XCTest
@testable import VergeFieldCore
final class SeasonGuideTests: XCTestCase {
    private func guide() throws -> SeasonGuide {
        let root = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        return try .read(Data(contentsOf: root.appendingPathComponent("content/season-activities.json")))
    }
    private func day(_ text: String) -> Date { ISO8601DateFormatter().date(from: "\(text)T12:00:00Z")! }
    func testSeasonsFollowTheHemisphere() throws {
        let guide = try guide()
        XCTAssertEqual(guide.season(day("2026-12-25"), region: "US"), .winter); XCTAssertEqual(guide.season(day("2026-12-25"), region: "NZ"), .summer)
        XCTAssertEqual(guide.season(day("2026-03-15"), region: nil), .spring); XCTAssertEqual(guide.season(day("2026-10-15"), region: "ZA"), .spring)
        XCTAssertEqual(guide.season(day("2026-08-15"), region: "FR"), .summer)
    }
    func testEveryDayHasASuggestionThatLastsAWeek() throws {
        let guide = try guide()
        for season in Season.allCases { XCTAssertNotNil(guide.pick(season)) }
        XCTAssertEqual(guide.pick(.winter, on: day("2026-12-25"))?.id, guide.pick(.winter, on: day("2026-12-26"))?.id)
        XCTAssertNotEqual(guide.pick(.winter, on: day("2026-12-25"))?.id, guide.pick(.winter, on: day("2027-01-01"))?.id)
    }
    func testAStartedNoteLeavesTheFindingToThePerson() throws {
        for activity in try guide().activities {
            var note = activity.note(); XCTAssertEqual(note.finding, ""); XCTAssertEqual(note.place, "")
            note.place = "Back field"; note.finding = "Two"; XCTAssertNoThrow(try note.validated())
            XCTAssertLessThan(activity.opening(season: .winter).utf16.count, 2000)
        }
    }
}
