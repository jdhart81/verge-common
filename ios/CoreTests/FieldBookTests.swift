import XCTest
@testable import VergeFieldCore

/// Marks made with no signal (docs/LAND_MAP.md). The answers come from the server's own tests.
final class FieldBookTests: XCTestCase {
    private struct Shared: Decodable { struct Area: Decodable { let box: [Double]; let photo: Bool; let tiles: Int; let allowed: Bool }; let marks: [FieldMark]; let results: [MarkResults.One]; let areas: [Area] }
    private func shared() throws -> Shared { try JSONDecoder().decode(Shared.self, from: Data(contentsOf: XCTUnwrap(Bundle.module.url(forResource: "Fixtures/land-marks", withExtension: "json")))) }
    private func content() throws -> LandMapContent { try LandMapContent.read(Data(contentsOf: URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("../../content/land-map.json"))) }
    private let tree = FieldMark(kind: .tree, points: [LandPoint(lon: -72.8, lat: 44.2)], name: " Old maple ", trunkCm: 81.26, markedAt: 1)
    private func temporary() -> URL { let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString); addTeardownBlock { try? FileManager.default.removeItem(at: url) }; return url }
    private func one(_ json: String) throws -> MarkResults.One { try JSONDecoder().decode(MarkResults.One.self, from: Data(json.utf8)) }

    func testReadsTheServersMarksAndAreas() throws {
        let sample = try shared(), offline = try content().offline
        XCTAssertEqual(sample.marks[0].title, "Old maple"); XCTAssertTrue(sample.marks[0].about.contains("81.3 cm")); XCTAssertTrue(sample.marks[1].about.contains("feet"))
        XCTAssertEqual(sample.results.map(\.status), ["saved", "conflict", "conflict", "refused"])
        for area in sample.areas { let plan = OfflineArea(west: area.box[0], south: area.box[1], east: area.box[2], north: area.box[3], offline); XCTAssertEqual(plan.tiles, area.tiles); XCTAssertEqual(plan.allowed, area.allowed); XCTAssertEqual(plan.photo, area.photo) }
    }
    func testAMarkIsCheckedBeforeItIsKept() throws {
        var book = FieldBook(owner: "ana")
        try book.save(tree); XCTAssertEqual(book.entries[0].mark.name, "Old maple"); XCTAssertEqual(book.entries[0].mark.trunkCm, 81.3)
        var bad = tree; bad.points = []; XCTAssertThrowsError(try book.save(bad)); bad = tree; bad.trunkCm = -1; XCTAssertThrowsError(try book.save(bad)); bad = tree; bad.note = String(repeating: "x", count: 1001); XCTAssertThrowsError(try book.save(bad))
        XCTAssertThrowsError(try book.save(FieldMark(kind: .line, points: tree.points))); XCTAssertEqual(book.entries.count, 1)
    }
    func testFB4AnAnswerSettlesOnlyWhatWasSent() throws {
        var book = FieldBook(owner: "ana"); try book.save(tree)
        let sent = book.changes; XCTAssertEqual(sent.count, 1); XCTAssertEqual(book.changes, sent, "a retry is the same change")
        var changed = book.entries[0].mark; changed.note = "Changed while sending"; try book.save(changed)
        book.settle(sent, [try one(#"{"id":"\#(changed.id)","status":"saved","version":1}"#)])
        XCTAssertEqual(book.entries[0].state, .waiting); XCTAssertEqual(book.entries[0].mark.version, 1)
        book.settle(book.changes, [try one(#"{"id":"\#(changed.id)","status":"saved","version":2}"#)])
        XCTAssertEqual(book.entries[0].state, .sent); XCTAssertEqual(book.unsent, 0)
        book.remove(changed.id); XCTAssertTrue(book.shown.isEmpty); XCTAssertEqual(book.unsent, 1)
        book.settle(book.changes, [try one(#"{"id":"\#(changed.id)","status":"saved","version":3}"#)]); XCTAssertTrue(book.entries.isEmpty)
    }
    func testFB3ARefreshKeepsWhatIsWaitingAndAConflictIsThePersonsChoice() throws {
        let sample = try shared(); var book = FieldBook(owner: "ana"); book.refresh(sample.marks); XCTAssertEqual(book.unsent, 0)
        var mine = sample.marks[1]; mine.name = "My wall"; try book.save(mine); book.refresh(sample.marks)
        XCTAssertEqual(book.entries.count, 2); XCTAssertEqual(book.entries.first { $0.id == mine.id }?.mark.name, "My wall")
        book.settle(book.changes, sample.results); XCTAssertEqual(book.conflicts.count, 1); XCTAssertTrue(book.changes.isEmpty, "a conflict waits for the person")
        var other = book; other.useOther(mine.id); XCTAssertEqual(other.entries.first { $0.id == mine.id }?.mark.name, "Stone wall"); XCTAssertEqual(other.unsent, 0)
        book.keepMine(mine.id); XCTAssertEqual(book.changes.first?.mark.version, 3); XCTAssertEqual(book.changes.first?.mark.name, "My wall")
        // removed on the other device: keeping mine makes a new mark, since the old ID can never return
        var gone = FieldBook(owner: "ana"); var third = tree; third.id = sample.results[2].id; try gone.save(third); gone.settle(gone.changes, sample.results); gone.keepMine(third.id)
        XCTAssertNotEqual(gone.changes.first?.mark.id, third.id); XCTAssertEqual(gone.changes.first?.mark.version, 0)
        var refused = FieldBook(owner: "ana"); var fourth = tree; fourth.id = sample.results[3].id; try refused.save(fourth); refused.settle(refused.changes, sample.results)
        XCTAssertTrue(refused.changes.isEmpty); XCTAssertNotNil(refused.entries[0].problem); refused.retryProblems(); XCTAssertEqual(refused.changes.count, 1)
    }
    func testFB1FB5FB6TheFileOpensForItsOwnAccountOnly() throws {
        let store = FieldBookFolder(folder: temporary()), session = FieldBook.digest("sign-in")
        var book = try store.open(owner: "ana"); try book.save(tree); book.refresh(try shared().marks); book.session = session; try store.save(book)
        XCTAssertEqual(try store.open(session: session), book); XCTAssertNil(try store.open(session: "other")); XCTAssertTrue(try store.open(owner: "ben").entries.isEmpty)
        store.closeOthers(than: session); XCTAssertNotNil(try store.open(session: session), "the signed-in book stays"); store.closeOthers(than: nil); XCTAssertNil(try store.open(session: session)); XCTAssertEqual(try store.open(owner: "ana").entries.map(\.state), [.waiting])
        var clean = FieldBook(owner: "cy"); clean.session = "s"; clean.refresh(try shared().marks); try store.save(clean); store.closeOthers(than: "other")
        XCTAssertEqual(try FileManager.default.contentsOfDirectory(atPath: store.folder.path).count, 1, "nothing waiting leaves no file")
        let file = try XCTUnwrap(FileManager.default.contentsOfDirectory(at: store.folder, includingPropertiesForKeys: nil).first); try Data("damaged".utf8).write(to: file)
        XCTAssertThrowsError(try store.open(owner: "ana")); XCTAssertEqual(try Data(contentsOf: file), Data("damaged".utf8))
        store.erase(session: "none")
        XCTAssertThrowsError(try FieldBookFolder(folder: temporary(), write: { _, _ in throw CocoaError(.fileWriteOutOfSpace) }).save(book))
    }
    func testWhatIsSent() throws {
        var book = FieldBook(owner: "ana"); try book.save(tree)
        let client = SocialClient(token: String(repeating: "t", count: 40)), request = try client.marksRequest(book.changes)
        XCTAssertEqual(request.httpBody, try client.marksRequest(book.changes).httpBody); XCTAssertEqual(request.url?.path, "/api/marks")
        let sent = try XCTUnwrap(((try JSONSerialization.jsonObject(with: XCTUnwrap(request.httpBody)) as? [String: Any])?["marks"] as? [[String: Any]])?.first)
        XCTAssertEqual(sent["base"] as? Int, 0); XCTAssertEqual(sent["kind"] as? String, "tree"); XCTAssertNil(sent["removed"])
        for _ in 0..<12 { var more = tree; more.id = UUID().uuidString.lowercased(); try book.save(more) }; XCTAssertEqual(book.changes.count, FieldBook.batch)
    }
    func testSlopeAndWaterAreKeptForOneOutline() throws {
        let fixtures = URL(fileURLWithPath: #filePath).deletingLastPathComponent().appendingPathComponent("Fixtures")
        let terrain = try JSONDecoder().decode(LandTerrain.self, from: Data(contentsOf: fixtures.appendingPathComponent("land-terrain.json")))
        XCTAssertEqual(terrain.words?.count, 5); XCTAssertFalse(terrain.water?.isEmpty ?? true); XCTAssertEqual(terrain.contours?.first?.label?.hasSuffix(" ft"), true)
        let ring = [LandPoint(lon: 0, lat: 0), LandPoint(lon: 1, lat: 0), LandPoint(lon: 1, lat: 1), LandPoint(lon: 0, lat: 0)]
        func land(_ ring: [LandPoint]) -> LandMapAnswer.Land { .init(id: terrain.landId, coopId: "c", coopName: "C", who: "mine", name: "Hill", woods: true, reviewed: false, shown: false, squareMetres: nil, ring: ring) }
        var book = FieldBook(owner: "ana"); book.session = "s"; book.keep(terrain, for: land(ring)); book.keep(terrain, for: land(ring))
        book = try JSONDecoder().decode(FieldBook.self, from: JSONEncoder().encode(book))
        XCTAssertEqual(book.ground?.count, 1); XCTAssertEqual(book.terrain(for: land(ring)), terrain)
        XCTAssertNil(book.terrain(for: land(ring.reversed())), "a new outline needs a new reading")
        book.signedOut(); XCTAssertNil(book.ground)
        XCTAssertEqual(try SocialClient(token: String(repeating: "t", count: 40)).terrainRequest("a b&c").url?.query(percentEncoded: true), "land=a%20b%26c")
    }
}
