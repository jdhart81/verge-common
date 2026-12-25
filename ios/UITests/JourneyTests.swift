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
        reveal(text("(sample)"))
        for _ in 0..<4 { app.swipeDown(velocity: .fast) }
    }
    private func picture(_ name: String) {
        Thread.sleep(forTimeInterval: 0.7)
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name; attachment.lifetime = .keepAlways; add(attachment)
    }
    private func text(_ part: String) -> XCUIElement { app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", part)).firstMatch }
    private func see(_ part: String, timeout: TimeInterval = 20, file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertTrue(text(part).waitForExistence(timeout: timeout), "Missing: \(part)", file: file, line: line)
    }
    @discardableResult private func reveal(_ element: XCUIElement, file: StaticString = #filePath, line: UInt = #line) -> XCUIElement {
        for _ in 0..<25 where !(element.exists && element.isHittable) { app.swipeUp(velocity: .slow) }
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
        reveal(element).tap(); element.typeText(value)
    }
    private func choose(_ picker: String, _ option: String) {
        let menu = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", picker)).firstMatch
        reveal(menu).tap()
        let choice = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", option)).firstMatch
        XCTAssertTrue(choice.waitForExistence(timeout: 10)); choice.tap()
    }
    private func tab(_ name: String) {
        let bar = app.tabBars.buttons[name]
        (bar.exists ? bar : app.buttons.matching(NSPredicate(format: "label == %@", name)).firstMatch).tap()
    }

    func testDiscoverAndReport() {
        see("Map your land"); picture("1-discover")
        reveal(text("Cedar Brook Woods")).tap(); see("Neighbors along the brook"); picture("2-coop")
        press("Report this co-op"); see("Send a concern directly")
        type("Describe what happened and where", "Synthetic concern from the device journey test.")
        press("Send report to project operator"); see("The project operator received your report"); press("Done")
        tab("Support"); press("Report receipts"); press("Check report status"); see("Received by the project operator")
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
        see("Your role: member"); reveal(text("Two of them sit side by side")); picture("3-workspace")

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
        app.navigationBars.buttons.firstMatch.tap(); see("Member updates"); app.navigationBars.buttons.firstMatch.tap()
        for _ in 0..<3 { app.swipeDown(velocity: .fast) }
        press("Sign out"); see("Join your conservation community")
    }
    func testSupport() { tab("Support"); see("Your community"); picture("7-support") }
}
