import CoreLocation
import XCTest

/// Walks the app as a person would, against a local test server filled by
/// scripts/mobile-demo.mjs. See ios/README.md for the command.
final class JourneyTests: XCTestCase {
    private var app: XCUIApplication!
    private let environment = ProcessInfo.processInfo.environment

    override func setUpWithError() throws {
        continueAfterFailure = false
        guard let origin = environment["VERGE_ORIGIN"], !origin.isEmpty else { throw XCTSkip("Needs a local test server.") }
        app = XCUIApplication()
        app.launchEnvironment["VERGE_ORIGIN"] = origin
        app.launch()
        // Stop before anything is sent unless this really is the sample server.
        // A person already signed in starts on Home.
        tab("Discover"); reveal(text("(sample)"))
        for _ in 0..<4 { app.swipeDown(velocity: .fast) }
    }
    override func record(_ issue: XCTIssue) { picture("99-stopped-\(name.split(separator: " ").last?.dropLast() ?? "")"); super.record(issue) }
    override func tearDown() { if environment["VERGE_SAMPLE"] != nil { relay("normal") }; super.tearDown() }
    private func picture(_ name: String) {
        Thread.sleep(forTimeInterval: 0.7)
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name; attachment.lifetime = .keepAlways; add(attachment)
    }
    private func text(_ part: String) -> XCUIElement { app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", part)).firstMatch }
    private func see(_ part: String, timeout: TimeInterval = 20, file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertTrue(text(part).waitForExistence(timeout: timeout), "Missing: \(part)", file: file, line: line)
    }
    /// Home has loaded: its feed is below the next step and the coming walks.
    private func news(timeout: TimeInterval = 20, file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertTrue(app.buttons["Share something you saw"].firstMatch.waitForExistence(timeout: timeout), "Home did not load", file: file, line: line); reveal(text("What’s new"), file: file, line: line)
    }
    @discardableResult private func reveal(_ element: XCUIElement, file: StaticString = #filePath, line: UInt = #line) -> XCUIElement {
        for _ in 0..<30 where !(element.exists && element.isHittable) {
            guard element.exists else { app.swipeUp(velocity: .slow); continue }
            // On the page but covered, by the keyboard or a bar: a short drag, so it is not passed by.
            let above = element.frame.midY < app.frame.height * 0.25
            let from = app.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: above ? 0.3 : 0.45))
            from.press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: above ? 0.45 : 0.3)))
        }
        XCTAssertTrue(element.exists, "Not found: \(element)", file: file, line: line)
        return element
    }
    private func press(_ label: String, file: StaticString = #filePath, line: UInt = #line) {
        let button = app.buttons.matching(NSPredicate(format: "label == %@", label)).firstMatch
        reveal(button, file: file, line: line)
        let ready = expectation(for: NSPredicate(format: "isEnabled == true"), evaluatedWith: button)
        wait(for: [ready], timeout: 20)
        button.tap()
    }
    private func type(_ field: String, _ value: String, secure: Bool = false) {
        let kinds = secure ? [app.secureTextFields[field]] : [app.textFields[field], app.textViews[field]]
        let element = kinds.first { $0.waitForExistence(timeout: 3) } ?? kinds[0]
        reveal(element)
        // Under the title bar a tap would land on the bar.
        for _ in 0..<3 where element.frame.midY < 120 { app.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: 0.3)).press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: 0.45))) }
        element.tap()
        for _ in 0..<3 where (element.value(forKey: "hasKeyboardFocus") as? Bool) != true { Thread.sleep(forTimeInterval: 0.6); element.tap() }
        element.typeText(value)
    }
    private func choose(_ picker: String, _ option: String) {
        let menu = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", picker)).firstMatch
        reveal(menu).tap()
        let choice = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", option)).firstMatch
        XCTAssertTrue(choice.waitForExistence(timeout: 10)); choice.tap()
    }
    private func bottom(_ name: String) {
        let bar = app.tabBars.buttons[name]
        (bar.exists ? bar : app.buttons.matching(NSPredicate(format: "label == %@", name)).firstMatch).tap()
    }
    /// Three tabs, and the pages one step inside them.
    private func tab(_ name: String) {
        let pages = ["Map": ("Me", "Map of my land"), "Journal": ("Me", "Field journal"), "Discover": ("Neighbors", "Look at")]
        // The second tap on a tab leads to its first page
        let (tab, page) = pages[name] ?? (["Home": "Neighbors", "My co-ops": "Me"][name] ?? name, "")
        bottom(tab); Thread.sleep(forTimeInterval: 0.4); bottom(tab); Thread.sleep(forTimeInterval: 0.6)
        if page.isEmpty { return }
        let button = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", page)).firstMatch, bar = app.navigationBars[name == "Discover" ? "Find a co-op" : page]
        // The tab bar floats over the end of the page: a button under it is brought up first
        for _ in 0..<3 { reveal(button); if button.frame.maxY > app.frame.height - 110 { app.swipeUp(velocity: .slow) }; button.tap(); if bar.waitForExistence(timeout: 4) { return } }
    }

    func testDiscoverAndReport() {
        tab("Discover"); see("Find my land"); picture("1-discover")
        reveal(app.collectionViews.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Cedar Brook valley (sample), Neighbors")).firstMatch).tap(); see("Neighbors along the brook"); picture("2-coop")
        press("Report this co-op"); see("Send a concern directly")
        type("Describe what happened and where", "Synthetic concern from the device journey test.")
        press("Send report to project operator"); see("The project operator received your report"); press("Done")
        tab("Home"); press("Support"); press("Report receipts"); press("Check report status"); see("Received by the project operator")
    }
    func testWriteANoteThenSendIt() throws {
        guard let username = environment["VERGE_USERNAME"], let password = environment["VERGE_PASSWORD"] else { throw XCTSkip("Needs a test account.") }
        tab("Journal"); press("Add observation"); see("Place and date")
        type("Place name (up to 200 characters)", "Lower crossing")
        type("Method, sampling locations and units", "Walked both banks, 200 m, one photo point")
        type("Findings, measurements and uncertainty", "Three new seeps above the crossing. Hemlock seedlings on the north bank, about 40, counted once.")
        picture("4-observation"); app.buttons["Save"].tap(); see("Lower crossing"); picture("5-journal")

        tab("My co-ops")
        if !app.buttons["Sign out"].waitForExistence(timeout: 3) {
            type("Username", username); type("Password", password, secure: true); app.typeText("\n")
        }
        see("Signed in as"); reveal(app.buttons.matching(NSPredicate(format: "label CONTAINS 'Cedar Brook Woods'")).firstMatch).tap()
        see("Your role: member"); reveal(text("side by side")); picture("3-workspace")

        press("Post an update to members"); choose("About", "Brookside corridor")
        let update = "Checked the lower crossing today \(UUID().uuidString.prefix(4))"
        type("Your update", update); press("Post to members")
        see("Post an update to members"); press("Submit a field journal draft")
        choose("Local field draft", "Lower crossing"); choose("Co-op parcel", "Lower woodlot")
        press("Submit observation for steward review"); see("The observation is saved in this co-op"); press("Done")
        reveal(text(update))
        reveal(text("Two hemlocks came down"))
        press("Open discussion · 1 reply"); see("hold gravel for the trout")
        type("Your reply", "Agreed, leaving them in place."); press("Send reply"); see("Reply saved for co-op members"); picture("6-discussion")
        app.navigationBars.buttons.firstMatch.tap(); see("Two hemlocks came down"); app.navigationBars.buttons.firstMatch.tap()
        for _ in 0..<3 { app.swipeDown(velocity: .fast) }
        press("Sign out"); see("Join your conservation community")
    }
    /// A button of the page that is on or off is a switch to the phone.
    private func view(_ name: String) -> XCUIElement { app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label == %@ AND elementType IN %@", name, [XCUIElement.ElementType.button.rawValue, XCUIElement.ElementType.switch.rawValue, XCUIElement.ElementType.toggle.rawValue])).firstMatch }
    /// FD1, FD3: the app opens on a landscape, with no sign-in, and its one button asks for a town.
    func testTheFrontDoor() throws {
        _ = try sample(); app.terminate(); app.launch(); see("One landscape, one living path", timeout: 60); Thread.sleep(forTimeInterval: 9); picture("200-front-door")
        // AN4: the same place on the flat map, and back
        view("Map").tap(); XCTAssertTrue(view("Streets").waitForExistence(timeout: 30)); Thread.sleep(forTimeInterval: 5); picture("205-map"); view("Photo").tap(); Thread.sleep(forTimeInterval: 4); picture("206-photo"); view("3D").tap(); Thread.sleep(forTimeInterval: 6)
        app.webViews.buttons.matching(NSPredicate(format: "label IN %@", ["Find my land", "Find another place"])).firstMatch.tap(); see("Where is your land?"); Thread.sleep(forTimeInterval: 1); picture("201-find"); XCTAssertTrue(app.textFields["Your town"].firstMatch.isHittable)
        // AN2: a town that cannot be drawn is no dead end. The map alone is there
        app.textFields["Your town"].firstMatch.tap(); app.typeText("honolulu"); app.webViews.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Honolulu")).firstMatch.tap(); see("Be the first in Honolulu", timeout: 60); Thread.sleep(forTimeInterval: 5); picture("207-no-drawing")
        app.webViews.buttons["Another town"].firstMatch.tap(); see("Where is your land?"); press("Back"); see("Be the first in Honolulu")
        bottom("Neighbors"); XCTAssertTrue(app.navigationBars["Neighbors"].waitForExistence(timeout: 10)); picture("203-neighbors"); bottom("Me"); picture("202-me"); reveal(text("Map of my land")); bottom("Landscape"); see("Be the first in Honolulu")
        relay("down"); defer { relay("normal") }
        app.terminate(); app.launch(); bottom("Landscape"); see("could not be loaded", timeout: 60); picture("204-no-signal"); tab("Journal"); see("Add observation")
        relay("normal"); bottom("Landscape"); press("Try again"); see("Be the first in Honolulu", timeout: 60)
    }
    func testSupport() { tab("My co-ops"); press("Support"); see("Your community"); picture("7-support") }

    // --- Awkward cases. These need scripts/mobile-fault-proxy.mjs and the sample details file. ---

    private func sample() throws -> [String: Any] {
        guard let path = environment["VERGE_SAMPLE"], let data = FileManager.default.contents(atPath: path),
              let details = try JSONSerialization.jsonObject(with: data) as? [String: Any] else { throw XCTSkip("Needs the sample details file.") }
        return details
    }
    private func who(_ name: String) throws -> [String: String] { try XCTUnwrap(sample()[name] as? [String: String]) }
    private func relay(_ mode: String) { _ = try? http("http://127.0.0.1:3199/\(mode)", body: Data()) }
    @discardableResult private func http(_ address: String, token: String? = nil, body: Data? = nil) throws -> [String: Any] {
        var request = URLRequest(url: try XCTUnwrap(URL(string: address)))
        request.setValue(environment["VERGE_ORIGIN"], forHTTPHeaderField: "Origin")
        if let token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if let body { request.httpMethod = "POST"; request.httpBody = body; request.setValue("application/json", forHTTPHeaderField: "Content-Type") }
        let done = expectation(description: address); var answer = Data()
        URLSession.shared.dataTask(with: request) { data, _, _ in answer = data ?? Data(); done.fulfill() }.resume()
        wait(for: [done], timeout: 20)
        return (try? JSONSerialization.jsonObject(with: answer) as? [String: Any]) ?? [:]
    }
    private func coop(_ name: String = "steward") throws -> [String: Any] {
        try http("\(environment["VERGE_ORIGIN"]!)/api/workspaces?id=\(sample()["coopId"]!)", token: who(name)["token"])
    }
    private func act(_ name: String, _ op: String, _ payload: [String: Any]) throws {
        let body: [String: Any] = ["id": try sample()["coopId"]!, "version": try coop(name)["version"]!, "op": op, "payload": payload, "requestId": UUID().uuidString.lowercased()]
        let answer = try http("\(environment["VERGE_ORIGIN"]!)/api/workspaces", token: who(name)["token"], body: JSONSerialization.data(withJSONObject: body))
        XCTAssertNil(answer["error"], "\(op): \(answer)")
    }
    private func copies(of text: String, in list: String) throws -> Int {
        let state = try XCTUnwrap(coop()["state"] as? [String: Any])
        return (state[list] as? [[String: Any]] ?? []).filter { $0["text"] as? String == text }.count
    }
    private func signIn(as name: String = "member") throws {
        let person = try who(name)
        tab("My co-ops")
        if app.buttons["Sign out"].waitForExistence(timeout: 3) { press("Sign out"); see("Join your conservation community") }
        for _ in 0..<3 { app.swipeDown(velocity: .fast) }
        type("Username", person["username"]!); type("Password", person["password"]!, secure: true); app.typeText("\n")
        see("Signed in as")
    }
    private func pull() { let top = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.3)); top.press(forDuration: 0.1, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.95))) }
    private func openCoop() { reveal(app.buttons.matching(NSPredicate(format: "label CONTAINS 'Cedar Brook Woods'")).firstMatch).tap(); see("Your role") }
    private func gone(_ part: String, timeout: TimeInterval = 20, file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertTrue(text(part).waitForNonExistence(timeout: timeout), "Still there: \(part)", file: file, line: line)
    }

    func testAnAccountFromStartToDeletion() throws {
        _ = try sample()
        let name = "phone_\(UUID().uuidString.prefix(8).lowercased())", first = UUID().uuidString, second = UUID().uuidString
        tab("My co-ops")
        if app.buttons["Sign out"].waitForExistence(timeout: 3) { press("Sign out"); see("Join your conservation community") }
        press("I’m new here")
        type("Username", name); type("Display name", "Phone test"); type("Password", "short", secure: true)
        press("Agree and create account"); see("Use a password of 12 to 128 characters"); picture("20-short-password")
        type("Password", first, secure: true); press("Agree and create account"); see("Save your recovery code"); picture("21-recovery-code")
        let label = text("Recovery code: ").label; let code = String(label.dropFirst("Recovery code: ".count))
        XCTAssertEqual(code.filter { $0 != " " }.count, 43, "The code on screen is not the code: \(code.unicodeScalars.map { $0.value })")
        press("Copy code"); see("Code copied")
        XCTAssertFalse(app.buttons["Continue to my co-ops"].isEnabled)
        let saved = app.switches["I have saved my recovery code"]; reveal(saved); (saved.switches.firstMatch.exists ? saved.switches.firstMatch : saved).tap()
        press("Continue to my co-ops"); see("Signed in as Phone test"); reveal(text("No co-ops to show")); picture("22-no-coops")
        for _ in 0..<3 { app.swipeDown(velocity: .fast) }
        press("Sign out"); see("Join your conservation community")
        type("Username", name); type("Password", "not-the-password-1", secure: true); app.typeText("\n"); see("Username or password is incorrect"); picture("23-wrong-password")
        for _ in 0..<3 { app.swipeDown(velocity: .fast) }
        press("I forgot my password")
        type("Saved recovery code", code); picture("26-recover")
        XCTAssertEqual(app.textFields["Saved recovery code"].value as? String, code, "The code box dropped what was typed")
        // iOS covers a new password box with its own "Use Strong Password?" card; a person closes it to choose their own.
        let new = app.secureTextFields["New password"]; reveal(new).tap()
        if app.buttons["GenerateStrongPasswordButton"].waitForExistence(timeout: 5) { app.buttons["Close"].firstMatch.tap(); new.tap() }
        new.typeText(second)
        // On a slow machine the card comes late and takes the typing; close it and type again.
        if (new.value as? String)?.count != second.count {
            if app.buttons["GenerateStrongPasswordButton"].waitForExistence(timeout: 5) { app.buttons["Close"].firstMatch.tap() }
            new.tap(); new.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: second.count) + second)
        }
        XCTAssertEqual((new.value as? String)?.count, second.count, "The password box dropped what was typed")
        app.typeText("\n")
        see("Save your recovery code"); XCTAssertTrue(text("Recovery code: ").isHittable, "The new code is off the screen"); picture("27-new-code"); XCTAssertNotEqual(text("Recovery code: ").label, label)
        let again = app.switches["I have saved my recovery code"]; reveal(again); (again.switches.firstMatch.exists ? again.switches.firstMatch : again).tap()
        press("Continue to my co-ops"); see("Signed in as Phone test")
        press("Delete account"); see("Permanently delete your account")
        type("Current password", first, secure: true); type("Type DELETE", "DELETE"); press("Permanently delete account"); see("incorrect"); picture("24-delete-refused")
        type("Current password", second, secure: true); press("Permanently delete account"); see("Your online account has been deleted", timeout: 30); picture("25-deleted")
    }
    /// The website's sign-in page belongs to the system, so it is read through whichever app shows it.
    private func onTheWebsite(_ button: String, terms: Bool = false, picture name: String) {
        let consent = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons["Continue"]
        if consent.waitForExistence(timeout: 10) { consent.tap() }
        let places = [app!, XCUIApplication(bundleIdentifier: "com.apple.SafariViewService")]
        var place: XCUIApplication?
        for _ in 0..<20 where place == nil { place = places.first { $0.buttons[button].waitForExistence(timeout: 1) } }
        guard let place else { return XCTFail("The website did not show: \(button)") }
        if terms {
            let agree = place.webViews.switches.firstMatch
            (agree.exists ? agree : place.webViews.checkBoxes.firstMatch).tap()
        }
        picture(name); place.buttons[button].tap()
    }
    func testSigningInWithApple() throws {
        guard environment["VERGE_SOCIAL"] != nil else { throw XCTSkip("Needs scripts/mobile-sign-in-demo.mjs.") }
        tab("My co-ops")
        if app.buttons["Sign out"].waitForExistence(timeout: 3) { press("Sign out"); see("Join your conservation community") }
        picture("70-sign-in")
        // Stopping leaves the form as it was.
        press("Continue with Google")
        let consent = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons["Cancel"]
        if consent.waitForExistence(timeout: 10) { consent.tap() }
        see("Join your conservation community"); XCTAssertTrue(app.buttons["Continue with Apple"].isEnabled)
        press("Continue with Apple"); onTheWebsite("Continue to the app", terms: true, picture: "71-website")
        see("Save your recovery code"); picture("72-recovery-code")
        let saved = app.switches["I have saved my recovery code"]; reveal(saved); (saved.switches.firstMatch.exists ? saved.switches.firstMatch : saved).tap()
        press("Continue to my co-ops"); see("Signed in as Wren"); reveal(text("No co-ops to show"))
        for _ in 0..<3 { app.swipeDown(velocity: .fast) }
        press("Sign out"); see("Join your conservation community")
        // Coming back: no terms, no new code.
        press("Continue with Apple"); onTheWebsite("Continue to the app", picture: "73-coming-back"); see("Signed in as Wren")
        press("Delete account"); see("Permanently delete your account"); reveal(app.buttons["Verify with Apple and delete account"])
        XCTAssertFalse(app.secureTextFields["Current password"].exists, "This account has no password")
        type("Type DELETE", "DELETE"); picture("74-delete"); press("Verify with Apple and delete account")
        onTheWebsite("Delete my account in the app", picture: "75-verify"); see("Your online account has been deleted", timeout: 30)
    }
    func testARefusedPostCanBeCorrected() throws {
        try signIn(); openCoop(); press("Post an update to members")
        type("Your update", "You are worthless"); press("Post to members"); see("Remove threats or personal attacks"); picture("30-refused")
        let field = app.textViews["Your update"].exists ? app.textViews["Your update"] : app.textFields["Your update"]
        XCTAssertTrue(field.isEnabled, "The person cannot correct a refused post")
        let kind = "Thank you all \(UUID().uuidString.prefix(4))"
        field.tap(); field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 40) + kind)
        press("Post to members"); reveal(text(kind)); XCTAssertEqual(try copies(of: kind, in: "updates"), 1)
    }
    func testALostReplyNeverPostsTwice() throws {
        try signIn(); openCoop(); press("Post an update to members")
        let update = "Bridge walked \(UUID().uuidString.prefix(4))"; type("Your update", update)
        relay("lose-reply"); press("Post to members"); see("Your change may have arrived"); picture("31-lost-reply")
        XCTAssertEqual(try copies(of: update, in: "updates"), 1)
        press("Retry the same update"); see("Post an update to members"); reveal(text(update))
        XCTAssertEqual(try copies(of: update, in: "updates"), 1)
    }
    func testWithNoConnection() throws {
        try signIn(); reveal(text("Cedar Brook Woods")); for _ in 0..<3 { app.swipeDown(velocity: .fast) }
        relay("down"); defer { relay("normal") }
        pull(); see("Check your connection and try again", timeout: 40); picture("32-offline-list")
        for _ in 0..<4 { app.swipeUp() }
        XCTAssertFalse(text("No co-ops to show").exists, "Offline must not read as having no co-ops"); picture("33-offline-list-below")
        tab("Journal"); press("Add observation"); type("Place name (up to 200 characters)", "Offline spot")
        type("Method, sampling locations and units", "Walked"); type("Findings, measurements and uncertainty", "Works without a connection")
        app.buttons["Save"].tap(); see("Offline spot")
        relay("normal"); tab("Home"); news(timeout: 60); tab("Discover"); relay("down"); pull(); see("Unable to load communities", timeout: 40); picture("34-offline-discover")
        relay("normal"); press("Try again"); gone("Unable to load communities")
    }
    func testBlockReportAndUnblock() throws {
        try signIn(); openCoop(); reveal(text("Two hemlocks came down")); press("Report update by Theo"); see("Report the update by Theo")
        type("Describe the concern", "Synthetic report from the device test"); press("Report update"); see("Your report was saved for the co-op stewards"); press("Done")
        press("Block a member"); press("Block Theo"); see("Block Theo in Cedar Brook Woods?"); picture("40-block"); press("Block member"); see("This member is blocked"); press("Done")
        for _ in 0..<6 { app.swipeDown(velocity: .fast) }
        for _ in 0..<12 where !text("Member safety").exists { XCTAssertFalse(text("Two hemlocks came down").exists, "A blocked member's update is still shown"); app.swipeUp(velocity: .slow) }
        press("Unblock Theo"); see("Unblock Theo in Cedar Brook Woods?"); press("Unblock member"); see("Your block has been removed"); press("Done")
        for _ in 0..<6 { app.swipeDown(velocity: .fast) }
        reveal(text("Two hemlocks came down"))
        press("Report a concern to the project operator"); see("Send a concern directly"); picture("41-operator-report")
    }
    func testAPhotoGoesToReview() throws {
        try signIn(); openCoop(); press("Prepare a photo or evidence file"); choose("Project", "Brookside corridor")
        press("Choose a photo")
        let shot = app.scrollViews.images.matching(NSPredicate(format: "label CONTAINS 'Photo'")).firstMatch
        XCTAssertTrue(shot.waitForExistence(timeout: 30)); shot.tap()
        reveal(text("Prepared photo preview")); picture("50-photo")
        reveal(text("Still needed: title, method, period covered, notes")); reveal(app.buttons["Save to private queue"]); picture("51-missing-details"); XCTAssertFalse(app.buttons["Save to private queue"].isEnabled)
        for _ in 0..<8 where !text("Destination").isHittable { app.swipeDown(velocity: .fast) }
        type("Title", "Crossing photo"); type("Method", "Phone photo"); type("Period covered", "December 2026"); type("Notes for the steward", "Synthetic")
        press("Save to private queue"); picture("52-after-save")
        see("Review before sending")
        press("Send evidence for review"); see("Submitted for steward review", timeout: 40); picture("53-sent")
        let state = try XCTUnwrap(coop()["state"] as? [String: Any])
        XCTAssertEqual((state["evidence"] as? [[String: Any]] ?? []).filter { $0["title"] as? String == "Crossing photo" }.count, 1)
    }
    func testFindHideAndShowACoop() throws {
        tab("Discover"); let search = app.searchFields.firstMatch
        XCTAssertTrue(search.waitForExistence(timeout: 10), "The search is there without pulling the list down"); search.tap(); search.typeText("Mill Pond"); see("Mill Pond Stewards"); gone("North Ridge Commons"); picture("60-search")
        search.buttons.firstMatch.tap(); search.typeText("zzzz"); see("No matching public co-ops"); picture("61-no-match")
        search.buttons.firstMatch.tap(); search.typeText("Mill Pond"); gone("North Ridge Commons"); reveal(text("Mill Pond Stewards")).tap(); see("A small group looking after the pond")
        press("Hide this co-op on this device"); app.buttons["Hide co-op"].firstMatch.tap(); see("The loaded co-ops are hidden"); picture("62-hidden")
        press("Hidden co-ops on this device"); see("Mill Pond Stewards"); picture("63-hidden-list")
        app.buttons.matching(NSPredicate(format: "label CONTAINS[c] 'show'")).firstMatch.tap(); app.navigationBars.buttons.firstMatch.tap(); see("Mill Pond Stewards")
    }
    func testEditingANote() throws {
        tab("Journal"); press("Add observation"); app.buttons["Save"].tap(); picture("70-empty-note"); XCTAssertTrue(text("Still needed: the place name").isHittable, "The reason a note was not saved must be on screen")
        XCTAssertTrue(app.navigationBars["Field observation"].exists)
        let place = "Note \(UUID().uuidString.prefix(4))"
        type("Place name (up to 200 characters)", place); type("Method, sampling locations and units", "Walked"); type("Findings, measurements and uncertainty", "First")
        app.buttons["Save"].tap(); see(place)
        reveal(text(place)).tap(); type("Findings, measurements and uncertainty", " and more")
        app.buttons["Cancel"].tap(); see("have not been saved"); picture("71-cancel-with-changes")
        app.buttons["Leave without saving"].firstMatch.tap(); see(place); XCTAssertFalse(text("First and more").exists)
    }
    func testLosingAccess() throws {
        try signIn(); openCoop()
        let rowan = try XCTUnwrap(((coop()["state"] as? [String: Any])?["members"] as? [[String: Any]])?.first { $0["name"] as? String == "Rowan" }?["id"] as? String)
        try act("steward", "member_status", ["id": rowan, "status": "removed"]); defer { try? act("steward", "member_status", ["id": rowan, "status": "active"]) }
        press("Post an update to members"); type("Your update", "After removal"); press("Post to members"); Thread.sleep(forTimeInterval: 3); picture("80-removed-post")
        XCTAssertEqual(try copies(of: "After removal", in: "updates"), 0)
        app.buttons["Close"].firstMatch.tap(); press("Refresh workspace"); see("Your membership is"); picture("81-removed")
        XCTAssertFalse(text("Post an update to members").exists)
    }
    func testAsASteward() throws {
        try signIn(as: "reviewer"); openCoop(); see("Your role: steward"); reveal(text("Members’ land you review")); picture("90-steward")
    }
    /// Home: thanks, an answer to an event, a post with a photo, and taking it back.
    func testHomeFromThanksToAPost() throws {
        try signIn(); tab("Home"); see("Share something you saw"); picture("120-home")
        press("I’m going"); see("1 going")
        reveal(text("Two hemlocks came down")); press("Say thanks"); see("Take back thanks"); picture("121-thanked")
        press(app.buttons["2 replies"].exists ? "2 replies" : "1 reply"); see("hold gravel for the trout"); app.navigationBars.buttons.firstMatch.tap(); news()
        for _ in 0..<6 { app.swipeDown(velocity: .fast) }
        press("Share something you saw")
        let words = "A vernal pool \(UUID().uuidString.prefix(4))"
        type("Your post", words); press("Add a photo")
        let shot = app.scrollViews.images.matching(NSPredicate(format: "label CONTAINS 'Photo'")).firstMatch
        XCTAssertTrue(shot.waitForExistence(timeout: 30)); shot.tap()
        reveal(text("The photo you chose")); picture("122-compose")
        app.navigationBars.buttons["Post"].tap()
        news(timeout: 40); reveal(text(words)); see("Photo with this post"); Thread.sleep(forTimeInterval: 2); picture("123-posted")
        let posts = (try XCTUnwrap(coop()["state"] as? [String: Any])["updates"] as? [[String: Any]] ?? []).filter { $0["text"] as? String == words }
        XCTAssertEqual(posts.count, 1); XCTAssertNotNil(posts.first?["photo"])
        reveal(app.buttons["Options for your post"].firstMatch).tap(); app.buttons["Remove my post"].firstMatch.tap()
        XCTAssertTrue(app.buttons["Remove my post"].firstMatch.waitForExistence(timeout: 10)); app.buttons["Remove my post"].firstMatch.tap()
        gone(words); XCTAssertEqual(try copies(of: words, in: "updates"), 0)
    }
    func testAPostFromHomeIsNeverSentTwice() throws {
        try signIn(); tab("Home"); press("Share something you saw")
        let words = "Snow on the bridge \(UUID().uuidString.prefix(4))"
        type("Your post", words); relay("lose-reply"); app.navigationBars.buttons["Post"].tap()
        see("this may already be posted", timeout: 40); picture("124-no-answer"); XCTAssertEqual(try copies(of: words, in: "updates"), 1)
        app.navigationBars.buttons["Try again"].tap(); news(); reveal(text(words)); XCTAssertEqual(try copies(of: words, in: "updates"), 1)
    }
    private func spot(_ x: CGFloat, _ y: CGFloat) -> XCUICoordinate { app.otherElements["land-map"].firstMatch.coordinate(withNormalizedOffset: CGVector(dx: x, dy: y)) }
    private func lands() throws -> [[String: Any]] { try http("\(environment["VERGE_ORIGIN"]!)/api/map", token: who("member")["token"])["land"] as? [[String: Any]] ?? [] }
    /// The land map: what is on it, drawing by tapping, and walking the edge with a simulated position.
    func testTheLandMap() throws {
        try signIn(); tab("Map"); see("Map pictures load from OpenFreeMap"); picture("130-map-ask"); press("Show the map")
        see("Draw my land"); Thread.sleep(forTimeInterval: 6); picture("131-map")
        spot(0.4, 0.5).tap(); see("Lower woodlot", timeout: 5); picture("132-picked")
        app.buttons["On the map"].tap(); see("Lower woodlot"); see("shown with their agreement"); picture("133-list"); app.buttons.matching(NSPredicate(format: "label CONTAINS 'Lower woodlot'")).firstMatch.tap(); see("Yours.")
        press("Aerial photo"); Thread.sleep(forTimeInterval: 5); picture("134-photo"); press("Street map")
        press("Draw my land"); let before = try lands().count
        for (x, y) in [(0.3, 0.12), (0.6, 0.12), (0.6, 0.26), (0.3, 0.26)] as [(CGFloat, CGFloat)] { spot(x, y).tap(); Thread.sleep(forTimeInterval: 1) }
        see("4 corners, about"); picture("135-drawn")
        spot(0.6, 0.26).tap(); see("Tap its new place"); spot(0.66, 0.3).tap(); see("4 corners, about")
        let name = "Tapped \(UUID().uuidString.prefix(4))"
        press("Use this outline"); type("What do you call it?", name); press("Mostly woods"); if text("a co-op, your").exists { choose("Which co-op?", "Cedar Brook Woods") }; picture("136-form")
        XCTAssertFalse(app.buttons["Save my land"].isEnabled, "Nothing is saved until the person confirms it is theirs")
        app.swipeUp(); app.switches.firstMatch.switches.firstMatch.tap()
        relay("lose-reply"); press("Save my land"); see("may already be saved", timeout: 40); picture("137-no-answer"); press("Try again")
        see("Your land is saved.", timeout: 30); Thread.sleep(forTimeInterval: 2); picture("138-saved")
        XCTAssertEqual(try lands().filter { $0["name"] as? String == name }.count, 1, "Saved once"); XCTAssertEqual(try lands().count, before + 1)
        // Walk a small field.
        func stand(_ x: Double, _ y: Double) { XCUIDevice.shared.location = XCUILocation(location: CLLocation(coordinate: CLLocationCoordinate2D(latitude: 44.41 + y / 111_195, longitude: -73.2 + x / 79_400), altitude: 100, horizontalAccuracy: 5, verticalAccuracy: 5, timestamp: Date())) }
        stand(0, 0); press("Walk the edge")
        let allow = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons["Allow While Using App"]
        if allow.waitForExistence(timeout: 10) { allow.tap() }
        for (x, y) in [(0, 0), (20, 0), (40, 0), (60, 0), (60, 20), (60, 40), (40, 40), (20, 40), (0, 40), (0, 20), (0, 4)] as [(Double, Double)] { stand(x, y); Thread.sleep(forTimeInterval: 2.5) }
        see("m walked"); tab("Journal"); Thread.sleep(forTimeInterval: 2); tab("Map"); see("m walked"); picture("139-walk"); press("I’m back at the start"); see("corners, about"); picture("140-walked"); press("Cancel")
        XCTAssertFalse(text("Your position is used only").exists, "The position stops with the walk")
        tab("My co-ops"); press("Support"); see("Your community"); press("Done")
    }
    private func marks() throws -> [[String: Any]] { try http("\(environment["VERGE_ORIGIN"]!)/api/marks", token: who("member")["token"])["marks"] as? [[String: Any]] ?? [] }
    private func stand(_ x: Double, _ y: Double) { XCUIDevice.shared.location = XCUILocation(location: CLLocation(coordinate: CLLocationCoordinate2D(latitude: 44.401 + y / 111_195, longitude: -73.199 + x / 79_400), altitude: 100, horizontalAccuracy: 5, verticalAccuracy: 5, timestamp: Date())) }
    private func markA(_ kind: String) { press("Mark…"); let choice = app.buttons[kind].firstMatch; XCTAssertTrue(choice.waitForExistence(timeout: 10)); choice.tap() }
    private func allowPosition() { let allow = XCUIApplication(bundleIdentifier: "com.apple.springboard").buttons["Allow While Using App"]; if allow.waitForExistence(timeout: 8) { allow.tap() } }
    /// Slope and water are read once, after a press that says who is asked, and then draw with no signal.
    func testZSlopeAndWater() throws {
        try signIn(); tab("Map"); if app.buttons["Show the map"].waitForExistence(timeout: 5) { press("Show the map") }
        see("Draw my land"); Thread.sleep(forTimeInterval: 5)
        press("Slope and water"); see("Your name and outline are not sent"); picture("170-ask"); app.alerts.buttons["Read the ground"].tap()
        see("Average slope", timeout: 40); Thread.sleep(forTimeInterval: 3); picture("171-ground"); press("Hide slope and water"); gone("Average slope")
        relay("down"); app.terminate(); app.launch(); tab("Map"); see("Draw my land", timeout: 40); Thread.sleep(forTimeInterval: 3); press("Slope and water"); see("Average slope", timeout: 20); Thread.sleep(forTimeInterval: 2); picture("172-no-signal")
        app.buttons["On the map"].tap(); reveal(text("not a survey")); picture("173-list"); press("Done"); relay("normal")
    }
    /// The field kit: a saved map area, then a tree marked with no signal by standing next to it, kept through a restart, and sent once.
    func testTreeMarkedWithNoSignal() throws {
        try signIn(); tab("Map"); if app.buttons["Show the map"].waitForExistence(timeout: 5) { press("Show the map") }
        see("Draw my land"); Thread.sleep(forTimeInterval: 6)
        press("Save this area"); see("Saving the map for no signal"); picture("150-saving"); gone("Saving the map for no signal", timeout: 120)
        app.buttons["On the map"].tap(); reveal(text("Around ")); picture("151-saved-area"); press("Done")
        relay("down"); stand(10, 10); let name = "Maple \(UUID().uuidString.prefix(4))"
        markA("Tree"); see("stand by it and use your position"); press("Use my position"); allowPosition(); see("Tap again to move it.", timeout: 30); press("Next")
        type("Name (optional)", name); type("Kind of tree (optional)", "Sugar maple"); type("Trunk width in cm, at chest height (optional)", "81.3"); picture("152-tree"); press("Save my mark")
        see("Saved on this phone", timeout: 40); see("Send 1 change", timeout: 60); picture("153-waiting")
        app.terminate(); app.launch(); tab("Map"); see("Send 1 change", timeout: 60); picture("154-no-signal"); app.buttons["On the map"].tap(); see(name); press("Done")
        press("Send 1 change"); see("Your marks are safe on this phone", timeout: 60)
        relay("normal"); XCTAssertFalse(try marks().contains { $0["name"] as? String == name }, "Nothing left the phone")
        relay("lose-reply"); press("Send 1 change"); see("Your marks are safe on this phone", timeout: 60); press("Send 1 change"); gone("Send 1 change", timeout: 60); picture("155-sent")
        let sent = try marks().filter { $0["name"] as? String == name }; XCTAssertEqual(sent.count, 1); XCTAssertEqual(sent.first?["trunkCm"] as? Double, 81.3)
        // A wall, walked.
        stand(0, 0); if app.buttons["Done"].firstMatch.exists { press("Done") }; markA("Line"); press("Walk it instead"); allowPosition()
        for (x, y) in [(0, 0), (20, 0), (40, 5), (60, 10)] as [(Double, Double)] { stand(x, y); Thread.sleep(forTimeInterval: 2.5) }
        press("I’m at the end"); see("feet"); picture("156-line"); press("Next"); type("Name (optional)", "Old wall"); press("Save my mark")
        for _ in 0..<30 where try !marks().contains(where: { $0["name"] as? String == "Old wall" }) { Thread.sleep(forTimeInterval: 1) }
        XCTAssertTrue(try marks().contains { $0["name"] as? String == "Old wall" })
    }
    /// Joining a co-op and inviting a neighbor, without the website.
    func testJoinAndInviteInTheApp() throws {
        try signIn(); tab("Discover"); reveal(text("North Ridge Commons")).tap(); picture("125-join")
        press("Ask to join"); see("Request sent. A steward will answer."); tab("Home"); see("You asked to join North Ridge Commons")
        press("Invite a neighbor"); see("What you send"); see("a steward approves each request"); picture("126-invite")
    }
    /// A newcomer with no account, no co-op and no signal still has something real to do.
    func testThingsToDoAlone() throws {
        _ = try sample(); tab("Discover"); see("on your land"); relay("down"); defer { relay("normal") }
        press("More things to do"); picture("100-things-to-do"); choose("Season where you are", "Spring")
        reveal(text("Listen for ten minutes at dawn")).tap(); see("What to do"); picture("101-activity")
        press("Start a note"); type("Place name (up to 200 characters)", "Back step")
        XCTAssertTrue((app.textViews["Method, sampling locations and units"].exists ? app.textViews["Method, sampling locations and units"] : app.textFields["Method, sampling locations and units"]).value as? String ?? "" != "", "The method is filled in")
        type("Findings, measurements and uncertainty", "Four songs, one of them a robin"); app.buttons["Save"].tap()
        reveal(text("Saved in your Journal")); picture("102-saved"); tab("Journal"); see("Back step")
    }
    /// A co-op that has just started says so, and helps with the first post.
    func testAQuietCoop() throws {
        tab("Discover")
        reveal(text("New Meadow Neighbors")); XCTAssertTrue(text("just getting started").exists); reveal(text("New Meadow Neighbors")).tap()
        reveal(text("1 neighbor so far")); XCTAssertTrue(text("Just getting started").exists); XCTAssertFalse(text("No public projects").exists); picture("110-quiet-coop")
        try signIn(as: "steward"); reveal(app.buttons.matching(NSPredicate(format: "label CONTAINS 'New Meadow Neighbors'")).firstMatch).tap(); see("Your role")
        press("Write the first post"); see("Share with co-op members"); picture("111-first-post"); press("Post to members"); reveal(text("Hello neighbors")); picture("112-posted")
    }

    private func follow(_ path: String) { app.open(URL(string: environment["VERGE_ORIGIN"]! + path)!) }
    /// AL1: a co-op's short link and its page open that co-op here, and a link that no longer works says so.
    func testZALinkOpensTheCoop() throws {
        let coopID = try XCTUnwrap(sample()["coopId"] as? String)
        follow("/v/cedar-brook"); see("You are invited to Cedar Brook Woods", timeout: 60); picture("180-link"); press("Add my land"); see("Tap your land", timeout: 30); Thread.sleep(forTimeInterval: 5); picture("180-tap") // SN1
        press("About"); see("See its page on the website", timeout: 30); press("Sign in or create an account"); see("Join your conservation community")
        follow("/network/?coop=\(coopID)"); see("Cedar Brook valley (sample)", timeout: 30); press("Done")
        follow("/v/no-such-place"); see("public page is not available", timeout: 30); picture("181-gone"); press("Done")
    }
    /// A button in the landscape page's own panel, which moves by itself and not with the page.
    private func inPanel(_ label: String, file: StaticString = #filePath, line: UInt = #line) {
        // The Landscape tab keeps its own map behind a sheet, with the same buttons: the last one is in front
        let all = app.webViews.buttons.matching(NSPredicate(format: "label == %@", label))
        XCTAssertTrue(all.firstMatch.waitForExistence(timeout: 30), "Missing in the panel: \(label)", file: file, line: line)
        let button = all.element(boundBy: all.count - 1)
        for _ in 0..<8 where button.frame.midY > app.frame.height * 0.9 || !button.isHittable { app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.84)).press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7))) }
        button.tap()
    }
    /// OD1 to OD4 (docs/OPEN_DOOR.md): a stranger looks around, stands on their land, and joins with no land at all.
    func testZNewPerson() throws {
        if app.navigationBars.buttons["Back"].exists { app.navigationBars.buttons["Back"].tap() }
        tab("My co-ops"); if app.buttons["Sign out"].waitForExistence(timeout: 3) { press("Sign out"); see("Join your conservation community") }
        tab("Home"); see("Happening now", timeout: 30); reveal(text("Bank planting morning")); picture("210-happening")
        app.buttons.matching(NSPredicate(format: "label CONTAINS 'Bank planting morning'")).firstMatch.tap(); see("Cedar Brook valley (sample)", timeout: 30); picture("211-from-the-feed"); press("Done")
        follow("/v/cedar-brook"); see("You are invited to Cedar Brook Woods", timeout: 60)
        Thread.sleep(forTimeInterval: 8); inPanel("I am on my land now"); allowPosition(); see("Is your land here?", timeout: 45); Thread.sleep(forTimeInterval: 4); picture("212-where-i-am")
        inPanel("Whole landscape"); inPanel("No land here? Join in anyway"); see("You do not need land to help"); picture("213-no-land"); inPanel("Sign in or create an account")
        see("Join your conservation community"); press("I’m new here"); picture("214-new-here")
        type("Username", "phone_\(UUID().uuidString.prefix(8).lowercased())"); type("Display name", "Kay"); type("Password", UUID().uuidString, secure: true)
        press("Agree and create account"); see("Save your recovery code", timeout: 30)
        let saved = app.switches["I have saved my recovery code"]; reveal(saved); (saved.switches.firstMatch.exists ? saved.switches.firstMatch : saved).tap(); press("Continue to my co-ops")
        // straight back to what they were about to do
        see("You do not need land to help", timeout: 60); let name = app.webViews.textFields.firstMatch; XCTAssertTrue(name.waitForExistence(timeout: 20)); name.tap(); name.typeText("Kay\n")
        see("Your request is with a steward", timeout: 30); picture("215-asked"); press("Close"); tab("Home"); see("You asked to join Cedar Brook Woods", timeout: 30); see("Happening now"); picture("216-waiting")
    }
    /// NT1 to NT5: off at first; tells one new post once, never its words; opens it; and goes with the sign-in.
    func testZToldWhatIsNew() throws {
        app.terminate(); app.launchEnvironment["VERGE_NEWS_ON_LEAVE"] = "1"; app.launch()
        try signIn(); tab("Home"); news()
        let toggle = reveal(app.switches["Tell me what’s new"].firstMatch); XCTAssertEqual(toggle.value as? String, "0", "Off until asked for")
        toggle.switches.firstMatch.tap()
        let phone = XCUIApplication(bundleIdentifier: "com.apple.springboard"), allow = phone.buttons["Allow"]
        if allow.waitForExistence(timeout: 10) { allow.tap() }
        Thread.sleep(forTimeInterval: 1); XCTAssertEqual(toggle.value as? String, "1"); picture("182-news-on")
        let words = "Otter tracks \(UUID().uuidString.prefix(4))"
        let project = try XCTUnwrap(((try XCTUnwrap(coop()["state"] as? [String: Any]))["projects"] as? [[String: Any]])?.first?["id"] as? String)
        try act("steward", "post_update", ["projectId": project, "text": words, "visibility": "members"])
        XCUIDevice.shared.press(.home)
        let told = phone.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS ' posted' AND label CONTAINS 'Cedar Brook Woods'")).firstMatch
        XCTAssertTrue(told.waitForExistence(timeout: 20)); XCTAssertFalse(told.label.contains(words), "Never the words of a post"); picture("183-news"); told.tap()
        see(words, timeout: 30); picture("184-opened"); press("Done")
        XCUIDevice.shared.press(.home); XCTAssertFalse(told.waitForExistence(timeout: 6), "Told once"); app.activate()
        tab("My co-ops"); press("Sign out"); see("Join your conservation community")
        try signIn(); tab("Home"); news(); XCTAssertEqual(reveal(app.switches["Tell me what’s new"].firstMatch).value as? String, "0", "It goes with the sign-in")
    }
    /// The picture of the co-op's progress, and the sides the corridor runs on past, each leading to an invitation.
    func testZShareProgressAndAskNextDoor() throws {
        try signIn(); tab("Home"); news(); press("Share our progress"); see("Share this picture", timeout: 30); picture("185-progress")
        press("Share this picture"); Thread.sleep(forTimeInterval: 3); picture("186-share"); app.terminate(); app.launch()
        tab("Map"); if app.buttons["Show the map"].waitForExistence(timeout: 5) { press("Show the map") }
        see("Draw my land"); app.buttons["On the map"].tap(); see("Lower woodlot"); app.buttons.matching(NSPredicate(format: "label CONTAINS 'Lower woodlot'")).firstMatch.tap()
        see("past the north, east and west sides of your land"); Thread.sleep(forTimeInterval: 3); picture("187-sides")
        press("Invite that neighbor"); see("Bring in a neighbor"); XCTAssertFalse(text("north side").exists); picture("188-ask")
    }
    /// Pick your part (docs/PICK_YOUR_PART.md): signed out, then signed in, added, seen on the server, taken back.
    func testZPickYourPart() throws {
        func part() throws -> [String: Any]? {
            let answer = try http("\(environment["VERGE_ORIGIN"]!)/api/valley?coop=\(sample()["coopId"]!)", token: who("member")["token"])
            return ((answer["mine"] as? [[String: Any]])?.first { $0["name"] as? String == "Lower woodlot" })?["part"] as? [String: Any]
        }
        func tap(_ label: String) { let it = app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label == %@", label)).firstMatch; XCTAssertTrue(it.waitForExistence(timeout: 40), label); for _ in 0..<6 where !it.isHittable { app.webViews.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.9)).press(forDuration: 0.05, thenDragTo: app.webViews.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.62))) }; it.tap() }
        try signIn(); tab("Home"); news(); reveal(text("Find your part of the path")); picture("190-valley-card"); press("See the landscape")
        see("One landscape, one living path", timeout: 60); Thread.sleep(forTimeInterval: 9); picture("191-valley")
        tap("Open Lower woodlot"); see("The path runs through your land", timeout: 30); Thread.sleep(forTimeInterval: 5); picture("192-your-land")
        tap("Smallest part that joins up"); see("still carries the path across your land"); Thread.sleep(forTimeInterval: 1); picture("193-smallest")
        tap("All of it"); see("every piece of the path"); Thread.sleep(forTimeInterval: 1); picture("194-all")
        let years = app.webViews.sliders.firstMatch; XCTAssertTrue(years.waitForExistence(timeout: 10))
        for _ in 0..<6 where years.frame.midY > app.frame.height * 0.8 { app.webViews.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.03, dy: 0.86)).press(forDuration: 0.05, thenDragTo: app.webViews.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.03, dy: 0.66))) }
        years.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: 0.5)).press(forDuration: 0.2, thenDragTo: years.coordinate(withNormalizedOffset: CGVector(dx: 0.6, dy: 0.5))); Thread.sleep(forTimeInterval: 2); picture("189-years-on")
        tap("Add my part"); see("You joined the path", timeout: 30); Thread.sleep(forTimeInterval: 5); picture("195-added")
        XCTAssertNotNil(try part()); tap("Ask that neighbor"); see("Bring in a neighbor"); picture("196-ask"); press("Done")
        press("Close"); reveal(text("Your part is on the map")); picture("197-home")
        // SN3: a steward hears who added a part
        try signIn(as: "steward"); tab("Home"); news(); reveal(app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'added a part'")).firstMatch); picture("199-grew")
        try signIn(); tab("Home"); reveal(text("Your part is on the map")); press("See my part")
        tap("See my part of Lower woodlot"); tap("Take it back"); see("Your part is taken back", timeout: 30); XCTAssertNil(try part()); press("Close")
        // Signed out: look first, sign in when there is something to add
        tab("My co-ops"); press("Sign out"); see("Join your conservation community"); tab("Discover"); see("Find my land"); Thread.sleep(forTimeInterval: 5) // the list has arrived, so it is not scrolled past
        XCTAssertFalse(app.buttons["Look at the co-ops"].exists, "The page underneath is still read out")
        reveal(app.collectionViews.buttons.matching(NSPredicate(format: "label CONTAINS 'Cedar Brook valley (sample), Neighbors'")).firstMatch).tap()
        see("See the landscape"); press("See the landscape"); see("Live here? Tap your land", timeout: 60); XCTAssertFalse(text("Lower woodlot").exists)
        Thread.sleep(forTimeInterval: 8); app.webViews.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.28)).tap(); see("Is your land here?"); Thread.sleep(forTimeInterval: 4); picture("198-place"); press("Close")
    }
}
