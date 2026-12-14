import Foundation

/// A calendar date (year, month, day) with no time and no time zone.
///
/// Scheduling works on whole calendar days in the device time zone, so due
/// dates are stored as days rather than as instants. This keeps "due on the
/// 6th" meaning the 6th even across DST changes.
public struct CalendarDay: Hashable, Comparable, Codable, Sendable, CustomStringConvertible {
    public let year: Int
    public let month: Int
    public let day: Int

    public init(year: Int, month: Int, day: Int) {
        self.year = year
        self.month = month
        self.day = day
    }

    /// The calendar day that contains `date` in `calendar`'s time zone.
    public init(_ date: Date, calendar: Calendar) {
        let c = calendar.dateComponents([.year, .month, .day], from: date)
        self.init(year: c.year!, month: c.month!, day: c.day!)
    }

    /// Start of this day in `calendar`'s time zone.
    public func startDate(in calendar: Calendar) -> Date {
        let comps = DateComponents(year: year, month: month, day: day)
        return calendar.date(from: comps).map { calendar.startOfDay(for: $0) }!
    }

    /// This day moved by `days` calendar days (not by a fixed number of seconds).
    public func adding(days: Int, calendar: Calendar) -> CalendarDay {
        // Anchor at noon so a DST jump near midnight can never move the day.
        var comps = DateComponents(year: year, month: month, day: day)
        comps.hour = 12
        let anchor = calendar.date(from: comps)!
        let moved = calendar.date(byAdding: .day, value: days, to: anchor)!
        return CalendarDay(moved, calendar: calendar)
    }

    /// Compact integer form, yyyymmdd (e.g. 20261214). Handy for storage.
    public var key: Int { year * 10_000 + month * 100 + day }

    /// Inverse of `key`. Returns nil for 0 or a malformed value.
    public init?(key: Int) {
        guard key > 0 else { return nil }
        let y = key / 10_000, m = (key / 100) % 100, d = key % 100
        guard (1...12).contains(m), (1...31).contains(d) else { return nil }
        self.init(year: y, month: m, day: d)
    }

    public static func < (lhs: CalendarDay, rhs: CalendarDay) -> Bool {
        (lhs.year, lhs.month, lhs.day) < (rhs.year, rhs.month, rhs.day)
    }

    public var description: String {
        String(format: "%04d-%02d-%02d", year, month, day)
    }
}
