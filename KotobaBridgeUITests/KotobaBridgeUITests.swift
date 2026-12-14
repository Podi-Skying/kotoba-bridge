import XCTest

/// Smoke test: the app starts, shows home, and the learn flow reaches the
/// matching game and the test. Runs with an in-memory store.
final class KotobaBridgeUITests: XCTestCase {
    override func setUp() {
        continueAfterFailure = false
    }

    private func launch(_ extra: [String] = []) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-uiTesting"] + extra
        app.launch()
        return app
    }

    func testHomeShowsCoreControls() {
        let app = launch()
        XCTAssertTrue(app.buttons["home.learn"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["home.dueCount"].exists)
        XCTAssertEqual(app.staticTexts["home.dueCount"].label, "0")
        XCTAssertTrue(app.buttons["home.wordList"].exists)
    }

    func testLearnFlowReachesMatchingAndTest() {
        let app = launch()
        app.buttons["home.learn"].tap()
        let next = app.buttons["learn.next"]
        for _ in 0..<5 {
            XCTAssertTrue(next.waitForExistence(timeout: 5))
            next.tap()
        }
        XCTAssertTrue(app.staticTexts["matching.title"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["tile.chinese.L05-W01"].exists)
        // Solve the matching game: the first five words.
        for n in 1...5 {
            let id = String(format: "L05-W%02d", n)
            app.buttons["tile.chinese.\(id)"].tap()
            app.buttons["tile.japanese.\(id)"].tap()
        }
        let done = app.buttons["matching.done"]
        XCTAssertTrue(done.waitForExistence(timeout: 5))
        done.tap()
        let option = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'option.'")).firstMatch
        XCTAssertTrue(option.waitForExistence(timeout: 5))
        XCTAssertEqual(app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'option.'")).count, 4)
        option.tap()
        XCTAssertTrue(app.buttons["test.next"].waitForExistence(timeout: 5))
    }

    func testWordListOpens() {
        let app = launch()
        app.buttons["home.wordList"].tap()
        XCTAssertTrue(app.navigationBars["単語リスト"].waitForExistence(timeout: 5))
    }
}

/// Saves screenshots for docs when SCREENSHOT_DIR is set
/// (run with TEST_RUNNER_SCREENSHOT_DIR=... xcodebuild test).
final class ScreenshotTests: XCTestCase {
    private var dir: URL? {
        ProcessInfo.processInfo.environment["SCREENSHOT_DIR"].map { URL(fileURLWithPath: $0) }
    }

    private func shot(_ name: String) {
        let data = XCUIScreen.main.screenshot().pngRepresentation
        let attachment = XCTAttachment(data: data, uniformTypeIdentifier: "public.png")
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
        if let dir { try? data.write(to: dir.appendingPathComponent("\(name).png")) }
    }

    func testCaptureScreens() throws {
        try XCTSkipIf(dir == nil, "SCREENSHOT_DIR not set")
        let app = XCUIApplication()
        app.launchArguments = ["-uiTesting", "-seedDemo"]
        app.launch()
        XCTAssertTrue(app.buttons["home.learn"].waitForExistence(timeout: 10))
        sleep(1)
        shot("1-home")

        app.buttons["home.learn"].tap()
        XCTAssertTrue(app.buttons["learn.next"].waitForExistence(timeout: 5))
        sleep(1)
        shot("2-pair-card")
        for _ in 0..<5 { app.buttons["learn.next"].tap() }
        XCTAssertTrue(app.buttons["tile.chinese.L05-W07"].waitForExistence(timeout: 5))
        app.buttons["tile.chinese.L05-W07"].tap()
        app.buttons["tile.japanese.L05-W07"].tap()
        app.buttons["tile.chinese.L05-W08"].tap()
        sleep(1)
        shot("3-matching")
        app.buttons["learn.close"].tap()

        XCTAssertTrue(app.buttons["home.review"].waitForExistence(timeout: 5))
        app.buttons["home.review"].tap()
        let option = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'option.'")).firstMatch
        XCTAssertTrue(option.waitForExistence(timeout: 5))
        sleep(1)
        shot("4-review")
        option.tap()
        sleep(1)
        shot("5-review-answered")
        app.buttons["review.close"].tap()

        app.buttons["home.wordList"].tap()
        sleep(1)
        shot("6-word-list")
    }
}
