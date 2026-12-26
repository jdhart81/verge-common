import XCTest
@testable import VergeFieldCore

/// Home, thanks and photos on posts (docs/SOCIAL_CORE.md). The page comes from the server's own test.
final class SocialTests: XCTestCase {
    private func page() throws -> HomeFeed {
        let url = try XCTUnwrap(Bundle.module.url(forResource: "Fixtures/home-feed", withExtension: "json"))
        return try JSONDecoder().decode(HomeFeed.self, from: Data(contentsOf: url))
    }
    private let client = SocialClient(token: String(repeating: "t", count: 40))
    private func post() throws -> HomeItem { try XCTUnwrap(try page().items.first { $0.photo != nil }) }
    private func text(_ request: URLRequest) -> String { String(decoding: request.httpBody ?? Data(), as: UTF8.self) }

    func testReadsTheServersPage() throws {
        let feed = try page()
        XCTAssertEqual(feed.active.map(\.name), ["Example Woods"]); XCTAssertEqual(feed.waiting.map(\.name), ["Waiting Woods"])
        XCTAssertEqual(feed.coming.map(\.title), ["Woods walk"]); XCTAssertEqual(feed.coming[0].meetingDetails, "The red gate")
        XCTAssertEqual(feed.items.filter { $0.kind == "joined" }.map(\.author), ["Cy"])
        let item = try post()
        XCTAssertEqual(item.photo?.alt, "A small pool"); XCTAssertEqual(item.thanks, 1); XCTAssertEqual(item.thanked, true)
        XCTAssertEqual(item.latest?.map(\.text), ["We have one too"]); XCTAssertEqual(item.latest?.first?.isYou, true)
        XCTAssertNotNil(feed.next); XCTAssertNotNil(feed.step)
    }
    func testTheNextPageRepeatsNothing() throws {
        let feed = try page(), next = try XCTUnwrap(feed.next)
        let url = try XCTUnwrap(client.feedRequest(next).url?.absoluteString)
        XCTAssertTrue(url.hasSuffix("/api/feed?before=\(next.before)&beforeId=\(next.beforeId)"))
        XCTAssertEqual(feed.adding(feed).items.count, feed.items.count)
    }
    func testAPostKeepsItsIdentityAndItsPhotoCarriesNoName() throws {
        let coop = try XCTUnwrap(page().open.first)
        let photo = PreparedEvidenceFile(bytes: Data([1, 2, 3]), filename: "photo.jpg", contentType: "image/jpeg")
        let attempt = try PostAttempt(coop: coop, text: "  A pool  ", everyone: true, photo: photo, alt: " Pool ")
        XCTAssertEqual(attempt.visibility, "members", "only a steward may post for everyone")
        let command = attempt.command(assetID: "file")
        XCTAssertEqual(command.payload, ["text": .text("A pool"), "visibility": .text("members"), "assetId": .text("file"), "alt": .text("Pool")])
        XCTAssertEqual(command.requestId, attempt.command(assetID: "file").requestId)
        XCTAssertNil(attempt.command(assetID: nil).payload["assetId"])
        let upload = try client.uploadRequest(photo, coopID: coop.id, uploadID: attempt.uploadID)
        XCTAssertEqual(URLComponents(url: upload.url!, resolvingAgainstBaseURL: false)?.queryItems?.last, URLQueryItem(name: "for", value: "post"))
        XCTAssertTrue(text(upload).contains("filename=\"photo.jpg\""))
        for wrong in ["", "   ", String(repeating: "a", count: 2001)] { XCTAssertThrowsError(try PostAttempt(coop: coop, text: wrong)) }
        XCTAssertThrowsError(try PostAttempt(coop: coop, text: "x", alt: String(repeating: "a", count: 201)))
    }
    func testThanksAndJoiningSayExactlyWhatWasChosen() throws {
        let item = try post()
        XCTAssertEqual(text(try client.thanksRequest(item, thanked: false)), "{\"id\":\"\(item.coopId)\",\"thanked\":false,\"updateId\":\"\(item.id)\"}")
        let join = try client.joinRequest(item.coopId, name: "Rowan", requestID: "r")
        XCTAssertTrue(text(join).contains("\"op\":\"request_membership\"")); XCTAssertTrue(text(join).contains("\"name\":\"Rowan\""))
        XCTAssertEqual(join.value(forHTTPHeaderField: "Authorization")?.hasPrefix("Bearer "), true)
    }
    func testAPublicPhotoNeedsNoSignInAndSendsNone() throws {
        let request = try SocialClient(token: nil).request("api/photos")
        XCTAssertNil(request.value(forHTTPHeaderField: "Authorization"))
        XCTAssertEqual(ThanksCount(count: 1, you: false).words, "1 neighbor said thanks"); XCTAssertEqual(ThanksCount(count: 3, you: true).words, "3 neighbors said thanks")
    }
}
