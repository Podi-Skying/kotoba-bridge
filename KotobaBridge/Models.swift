import Foundation
import SwiftData
import KotobaCore

// SwiftData stores progress only. Lesson content is read-only JSON in KotobaCore.
// CloudKit-compatible shape: no unique constraints, every property has a default.

/// One word in one direction (zhToJa or jaToZh), with its Leitner box.
@Model
final class LearningCard {
    var cardID: String = ""
    var wordID: String = ""
    var skillRaw: String = SkillType.zhToJa.rawValue
    var box: Int = 1
    /// Due calendar day as yyyymmdd.
    var dueDayKey: Int = 0
    /// Last answered calendar day as yyyymmdd, 0 = never.
    var lastAnsweredDayKey: Int = 0
    /// Box before the current lapse, 0 = no lapse.
    var lapsedFromBox: Int = 0
    var createdAt: Date = Date.distantPast
    /// Day the card was created (yyyymmdd). Used for the daily new-word limit.
    var createdDayKey: Int = 0

    init(state: CardState, wordID: String, skill: SkillType, createdAt: Date, createdDay: CalendarDay) {
        self.cardID = state.id
        self.wordID = wordID
        self.skillRaw = skill.rawValue
        self.createdAt = createdAt
        self.createdDayKey = createdDay.key
        apply(state)
    }

    var skill: SkillType { SkillType(rawValue: skillRaw) ?? .zhToJa }

    var state: CardState {
        CardState(
            id: cardID,
            box: box,
            dueDay: CalendarDay(key: dueDayKey) ?? CalendarDay(year: 2000, month: 1, day: 1),
            lastAnsweredDay: CalendarDay(key: lastAnsweredDayKey),
            lapsedFromBox: lapsedFromBox == 0 ? nil : lapsedFromBox
        )
    }

    func apply(_ s: CardState) {
        box = s.box
        dueDayKey = s.dueDay.key
        lastAnsweredDayKey = s.lastAnsweredDay?.key ?? 0
        lapsedFromBox = s.lapsedFromBox ?? 0
    }
}

/// One answer, kept for later statistics.
@Model
final class ReviewLog {
    var cardID: String = ""
    var wordID: String = ""
    var skillRaw: String = SkillType.zhToJa.rawValue
    var correct: Bool = false
    /// True for a requeued retry, which never changes boxes.
    var isPractice: Bool = false
    /// "learn" (first test of a new word) or "review".
    var mode: String = "review"
    var boxBefore: Int = 0
    var boxAfter: Int = 0
    var answeredAt: Date = Date.distantPast

    init(cardID: String, wordID: String, skill: SkillType, correct: Bool, isPractice: Bool,
         mode: String, boxBefore: Int, boxAfter: Int, answeredAt: Date) {
        self.cardID = cardID
        self.wordID = wordID
        self.skillRaw = skill.rawValue
        self.correct = correct
        self.isPractice = isPractice
        self.mode = mode
        self.boxBefore = boxBefore
        self.boxAfter = boxAfter
        self.answeredAt = answeredAt
    }
}

/// Learner settings. The app keeps exactly one.
@Model
final class AppSettings {
    var scriptRaw: String = Script.simplified.rawValue
    var dailyNewLimit: Int = 5
    var audioAutoplay: Bool = true

    init() {}

    var script: Script {
        get { Script(rawValue: scriptRaw) ?? .simplified }
        set { scriptRaw = newValue.rawValue }
    }
}
