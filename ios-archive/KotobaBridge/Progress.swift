import Foundation
import SwiftData
import KotobaCore

/// Reads and writes progress. All scheduling rules live in KotobaCore.
@MainActor
struct Progress {
    let context: ModelContext
    let scheduler: LeitnerScheduler
    var now: () -> Date = Date.init

    var today: CalendarDay { CalendarDay(now(), calendar: scheduler.calendar) }

    func allCards() -> [LearningCard] {
        (try? context.fetch(FetchDescriptor<LearningCard>())) ?? []
    }

    func card(id: String) -> LearningCard? {
        allCards().first { $0.cardID == id }
    }

    /// Words that already have at least one card.
    func introducedWordIDs() -> Set<String> {
        Set(allCards().map(\.wordID))
    }

    func introducedTodayCount() -> Int {
        let key = today.key
        return Set(allCards().filter { $0.createdDayKey == key }.map(\.wordID)).count
    }

    func newWordIDs(lesson: Lesson, dailyLimit: Int) -> [String] {
        StudyPlanner.newWords(
            lessonOrder: lesson.words.map(\.id),
            introduced: introducedWordIDs(),
            introducedToday: introducedTodayCount(),
            dailyLimit: dailyLimit
        )
    }

    /// Due cards in shuffled order; cards answered today are excluded.
    func dueCards() -> [LearningCard] {
        let cards = allCards()
        let byID = Dictionary(cards.map { ($0.cardID, $0) }, uniquingKeysWith: { a, _ in a })
        return scheduler.dueCards(cards.map(\.state), now: now()).compactMap { byID[$0.id] }
    }

    func boxDistribution() -> [Int] {
        StudyPlanner.boxDistribution(allCards().map(\.box))
    }

    /// Called when a new word passes its first test in one direction.
    /// Creates the Box 1 card if it does not exist yet.
    func passFirstTest(wordID: String, skill: SkillType) {
        let id = cardID(wordID: wordID, skill: skill)
        log(cardID: id, wordID: wordID, skill: skill, correct: true, isPractice: false, mode: "learn", before: 0, after: 1)
        guard card(id: id) == nil else { return }
        let state = StudyPlanner.firstCard(id: id, scheduler: scheduler, now: now())
        context.insert(LearningCard(state: state, wordID: wordID, skill: skill, createdAt: now(), createdDay: today))
        try? context.save()
    }

    func logLearnMiss(wordID: String, skill: SkillType, isPractice: Bool) {
        log(cardID: cardID(wordID: wordID, skill: skill), wordID: wordID, skill: skill,
            correct: false, isPractice: isPractice, mode: "learn", before: 0, after: 0)
    }

    /// Review answer. Only first attempts change the box.
    func answerReview(_ card: LearningCard, correct: Bool, isPractice: Bool) {
        let before = card.box
        if !isPractice {
            card.apply(scheduler.answer(card.state, correct: correct, now: now()))
        }
        log(cardID: card.cardID, wordID: card.wordID, skill: card.skill, correct: correct,
            isPractice: isPractice, mode: "review", before: before, after: card.box)
    }

    private func log(cardID: String, wordID: String, skill: SkillType, correct: Bool, isPractice: Bool,
                     mode: String, before: Int, after: Int) {
        context.insert(ReviewLog(cardID: cardID, wordID: wordID, skill: skill, correct: correct,
                                 isPractice: isPractice, mode: mode, boxBefore: before, boxAfter: after,
                                 answeredAt: now()))
        try? context.save()
    }

    /// Demo data for UI tests and screenshots: the first 6 words, both directions,
    /// spread over boxes, 4 cards due today.
    func seedDemo(lesson: Lesson) {
        let cal = scheduler.calendar
        let t = today
        for (i, word) in lesson.words.prefix(6).enumerated() {
            for skill in SkillType.allCases {
                let due = i < 2 ? t : t.adding(days: i, calendar: cal)
                let state = CardState(id: cardID(wordID: word.id, skill: skill),
                                      box: min(i + 1, 7), dueDay: due,
                                      lastAnsweredDay: t.adding(days: -2, calendar: cal))
                context.insert(LearningCard(state: state, wordID: word.id, skill: skill,
                                            createdAt: now().addingTimeInterval(-86_400 * 3),
                                            createdDay: t.adding(days: -3, calendar: cal)))
            }
        }
        try? context.save()
    }
}
