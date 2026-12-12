import XCTest

final class KeyScriptTests: XCTestCase {
    func testEnableFullKeyboardAccess() throws {
        let settings = XCUIApplication(bundleIdentifier: "com.apple.Preferences")
        settings.terminate()
        settings.launch()
        try open(settings, "Accessibility")
        try open(settings, "Keyboards")
        try open(settings, "Full Keyboard Access")
        let toggle = settings.switches.firstMatch
        XCTAssertTrue(toggle.waitForExistence(timeout: 10), "no Full Keyboard Access switch")
        if (toggle.value as? String) != "1" {
            toggle.switches.firstMatch.exists ? toggle.switches.firstMatch.tap() : toggle.tap()
        }
        let on = expectation(for: NSPredicate(format: "value == '1'"), evaluatedWith: toggle)
        XCTAssertEqual(XCTWaiter.wait(for: [on], timeout: 10), .completed, "Full Keyboard Access did not turn on")
        settings.terminate()
    }

    private func open(_ app: XCUIApplication, _ prefix: String) throws {
        let cell = app.cells.containing(NSPredicate(format: "label BEGINSWITH %@", prefix)).firstMatch
        for _ in 0..<6 where !cell.isHittable {
            app.swipeUp()
        }
        XCTAssertTrue(cell.waitForExistence(timeout: 10), "no \(prefix) row in Settings")
        cell.tap()
    }
}
