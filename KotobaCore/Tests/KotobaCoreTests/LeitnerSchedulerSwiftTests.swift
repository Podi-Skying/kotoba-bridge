import Testing
import Foundation
@testable import KotobaCore

/// Deterministic generator for shuffle tests (SplitMix64).
struct SeededGeneratorST: RandomNumberGenerator {
    var state: UInt64
    init(seed: UInt64) { state = seed }
    mutating func next() -> UInt64 {
        state &+= 0x9E37_79B9_7F4A_7C15
        var z = state
        z = (z ^ (z >> 30)) &* 0xBF58_476D_1CE4_E5B9
        z = (z ^ (z >> 27)) &* 0x94D0_49BB_1331_11EB
        return z ^ (z >> 31)
    }
}

/// Swift Testing mirror of LeitnerSchedulerTests. Runs under Command Line Tools,
/// which ship no XCTest module.
@Suite struct LeitnerSchedulerSwiftTests {

    // MARK: Helpers

    func calendar(_ tz: String) -> Calendar {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(identifier: tz)!
        return cal
    }

    func date(_ y: Int, _ m: Int, _ d: Int, _ h: Int = 9, _ min: Int = 0, in cal: Calendar) -> Date {
        cal.date(from: DateComponents(year: y, month: m, day: d, hour: h, minute: min))!
    }

    let tokyo = "Asia/Tokyo"

    // MARK: Promotion

    @Test func testCorrectPromotesBox1Through7WithIntervals() {
        let cal = calendar(tokyo)
        let s = LeitnerScheduler(calendar: cal)
        var now = date(2026, 1, 1, in: cal)
        var card = s.newCard(id: "a", now: now)
        #expect(card.box == 1)
        #expect(card.dueDay == CalendarDay(year: 2026, month: 1, day: 1))

        let expected: [(box: Int, gap: Int)] = [(2, 2), (3, 4), (4, 8), (5, 16), (6, 32), (7, 64)]
        for step in expected {
            card = s.answer(card, correct: true, now: now)
            #expect(card.box == step.box)
            let today = CalendarDay(now, calendar: cal)
            #expect(card.dueDay == today.adding(days: step.gap, calendar: cal))
            now = card.dueDay.startDate(in: cal).addingTimeInterval(9 * 3600)
        }
    }

    @Test func testIntervalsTable() {
        #expect((1...7).map(LeitnerScheduler.interval(forBox:)) == [1, 2, 4, 8, 16, 32, 64])
    }

    @Test func testBox7IsCapped() {
        let cal = calendar(tokyo)
        let s = LeitnerScheduler(calendar: cal)
        let now = date(2026, 3, 1, in: cal)
        let card = CardState(id: "a", box: 7, dueDay: CalendarDay(now, calendar: cal))
        let next = s.answer(card, correct: true, now: now)
        #expect(next.box == 7)
        #expect(next.dueDay == CalendarDay(year: 2026, month: 5, day: 4)) // +64 days
    }

    // MARK: Wrong answers

    @Test func testWrongDropsOneBoxAndIsDueNextDay() {
        let cal = calendar(tokyo)
        let s = LeitnerScheduler(calendar: cal)
        let now = date(2026, 3, 1, 23, 50, in: cal)
        let card = CardState(id: "a", box: 5, dueDay: CalendarDay(now, calendar: cal))
        let next = s.answer(card, correct: false, now: now)
        #expect(next.box == 4)
        #expect(next.dueDay == CalendarDay(year: 2026, month: 3, day: 2))
        #expect(next.lapsedFromBox == 5)
    }

    @Test func testWrongInBox1StaysInBox1() {
        let cal = calendar(tokyo)
        let s = LeitnerScheduler(calendar: cal)
        let now = date(2026, 3, 1, in: cal)
        let next = s.answer(s.newCard(id: "a", now: now), correct: false, now: now)
        #expect(next.box == 1)
        #expect(next.dueDay == CalendarDay(year: 2026, month: 3, day: 2))
    }

    @Test func testCorrectAfterWrongRestoresOriginalBoxAndInterval() {
        let cal = calendar(tokyo)
        let s = LeitnerScheduler(calendar: cal)
        let day1 = date(2026, 3, 1, in: cal)
        let card = CardState(id: "a", box: 5, dueDay: CalendarDay(day1, calendar: cal))
        let lapsed = s.answer(card, correct: false, now: day1)
        #expect(lapsed.box == 4)

        let day2 = date(2026, 3, 2, in: cal)
        let restored = s.answer(lapsed, correct: true, now: day2)
        #expect(restored.box == 5)
        #expect(restored.lapsedFromBox == nil)
        #expect(restored.dueDay == CalendarDay(year: 2026, month: 3, day: 18)) // +16 days

        // Normal promotion resumes afterwards.
        let after = s.answer(restored, correct: true, now: restored.dueDay.startDate(in: cal))
        #expect(after.box == 6)
    }

    @Test func testRepeatedWrongRestoresFirstOriginalBox() {
        let cal = calendar(tokyo)
        let s = LeitnerScheduler(calendar: cal)
        var card = CardState(id: "a", box: 4, dueDay: CalendarDay(year: 2026, month: 3, day: 1))
        card = s.answer(card, correct: false, now: date(2026, 3, 1, in: cal))
        card = s.answer(card, correct: false, now: date(2026, 3, 2, in: cal))
        #expect(card.box == 2)
        #expect(card.lapsedFromBox == 4)
        card = s.answer(card, correct: true, now: date(2026, 3, 3, in: cal))
        #expect(card.box == 4)
        #expect(card.dueDay == CalendarDay(year: 2026, month: 3, day: 11)) // +8 days
    }

    // MARK: DST

    /// Hobart DST starts 2026-10-04 02:00 -> 03:00 (that day has 23 hours).
    @Test func testDSTSpringForwardUsesCalendarDays() {
        let cal = calendar("Australia/Hobart")
        let s = LeitnerScheduler(calendar: cal)

        // Wrong answer late on the night before DST: due the DST day itself.
        let lateNight = date(2026, 10, 3, 23, 30, in: cal)
        let wrong = s.answer(CardState(id: "a", box: 1, dueDay: CalendarDay(lateNight, calendar: cal)),
                             correct: false, now: lateNight)
        #expect(wrong.dueDay == CalendarDay(year: 2026, month: 10, day: 4))
        // A fixed 86 400 s would land on 10-05 00:30 and skip the 4th.
        #expect(CalendarDay(lateNight.addingTimeInterval(86_400), calendar: cal) == CalendarDay(year: 2026, month: 10, day: 5))

        // Interval across the change: box 2 -> 3, +4 days.
        let before = date(2026, 10, 2, 23, 30, in: cal)
        let promoted = s.answer(CardState(id: "b", box: 2, dueDay: CalendarDay(before, calendar: cal)),
                                correct: true, now: before)
        #expect(promoted.dueDay == CalendarDay(year: 2026, month: 10, day: 6))
        #expect(!(s.isDue(promoted, now: date(2026, 10, 5, 23, 59, in: cal))))
        #expect(s.isDue(promoted, now: date(2026, 10, 6, 0, 1, in: cal)))
    }

    /// New York DST ends 2026-11-01 02:00 -> 01:00 (that day has 25 hours).
    @Test func testDSTFallBackUsesCalendarDays() {
        let cal = calendar("America/New_York")
        let s = LeitnerScheduler(calendar: cal)
        let early = date(2026, 11, 1, 0, 30, in: cal)
        let wrong = s.answer(CardState(id: "a", box: 3, dueDay: CalendarDay(early, calendar: cal)),
                             correct: false, now: early)
        #expect(wrong.dueDay == CalendarDay(year: 2026, month: 11, day: 2))
        // A fixed 86 400 s would still be on 11-01 (23:30) and be due again today.
        #expect(CalendarDay(early.addingTimeInterval(86_400), calendar: cal) == CalendarDay(year: 2026, month: 11, day: 1))
        #expect(!(s.isDue(wrong, now: date(2026, 11, 1, 23, 59, in: cal))))
        #expect(s.isDue(wrong, now: date(2026, 11, 2, 0, 0, in: cal)))
    }

    // MARK: Due filtering

    @Test func testDueCardsExcludesCardsAnsweredToday() {
        let cal = calendar(tokyo)
        let s = LeitnerScheduler(calendar: cal)
        let today = CalendarDay(year: 2026, month: 3, day: 10)
        let now = date(2026, 3, 10, 20, 0, in: cal)
        let cards = [
            CardState(id: "dueToday", dueDay: today),
            CardState(id: "overdue", dueDay: CalendarDay(year: 2026, month: 3, day: 1)),
            CardState(id: "future", dueDay: CalendarDay(year: 2026, month: 3, day: 11)),
            CardState(id: "answeredToday", dueDay: today, lastAnsweredDay: today),
            CardState(id: "answeredYesterday", dueDay: today,
                      lastAnsweredDay: CalendarDay(year: 2026, month: 3, day: 9)),
        ]
        let ids = Set(s.dueCards(cards, now: now).map(\.id))
        #expect(ids == ["dueToday", "overdue", "answeredYesterday"])
    }

    @Test func testWrongAnswerTodayRemovesCardFromTodaysQueue() {
        let cal = calendar(tokyo)
        let s = LeitnerScheduler(calendar: cal)
        let now = date(2026, 3, 10, 9, 0, in: cal)
        let card = s.answer(s.newCard(id: "a", now: now), correct: false, now: now)
        #expect(s.dueCards([card], now: date(2026, 3, 10, 22, 0, in: cal)).isEmpty)
        #expect(s.dueCards([card], now: date(2026, 3, 11, 7, 0, in: cal)).map(\.id) == ["a"])
    }

    @Test func testDueCardsAreShuffled() {
        let cal = calendar(tokyo)
        let s = LeitnerScheduler(calendar: cal)
        let now = date(2026, 3, 10, in: cal)
        let cards = (0..<20).map { CardState(id: "c\($0)", dueDay: CalendarDay(now, calendar: cal)) }

        var rngA = SeededGeneratorST(seed: 1)
        var rngB = SeededGeneratorST(seed: 2)
        let a = s.dueCards(cards, now: now, using: &rngA).map(\.id)
        let b = s.dueCards(cards, now: now, using: &rngB).map(\.id)
        #expect(Set(a) == Set(cards.map(\.id)))
        #expect(a != cards.map(\.id))
        #expect(a != b)

        var rngA2 = SeededGeneratorST(seed: 1)
        #expect(s.dueCards(cards, now: now, using: &rngA2).map(\.id) == a)
    }

    // MARK: Overdue

    @Test func testOverdueCardPromotesOnlyOneBox() {
        let cal = calendar(tokyo)
        let s = LeitnerScheduler(calendar: cal)
        // Box 2 card due 2026-01-01, answered 200 days late.
        let card = CardState(id: "a", box: 2, dueDay: CalendarDay(year: 2026, month: 1, day: 1))
        let now = date(2026, 7, 20, in: cal)
        #expect(s.isDue(card, now: now))
        let next = s.answer(card, correct: true, now: now)
        #expect(next.box == 3)
        #expect(next.dueDay == CalendarDay(year: 2026, month: 7, day: 24)) // +4 from answer day
    }

    @Test func testOverdueWrongDropsOnlyOneBox() {
        let cal = calendar(tokyo)
        let s = LeitnerScheduler(calendar: cal)
        let card = CardState(id: "a", box: 6, dueDay: CalendarDay(year: 2026, month: 1, day: 1))
        let next = s.answer(card, correct: false, now: date(2026, 7, 20, in: cal))
        #expect(next.box == 5)
        #expect(next.dueDay == CalendarDay(year: 2026, month: 7, day: 21))
    }
}
