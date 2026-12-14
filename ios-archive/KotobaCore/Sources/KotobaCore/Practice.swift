import Foundation

/// Test direction. Each direction of a word is its own Leitner card.
public enum SkillType: String, Codable, CaseIterable, Sendable {
    /// Chinese shown, pick the Japanese meaning (red arrow →).
    case zhToJa
    /// Japanese shown, pick the Chinese word (blue arrow ←).
    case jaToZh
}

/// Stable card id for one word in one direction.
public func cardID(wordID: String, skill: SkillType) -> String {
    "\(wordID)|\(skill.rawValue)"
}

// MARK: - Matching game

/// Pairing game: Chinese cards on the left, Japanese cards on the right.
/// Practice only: results never change Leitner boxes.
public struct MatchingGame: Sendable {
    public enum Side: String, Sendable { case chinese, japanese }

    public struct Tile: Identifiable, Hashable, Sendable {
        public let wordID: String
        public let side: Side
        public var id: String { "\(side.rawValue):\(wordID)" }
    }

    public enum Outcome: Equatable, Sendable {
        case selected
        case deselected
        case matched(wordID: String)
        case mismatched(first: Tile, second: Tile)
        case ignored
    }

    public private(set) var left: [Tile]
    public private(set) var right: [Tile]
    public private(set) var matched: Set<String> = []
    public private(set) var selected: Tile?
    public private(set) var mistakes = 0

    public init<G: RandomNumberGenerator>(wordIDs: [String], using rng: inout G) {
        left = wordIDs.map { Tile(wordID: $0, side: .chinese) }.shuffled(using: &rng)
        right = wordIDs.map { Tile(wordID: $0, side: .japanese) }.shuffled(using: &rng)
    }

    public init(wordIDs: [String]) {
        var rng = SystemRandomNumberGenerator()
        self.init(wordIDs: wordIDs, using: &rng)
    }

    public var isComplete: Bool { matched.count == left.count }

    public func isMatched(_ tile: Tile) -> Bool { matched.contains(tile.wordID) }

    /// Tap a card. Either side may be tapped first.
    @discardableResult
    public mutating func tap(_ tile: Tile) -> Outcome {
        guard !matched.contains(tile.wordID) else { return .ignored }
        guard let first = selected else {
            selected = tile
            return .selected
        }
        if first == tile {
            selected = nil
            return .deselected
        }
        if first.side == tile.side {
            selected = tile
            return .selected
        }
        selected = nil
        if first.wordID == tile.wordID {
            matched.insert(tile.wordID)
            return .matched(wordID: tile.wordID)
        }
        mistakes += 1
        return .mismatched(first: first, second: tile)
    }
}

// MARK: - Choice question

/// Multiple-choice question. Options are word ids; the view renders them
/// as Japanese (zhToJa) or Chinese (jaToZh).
public struct ChoiceQuestion: Hashable, Sendable {
    public let wordID: String
    public let skill: SkillType
    public let options: [String]

    public init(wordID: String, skill: SkillType, options: [String]) {
        self.wordID = wordID
        self.skill = skill
        self.options = options
    }

    public func isCorrect(_ optionID: String) -> Bool { optionID == wordID }

    /// Builds a question with `optionCount` distinct options, one correct.
    /// Distractors come from `pool` (the target is removed from it).
    public static func make<G: RandomNumberGenerator>(
        wordID: String, skill: SkillType, pool: [String], optionCount: Int = 4, using rng: inout G
    ) -> ChoiceQuestion {
        var seen: Set<String> = [wordID]
        let distractors = pool.shuffled(using: &rng).filter { seen.insert($0).inserted }
        let options = ([wordID] + distractors.prefix(max(optionCount - 1, 0))).shuffled(using: &rng)
        return ChoiceQuestion(wordID: wordID, skill: skill, options: options)
    }
}

// MARK: - Answer queue

/// A round of questions. A wrong answer requeues the item at the end as
/// practice. Only first attempts count for scheduling.
public struct AnswerQueue<Item: Hashable & Sendable>: Sendable {
    public struct Entry: Hashable, Sendable {
        public let item: Item
        /// True for a requeued retry. Retries never change Leitner boxes.
        public let isPractice: Bool
    }

    public private(set) var entries: [Entry]
    public private(set) var position = 0
    /// Items answered correctly at least once in this round.
    public private(set) var passed: Set<Item> = []
    /// Items whose first attempt was wrong.
    public private(set) var missedFirstTime: Set<Item> = []
    public let maxAttempts: Int
    private var attempts: [Item: Int] = [:]

    public init(_ items: [Item], maxAttempts: Int = 3) {
        entries = items.map { Entry(item: $0, isPractice: false) }
        self.maxAttempts = maxAttempts
    }

    public var current: Entry? { position < entries.count ? entries[position] : nil }
    public var isFinished: Bool { current == nil }
    /// Number of first-attempt items in the round.
    public var scheduledCount: Int { entries.filter { !$0.isPractice }.count }

    /// Records an answer for `current` and moves on. Returns the entry answered.
    @discardableResult
    public mutating func answer(correct: Bool) -> Entry? {
        guard let entry = current else { return nil }
        position += 1
        attempts[entry.item, default: 0] += 1
        if correct {
            passed.insert(entry.item)
        } else {
            if !entry.isPractice { missedFirstTime.insert(entry.item) }
            if attempts[entry.item, default: 0] < maxAttempts {
                entries.append(Entry(item: entry.item, isPractice: true))
            }
        }
        return entry
    }
}

// MARK: - Planning helpers

public enum StudyPlanner {
    /// Next words to introduce, in lesson order, honoring the daily limit.
    public static func newWords(
        lessonOrder: [String], introduced: Set<String>, introducedToday: Int, dailyLimit: Int
    ) -> [String] {
        let room = max(dailyLimit - introducedToday, 0)
        return Array(lessonOrder.filter { !introduced.contains($0) }.prefix(room))
    }

    /// Count of cards per box, index 0 = box 1 ... index 6 = box 7.
    public static func boxDistribution(_ boxes: [Int]) -> [Int] {
        var counts = Array(repeating: 0, count: LeitnerScheduler.maxBox)
        for b in boxes { counts[LeitnerScheduler.clamp(b) - 1] += 1 }
        return counts
    }

    /// State for a card created after passing the first test: Box 1,
    /// answered today, due after Box 1's interval.
    public static func firstCard(id: String, scheduler: LeitnerScheduler, now: Date) -> CardState {
        let today = CalendarDay(now, calendar: scheduler.calendar)
        return CardState(
            id: id,
            box: LeitnerScheduler.minBox,
            dueDay: today.adding(days: LeitnerScheduler.interval(forBox: 1), calendar: scheduler.calendar),
            lastAnsweredDay: today
        )
    }
}
