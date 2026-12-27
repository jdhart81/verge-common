import XCTest
@testable import VergeFieldCore

/// The land map (docs/LAND_MAP.md). The answers come from the server's own tests.
final class LandMapTests: XCTestCase {
    private func fixture(_ name: String) throws -> Data { try Data(contentsOf: XCTUnwrap(Bundle.module.url(forResource: "Fixtures/\(name)", withExtension: "json"))) }
    private func content() throws -> LandMapContent {
        try LandMapContent.read(Data(contentsOf: URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("../../content/land-map.json")))
    }
    private struct Walked: Decodable {
        struct Outline: Decodable { let corners: [LandPoint]; let problem: String; let squareMetres: Double?; let size: String? }
        let fixes: [LandWalk.Fix]; let kept: Int; let metres: Double; let corners, line: [LandPoint]; let outlines: [Outline]
    }
    private let square = LandOutline(corners: [LandPoint(lon: -72.8, lat: 44.2), LandPoint(lon: -72.79, lat: 44.2), LandPoint(lon: -72.79, lat: 44.21), LandPoint(lon: -72.8, lat: 44.21)])

    func testReadsTheServersMap() throws {
        let map = try JSONDecoder().decode(LandMapAnswer.self, from: fixture("land-map"))
        XCTAssertEqual(map.land.map(\.who), ["mine", "shown"]); XCTAssertEqual(map.corridor.count, 1); XCTAssertNil(map.hiddenWords)
        XCTAssertEqual(map.land[0].title, "North lot"); XCTAssertTrue(map.land[0].about.contains("Only you and the stewards see it"))
        XCTAssertEqual(map.land[1].title, "Woods"); XCTAssertTrue(map.land[1].about.contains("with their agreement"))
    }
    func testAWalkGivesTheWebsitesOutline() throws {
        let sample = try JSONDecoder().decode(Walked.self, from: fixture("land-walk"))
        var walk = LandWalk(try content().walk)
        sample.fixes.forEach { walk.add($0) }
        XCTAssertEqual(walk.path.count, sample.kept); XCTAssertEqual(walk.metres.rounded(), sample.metres); XCTAssertEqual(walk.corners, sample.corners)
        XCTAssertEqual(LandWalk(try content().walk, Array(walk.path.prefix(60))).line, sample.line)
        for outline in sample.outlines {
            let verdict = LandOutline(corners: outline.corners).verdict
            switch outline.problem {
            case "few": XCTAssertEqual(verdict, .few)
            case "big": XCTAssertEqual(verdict, .big)
            case "crossed": XCTAssertEqual(verdict, .crossed, "\(outline.corners)")
            default:
                guard case .ready(let area) = verdict else { return XCTFail("\(verdict)") }
                XCTAssertEqual(area.rounded(), outline.squareMetres); XCTAssertEqual(LandOutline.size(area, at: LandOutline.middle(outline.corners)), outline.size)
            }
        }
    }
    func testDrawingByTapping() {
        var outline = square
        outline.chosen = 1; outline.tap(LandPoint(lon: -72.785, lat: 44.2))
        XCTAssertEqual(outline.corners.count, 4); XCTAssertEqual(outline.corners[1].lon, -72.785); XCTAssertNil(outline.chosen)
        outline.chosen = 0; outline.removeChosen(); XCTAssertEqual(outline.corners.count, 3)
        outline.undo(); XCTAssertEqual(outline.verdict, .few)
        outline.corners = []; outline.undo(); outline.removeChosen(); XCTAssertEqual(outline.ring, [])
    }
    func testSavingKeepsItsIdentityAndAssumesNothing() throws {
        let client = SocialClient(token: String(repeating: "t", count: 40))
        XCTAssertThrowsError(try LandAttempt(name: "Back woods", land: "woods", coopId: nil, outline: square, confirmed: false, outside: false))
        XCTAssertThrowsError(try LandAttempt(name: " ", land: "woods", coopId: nil, outline: square, confirmed: true, outside: false))
        XCTAssertThrowsError(try LandAttempt(name: "Back woods", land: "", coopId: nil, outline: square, confirmed: true, outside: false))
        XCTAssertThrowsError(try LandAttempt(name: "Back woods", land: "woods", coopId: nil, outline: LandOutline(), confirmed: true, outside: false))
        let attempt = try LandAttempt(name: " Back woods ", land: "woods", coopId: nil, outline: square, confirmed: true, outside: false, locale: "en-US")
        let first = try client.landRequest(attempt), second = try client.landRequest(attempt)
        XCTAssertEqual(first.httpBody, second.httpBody); XCTAssertEqual(first.url?.path, "/api/land")
        let body = try XCTUnwrap(JSONSerialization.jsonObject(with: XCTUnwrap(first.httpBody)) as? [String: Any])
        XCTAssertEqual(body["name"] as? String, "Back woods"); XCTAssertNil(body["coopId"]); XCTAssertEqual(body["outside"] as? Bool, false)
        XCTAssertEqual(((body["geometry"] as? [String: Any])?["coordinates"] as? [[[Double]]])?.first?.count, 5)
    }
}
