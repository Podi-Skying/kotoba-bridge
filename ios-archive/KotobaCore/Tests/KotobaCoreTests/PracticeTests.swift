import XCTest
@testable import KotobaCore

final class ContentTests: XCTestCase {
    func testLesson5LoadsAndIsComplete() throws {
        let lesson = try Lesson.bundled(5)
        XCTAssertEqual(lesson.lesson, 5)
        XCTAssertEqual(lesson.words.count, 30)
        XCTAssertEqual(lesson.patterns.count, 4)
        XCTAssertEqual(Set(lesson.words.map(\.id)).count, lesson.words.count, "word ids must be unique")
        for w in lesson.words {
            XCTAssertFalse(w.simplified.isEmpty, w.id)
            XCTAssertFalse(w.traditional.isEmpty, w.id)
            XCTAssertFalse(w.pinyin.isEmpty, w.id)
            XCTAssertFalse(w.ja.isEmpty, w.id)
            XCTAssertNotNil(w.example, w.id)
            XCTAssertEqual(w.simplified.count, w.traditional.count, "script forms differ in length: \(w.id)")
        }
        for p in lesson.patterns { XCTAssertEqual(p.examples.count, 2, p.id) }
    }

    func testRequiredExamplesPresent() throws {
        let lesson = try Lesson.bundled(5)
        let all = Set(lesson.words.compactMap(\.example?.simplified) + lesson.patterns.flatMap { $0.examples.map(\.simplified) })
        for s in ["你喝什么？", "你要哪个？", "你是哪国人？", "这个菜怎么做？", "你怎么不来？", "青岛啤酒怎么样？"] {
            XCTAssertTrue(all.contains(s), s)
        }
    }

    func testScriptSwitch() throws {
        let w = try XCTUnwrap(try Lesson.bundled(5).words.first { $0.simplified == "怎么样" })
        XCTAssertEqual(w.hanzi(.simplified), "怎么样")
        XCTAssertEqual(w.hanzi(.traditional), "怎麼樣")
        XCTAssertEqual(w.example?.hanzi(.traditional), "青島啤酒怎麼樣？")
    }

    func testCalendarDayKeyRoundTrip() {
        let d = CalendarDay(year: 2026, month: 12, day: 14)
        XCTAssertEqual(d.key, 20261214)
        XCTAssertEqual(CalendarDay(key: 20261214), d)
        XCTAssertNil(CalendarDay(key: 0))
    }
}

final class MatchingGameTests: XCTestCase {
    func makeGame() -> MatchingGame {
        var rng = SeededGenerator(seed: 7)
        return MatchingGame(wordIDs: ["a", "b", "c", "d", "e"], using: &rng)
    }

    func tile(_ id: String, _ side: MatchingGame.Side) -> MatchingGame.Tile {
        MatchingGame.Tile(wordID: id, side: side)
    }

    func testColumnsHoldAllWordsOnEachSide() {
        let g = makeGame()
        XCTAssertEqual(Set(g.left.map(\.wordID)), ["a", "b", "c", "d", "e"])
        XCTAssertEqual(Set(g.right.map(\.wordID)), ["a", "b", "c", "d", "e"])
        XCTAssertTrue(g.left.allSatisfy { $0.side == .chinese })
        XCTAssertTrue(g.right.allSatisfy { $0.side == .japanese })
    }

    func testCorrectPairMatches() {
        var g = makeGame()
        XCTAssertEqual(g.tap(tile("a", .chinese)), .selected)
        XCTAssertEqual(g.tap(tile("a", .japanese)), .matched(wordID: "a"))
        XCTAssertTrue(g.matched.contains("a"))
        XCTAssertNil(g.selected)
        XCTAssertEqual(g.tap(tile("a", .chinese)), .ignored)
    }

    func testEitherSideFirst() {
        var g = makeGame()
        g.tap(tile("b", .japanese))
        XCTAssertEqual(g.tap(tile("b", .chinese)), .matched(wordID: "b"))
    }

    func testWrongPairCountsMistakeAndClearsSelection() {
        var g = makeGame()
        g.tap(tile("a", .chinese))
        XCTAssertEqual(g.tap(tile("b", .japanese)),
                       .mismatched(first: tile("a", .chinese), second: tile("b", .japanese)))
        XCTAssertEqual(g.mistakes, 1)
        XCTAssertNil(g.selected)
        XCTAssertTrue(g.matched.isEmpty)
    }

    func testSameSideSwitchesAndSameTileDeselects() {
        var g = makeGame()
        g.tap(tile("a", .chinese))
        XCTAssertEqual(g.tap(tile("b", .chinese)), .selected)
        XCTAssertEqual(g.selected, tile("b", .chinese))
        XCTAssertEqual(g.tap(tile("b", .chinese)), .deselected)
        XCTAssertNil(g.selected)
    }

    func testCompletes() {
        var g = makeGame()
        for id in ["a", "b", "c", "d", "e"] {
            g.tap(tile(id, .chinese))
            g.tap(tile(id, .japanese))
        }
        XCTAssertTrue(g.isComplete)
    }
}

final class ChoiceQuestionTests: XCTestCase {
    func testFourDistinctOptionsIncludingAnswer() {
        var rng = SeededGenerator(seed: 3)
        let pool = (1...30).map { "w\($0)" }
        for target in pool {
            let q = ChoiceQuestion.make(wordID: target, skill: .zhToJa, pool: pool, using: &rng)
            XCTAssertEqual(q.options.count, 4)
            XCTAssertEqual(Set(q.options).count, 4)
            XCTAssertTrue(q.options.contains(target))
            XCTAssertTrue(q.isCorrect(target))
        }
    }

    func testSmallPoolGivesFewerOptions() {
        var rng = SeededGenerator(seed: 3)
        let q = ChoiceQuestion.make(wordID: "a", skill: .jaToZh, pool: ["a", "b"], using: &rng)
        XCTAssertEqual(Set(q.options), ["a", "b"])
    }

    func testCardIDPerDirection() {
        XCTAssertNotEqual(cardID(wordID: "w", skill: .zhToJa), cardID(wordID: "w", skill: .jaToZh))
    }
}

final class AnswerQueueTests: XCTestCase {
    func testWrongAnswerRequeuedAsPracticeAtEnd() {
        var q = AnswerQueue(["a", "b", "c"])
        XCTAssertEqual(q.answer(correct: false)?.isPractice, false) // a wrong
        q.answer(correct: true) // b
        q.answer(correct: true) // c
        XCTAssertEqual(q.current?.item, "a")
        XCTAssertEqual(q.current?.isPractice, true)
        q.answer(correct: true)
        XCTAssertTrue(q.isFinished)
        XCTAssertEqual(q.passed, ["a", "b", "c"])
        XCTAssertEqual(q.missedFirstTime, ["a"])
        XCTAssertEqual(q.scheduledCount, 3)
    }

    func testRetriesCapped() {
        var q = AnswerQueue(["a"], maxAttempts: 3)
        q.answer(correct: false)
        q.answer(correct: false)
        q.answer(correct: false)
        XCTAssertTrue(q.isFinished)
        XCTAssertFalse(q.passed.contains("a"))
    }
}

final class StudyPlannerTests: XCTestCase {
    func testNewWordsRespectDailyLimitAndOrder() {
        let order = ["w1", "w2", "w3", "w4", "w5", "w6", "w7"]
        XCTAssertEqual(StudyPlanner.newWords(lessonOrder: order, introduced: [], introducedToday: 0, dailyLimit: 5),
                       ["w1", "w2", "w3", "w4", "w5"])
        XCTAssertEqual(StudyPlanner.newWords(lessonOrder: order, introduced: ["w1", "w2", "w3"], introducedToday: 3, dailyLimit: 5),
                       ["w4", "w5"])
        XCTAssertEqual(StudyPlanner.newWords(lessonOrder: order, introduced: ["w1"], introducedToday: 5, dailyLimit: 5), [])
    }

    func testBoxDistribution() {
        XCTAssertEqual(StudyPlanner.boxDistribution([1, 1, 2, 7, 7, 7]), [2, 1, 0, 0, 0, 0, 3])
    }

    func testFirstCardIsBox1DueTomorrowAndAnsweredToday() {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: "Asia/Tokyo")!
        let s = LeitnerScheduler(calendar: cal)
        let now = cal.date(from: DateComponents(year: 2026, month: 12, day: 14, hour: 21))!
        let c = StudyPlanner.firstCard(id: "x", scheduler: s, now: now)
        XCTAssertEqual(c.box, 1)
        XCTAssertEqual(c.dueDay, CalendarDay(year: 2026, month: 12, day: 15))
        XCTAssertEqual(c.lastAnsweredDay, CalendarDay(year: 2026, month: 12, day: 14))
        XCTAssertTrue(s.dueCards([c], now: now).isEmpty)
    }
}
