import XCTest
@testable import VergeFieldCore

/// The same drawing as the website and the Android app: Fixtures/coop-map.json is written by
/// scripts/coop-map-fixture.mjs from the website's own code.
final class CoopMapTests: XCTestCase {
    private struct Case: Decodable {
        struct Expected: Decodable {
            struct Piece: Decodable { let who: String; let name: String; let points: [[Double]] }
            struct Scale: Decodable { let px: Double; let words: String }
            let pieces: [Piece]; let meets: [[Double]]; let network: [[[Double]]]; let lines: [String]; let label: String; let scale: Scale
        }
        let name: String; let expected: Expected?
    }
    private func same(_ expected: [[Double]], _ drawn: [CoopMap.Point], _ name: String) {
        XCTAssertEqual(expected.count, drawn.count, name)
        for (a, b) in zip(expected, drawn) { XCTAssertEqual(a[0], b.x, accuracy: 0.06, name); XCTAssertEqual(a[1], b.y, accuracy: 0.06, name) }
    }
    func testMatchesTheWebsite() throws {
        let data = try Data(contentsOf: XCTUnwrap(Bundle.module.url(forResource: "coop-map", withExtension: "json", subdirectory: "Fixtures")))
        let cases = try JSONDecoder().decode([Case].self, from: data)
        let raw = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [[String: Any]])
        XCTAssertGreaterThanOrEqual(cases.count, 8)
        for (item, source) in zip(cases, raw) {
            var state = try XCTUnwrap(source["state"] as? [String: Any])
            state.merge(["id": "c", "name": "n", "summary": "s", "visibility": "public", "updates": [Any](), "tasks": [Any](), "observations": [Any]()]) { old, _ in old }
            let map = CoopMap(try JSONDecoder().decode(MemberWorkspace.self, from: JSONSerialization.data(withJSONObject: state)))
            guard let expected = item.expected else { XCTAssertNil(map, item.name); continue }
            let drawn = try XCTUnwrap(map, item.name)
            XCTAssertEqual(expected.label, drawn.label); XCTAssertEqual(expected.lines, drawn.lines)
            XCTAssertEqual(expected.pieces.map { $0.who + $0.name }, drawn.pieces.map { $0.who.rawValue + $0.name }, item.name)
            for (a, b) in zip(expected.pieces, drawn.pieces) { same(a.points, b.points, item.name) }
            same(expected.meets, drawn.meets, item.name)
            XCTAssertEqual(expected.network.count, drawn.network.count, item.name)
            for (a, b) in zip(expected.network, drawn.network) { same(a, b, item.name) }
            XCTAssertEqual(expected.scale.words, drawn.scale.words, item.name); XCTAssertEqual(expected.scale.px, drawn.scale.px, accuracy: 0.06, item.name)
        }
    }
}
