import Foundation

/// Review state of one card in the Leitner system.
public struct CardState: Hashable, Codable, Sendable, Identifiable {
    public let id: String
    /// Current box, 1...7.
    public var box: Int
    /// First calendar day on which the card is due.
    public var dueDay: CalendarDay
    /// Calendar day of the most recent answer, if any.
    public var lastAnsweredDay: CalendarDay?
    /// Box the card held before its current lapse. Set by a wrong answer,
    /// cleared by the next correct answer, which restores this box.
    public var lapsedFromBox: Int?

    public init(
        id: String,
        box: Int = LeitnerScheduler.minBox,
        dueDay: CalendarDay,
        lastAnsweredDay: CalendarDay? = nil,
        lapsedFromBox: Int? = nil
    ) {
        self.id = id
        self.box = box
        self.dueDay = dueDay
        self.lastAnsweredDay = lastAnsweredDay
        self.lapsedFromBox = lapsedFromBox
    }
}

/// Seven-box Leitner scheduler.
///
/// Rules:
/// - Box intervals are 1, 2, 4, 8, 16, 32, 64 days.
/// - Correct: move up one box (max 7), due after the new box's interval.
/// - Wrong: move down one box (min 1), due the next calendar day. The box held
///   before the lapse is remembered.
/// - Correct after a lapse: return to the remembered box and its interval.
/// - Due dates are calendar days in the calendar's time zone, never fixed seconds.
/// - An overdue card still moves at most one box per answer.
public struct LeitnerScheduler: Sendable {
    public static let minBox = 1
    public static let maxBox = 7
    public static let intervals: [Int] = [1, 2, 4, 8, 16, 32, 64]

    public var calendar: Calendar

    /// `calendar` should use the device time zone (`Calendar.current`).
    public init(calendar: Calendar = .current) {
        self.calendar = calendar
    }

    /// Interval in days for `box`.
    public static func interval(forBox box: Int) -> Int {
        intervals[clamp(box) - 1]
    }

    /// A new card: box 1, due today.
    public func newCard(id: String, now: Date) -> CardState {
        CardState(id: id, box: Self.minBox, dueDay: CalendarDay(now, calendar: calendar))
    }

    /// Applies one answer and returns the updated state.
    public func answer(_ card: CardState, correct: Bool, now: Date) -> CardState {
        let today = CalendarDay(now, calendar: calendar)
        var next = card
        next.lastAnsweredDay = today

        if correct {
            if let original = card.lapsedFromBox {
                next.box = Self.clamp(original)
                next.lapsedFromBox = nil
            } else {
                next.box = min(Self.clamp(card.box) + 1, Self.maxBox)
            }
            next.dueDay = today.adding(days: Self.interval(forBox: next.box), calendar: calendar)
        } else {
            // Keep the first pre-lapse box across repeated misses.
            next.lapsedFromBox = card.lapsedFromBox ?? Self.clamp(card.box)
            next.box = max(Self.clamp(card.box) - 1, Self.minBox)
            next.dueDay = today.adding(days: 1, calendar: calendar)
        }
        return next
    }

    /// True if `card` is due on or before today.
    public func isDue(_ card: CardState, now: Date) -> Bool {
        card.dueDay <= CalendarDay(now, calendar: calendar)
    }

    /// Cards due today or earlier, excluding cards already answered today,
    /// in shuffled order.
    public func dueCards<G: RandomNumberGenerator>(
        _ cards: [CardState], now: Date, using generator: inout G
    ) -> [CardState] {
        let today = CalendarDay(now, calendar: calendar)
        return cards
            .filter { $0.dueDay <= today && $0.lastAnsweredDay != today }
            .shuffled(using: &generator)
    }

    public func dueCards(_ cards: [CardState], now: Date) -> [CardState] {
        var rng = SystemRandomNumberGenerator()
        return dueCards(cards, now: now, using: &rng)
    }

    static func clamp(_ box: Int) -> Int {
        min(max(box, minBox), maxBox)
    }
}
