import XCTest

final class KeyScriptTests: XCTestCase {
    private static let keys: [String: String] = [
        "tab": XCUIKeyboardKey.tab.rawValue,
        "space": XCUIKeyboardKey.space.rawValue,
        "return": XCUIKeyboardKey.return.rawValue,
        "escape": XCUIKeyboardKey.escape.rawValue,
        "up": XCUIKeyboardKey.upArrow.rawValue,
        "down": XCUIKeyboardKey.downArrow.rawValue,
        "left": XCUIKeyboardKey.leftArrow.rawValue,
        "right": XCUIKeyboardKey.rightArrow.rawValue,
    ]

    private static let modifiers: [String: XCUIElement.KeyModifierFlags] = [
        "shift": .shift,
        "ctrl": .control,
        "alt": .option,
        "cmd": .command,
    ]

    func testPlayScript() throws {
        let env = ProcessInfo.processInfo.environment
        let bundle = env["SIM_KEYS_BUNDLE"] ?? "com.soirely.app"
        let script = try XCTUnwrap(env["SIM_KEYS_SCRIPT"], "SIM_KEYS_SCRIPT is empty")
        let out = env["SIM_KEYS_OUT"].map { URL(fileURLWithPath: $0, isDirectory: true) }
        let pause = Double(env["SIM_KEYS_PAUSE"] ?? "") ?? 0.6

        let app = XCUIApplication(bundleIdentifier: bundle)
        if app.state != .runningForeground {
            app.activate()
        }
        if let out {
            try FileManager.default.createDirectory(at: out, withIntermediateDirectories: true)
            try shoot(out, 0, "start")
        }

        let chords = script.split(whereSeparator: { $0 == "," || $0.isWhitespace }).map(String.init)
        for (index, chord) in chords.enumerated() {
            let parts = chord.lowercased().split(separator: "+").map(String.init)
            let key = try XCTUnwrap(Self.keys[parts.last ?? ""], "unknown key in \(chord)")
            var flags: XCUIElement.KeyModifierFlags = []
            for name in parts.dropLast() {
                flags.insert(try XCTUnwrap(Self.modifiers[name], "unknown modifier in \(chord)"))
            }
            app.typeKey(key, modifierFlags: flags)
            Thread.sleep(forTimeInterval: pause)
            if let out {
                try shoot(out, index + 1, chord)
            }
        }
    }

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

    private func shoot(_ out: URL, _ index: Int, _ chord: String) throws {
        let name = String(format: "%02d-%@.png", index, chord.replacingOccurrences(of: "+", with: "_"))
        try XCUIScreen.main.screenshot().pngRepresentation.write(to: out.appendingPathComponent(name))
    }
}
