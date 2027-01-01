import XCTest
@testable import VergeFieldCore

/// AB1 (lib/app-bridge.mjs): the valley page can make three requests, on its own service, and nothing else.
final class ValleyBridgeTests: XCTestCase {
    private let id = "0f9c9a52-0f7e-4c55-8a64-2d6b1c9f0a11"
    private let token = String(repeating: "t", count: 40)
    private func ask(_ path: String, _ method: String = "GET", body: String = "null") -> ValleyAsk? {
        if case .ask(let ask)? = ValleyMessage("{\"action\":\"ask\",\"id\":\"\(id)\",\"path\":\"\(path)\",\"method\":\"\(method)\",\"body\":\(body)}") { return ask }
        return nil
    }
    func testItReadsAndSavesWithTheAppsOwnSignIn() throws {
        let read = try XCTUnwrap(ask("/api/valley?coop=\(id)")).request(SocialClient(token: token))
        XCTAssertEqual(read.url?.absoluteString, "\(CommunityService.origin.absoluteString)/api/valley?coop=\(id)"); XCTAssertEqual(read.httpMethod, "GET")
        XCTAssertEqual(read.value(forHTTPHeaderField: "Authorization"), "Bearer \(token)")
        let save = try XCTUnwrap(ask("/api/valley/part", "POST", body: "\"{}\"")).request(SocialClient(token: nil))
        XCTAssertEqual(save.httpMethod, "POST"); XCTAssertEqual(save.httpBody, Data("{}".utf8)); XCTAssertNil(save.value(forHTTPHeaderField: "Authorization"))
    }
    func testItRefusesEverythingElse() {
        for path in ["/api/workspaces", "/api/valley/../workspaces", "https://evil.example/api/valley", "//evil.example/api/valley", "/api/valley?coop=x", "/api/valley?id=\(id)", "/api/valley?coop=\(id)&x=1", "/api/valley#x", "/auth/token"] { XCTAssertNil(ask(path), path) }
        for path in ["/api/valley?town=x", "/api/valley?town=a%26coop%3D1, Vermont", "/api/valley?town=Elmore,%20Vermont&x=1", "/api/valley/part?town=Elmore,%20Vermont"] { XCTAssertNil(ask(path), path) }
        XCTAssertEqual(ask("/api/valley?town=Avery's%20Gore%2C%20Vermont")?.about?.value, "Avery's Gore, Vermont")
        XCTAssertEqual(ValleyMessage("{\"action\":\"invite\",\"coop\":\"x\"}"), .invite(nil)); XCTAssertEqual(ValleyMessage("{\"action\":\"invite\",\"coop\":\"\(id)\"}"), .invite(id))
        XCTAssertNil(ask("/api/valley", "DELETE")); XCTAssertNil(ask("/api/valley/part", "POST"))
        XCTAssertNil(ValleyMessage("[]")); XCTAssertNil(ValleyMessage("{\"action\":\"delete\"}"))
        XCTAssertEqual(ValleyMessage("{\"action\":\"signin\"}"), .signIn)
        // AB3, AB4: every word this app says it can do is one it reads, and a position is two numbers or nothing
        for (word, message) in [("where", ValleyMessage.whereNow), ("cheer", .cheer), ("neighbors", .neighbors)] {
            XCTAssertEqual(ValleyMessage("{\"action\":\"\(word)\"}"), message); XCTAssertTrue(ValleyMessage.canDo.contains("'\(word)'"))
        }
        XCTAssertEqual(ValleyMessage.place((-114.2, 48.3152689)), "window.vergeWhere && window.vergeWhere([-114.200000,48.315269])")
        XCTAssertEqual(ValleyMessage.place(nil), "window.vergeWhere && window.vergeWhere(null)")
        let home = CommunityService.origin.absoluteString
        XCTAssertEqual(ValleyMessage("{\"action\":\"share\",\"text\":\"See\",\"url\":\"\(home)/valley/\"}"), .share("See\n\(home)/valley/"))
        XCTAssertNil(ValleyMessage("{\"action\":\"share\",\"text\":\"See\",\"url\":\"https://vergecommon.com.evil.example/\"}"))
    }
    func testOnlyJSONGoesBackAndOnlyThePageStays() throws {
        let read = try XCTUnwrap(ask("/api/valley"))
        XCTAssertEqual(read.reply(status: 200, data: Data("{\"a\":\"')\"}".utf8)), "window.vergeReply && window.vergeReply('\(id)',200,{\"a\":\"')\"})")
        XCTAssertTrue(read.reply(status: 200, data: Data("<html>".utf8)).hasSuffix("',0,{})")); XCTAssertTrue(read.reply(status: 502, data: Data("<html>".utf8)).hasSuffix("',502,{})"))
        XCTAssertTrue(ValleyAsk.stays(ValleyAsk.page(id))); XCTAssertTrue(ValleyAsk.stays(ValleyAsk.page(nil))); XCTAssertEqual(ValleyAsk.page(nil).query, "app=1")
        XCTAssertTrue(ValleyAsk.page(id, invited: true).query!.hasSuffix("&app=1&invited=1")); XCTAssertFalse(ValleyAsk.page(nil, invited: true).query!.contains("invited"))   // SN1
        XCTAssertTrue(ValleyAsk.stays(URL(string: "https://vergecommon.com/valley/?app=1")!)); XCTAssertNotNil(ask("/api/valley?town=Washington%20in%20Erie%20County,%20Pennsylvania"))
        for other in ["https://vergecommon.com/account", "http://vergecommon.com/valley/", "https://vergecommon.com.evil.example/valley/", "https://vergecommon.com@evil.example/valley/", "about:blank"] { XCTAssertFalse(ValleyAsk.stays(URL(string: other)!), other) }
    }
}
