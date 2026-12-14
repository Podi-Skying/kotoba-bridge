import Foundation

/// Which Chinese script to show.
public enum Script: String, Codable, CaseIterable, Sendable {
    case simplified
    case traditional
}

/// A sentence in both scripts with pinyin and a Japanese translation.
public struct Example: Codable, Hashable, Sendable {
    public let simplified: String
    public let traditional: String
    public let pinyin: String
    public let ja: String

    public init(simplified: String, traditional: String, pinyin: String, ja: String) {
        self.simplified = simplified
        self.traditional = traditional
        self.pinyin = pinyin
        self.ja = ja
    }

    public func hanzi(_ script: Script) -> String {
        script == .simplified ? simplified : traditional
    }
}

/// One vocabulary word.
public struct Word: Codable, Hashable, Identifiable, Sendable {
    public let id: String
    public let simplified: String
    public let traditional: String
    public let pinyin: String
    public let ja: String
    public let example: Example?

    public init(id: String, simplified: String, traditional: String, pinyin: String, ja: String, example: Example? = nil) {
        self.id = id
        self.simplified = simplified
        self.traditional = traditional
        self.pinyin = pinyin
        self.ja = ja
        self.example = example
    }

    public func hanzi(_ script: Script) -> String {
        script == .simplified ? simplified : traditional
    }
}

/// A grammar pattern card, such as 怎么样 = どうですか.
public struct GrammarPattern: Codable, Hashable, Identifiable, Sendable {
    public let id: String
    public let simplified: String
    public let traditional: String
    public let pinyin: String
    public let ja: String
    public let examples: [Example]

    public func hanzi(_ script: Script) -> String {
        script == .simplified ? simplified : traditional
    }
}

/// Read-only content of one lesson.
public struct Lesson: Codable, Hashable, Sendable {
    public let lesson: Int
    public let title: Example
    public let words: [Word]
    public let patterns: [GrammarPattern]

    public func word(id: String) -> Word? {
        words.first { $0.id == id }
    }

    public static func decode(_ data: Data) throws -> Lesson {
        try JSONDecoder().decode(Lesson.self, from: data)
    }

    /// Lesson bundled with KotobaCore, e.g. `bundled(5)`.
    public static func bundled(_ number: Int) throws -> Lesson {
        let name = String(format: "Lesson%02d", number)
        guard let url = Bundle.module.url(forResource: name, withExtension: "json") else {
            throw CocoaError(.fileNoSuchFile)
        }
        return try decode(Data(contentsOf: url))
    }
}
