import XCTest
@testable import VergeFieldCore

final class NeighborLoopTests: XCTestCase {
    private let id = "0f9c9a52-0f7e-4c55-8a64-2d6b1c9f0a11"
    private func link(_ text: String) -> AppLink? { URL(string: text).flatMap(AppLink.init) }
    func testOnlyAPublicCoopOpensTheApp() {
        XCTAssertEqual(link("https://vergecommon.com/v/mad-river"), .short("mad-river")); XCTAssertEqual(link("https://vergecommon.com/v/mad-river/"), .short("mad-river"))
        XCTAssertEqual(link("https://vergecommon.com/network/?coop=\(id)"), .coop(id))
        for other in ["https://vergecommon.com/join/?i=secret", "https://vergecommon.com/account", "https://vergecommon.com/v/a--b", "https://vergecommon.com/v/x/y", "https://vergecommon.com/network/", "https://vergecommon.com/network/?coop=a%20b",
                      "http://vergecommon.com/v/mad-river", "https://vergecommon.com.evil.example/v/mad-river", "https://vergecommon.com:444/v/mad-river", "https://evil.example/v/mad-river"] { XCTAssertNil(link(other), other) }
    }
    func testEachPieceOfNewsIsToldOnce() throws {
        let json = #"{"now":2000,"news":[{"key":"post:a","kind":"post","at":1500,"title":"Ben posted","body":"Brook Woods","coopId":"c","postId":"a"},{"key":"event:e:9","kind":"event","at":2000,"title":"Soon: Brook walk","body":"Brook Woods","coopId":"c","startsAt":1798383600000,"timeZone":"America/New_York"}]}"#
        let answer = try JSONDecoder().decode(NewsAnswer.self, from: Data(json.utf8))
        var book = NewsBook(session: "s", since: 1000)
        XCTAssertEqual(book.fresh(answer).map(\.key), ["post:a", "event:e:9"]); XCTAssertEqual(book.since, 2000)
        book = try JSONDecoder().decode(NewsBook.self, from: JSONEncoder().encode(book))
        XCTAssertEqual(book.fresh(answer), []); book.looked(at: 1500); XCTAssertEqual(book.since, 2000)
        XCTAssertEqual(answer.news[0].line, "Brook Woods"); XCTAssertTrue(answer.news[1].line.contains("Dec 27, 2026")); XCTAssertTrue(answer.news[1].line.hasSuffix("Brook Woods"))
        XCTAssertEqual(try SocialClient(token: String(repeating: "t", count: 40)).newsRequest(since: 1798383600000.7).url?.query, "after=1798383600000")
    }

    /// LK4: the same three as in tests/look.test.mjs and the Android app.
    func testANameHasTheSameColorEverywhere() {
        XCTAssertEqual(["Nora Alder", "Ed", "Åsa Öberg"].map { Person.color($0, of: 8) }, [7, 7, 5])
        XCTAssertEqual(["Nora Alder", " ed ", "Åsa van Öberg", "\"Sam\" (Mill)", "🌲"].map(Person.letters), ["NA", "E", "ÅV", "SM", ""])
    }
}
