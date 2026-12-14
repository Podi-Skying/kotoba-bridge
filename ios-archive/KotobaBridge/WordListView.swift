import SwiftUI
import KotobaCore

/// Plain word list of the lesson, plus the grammar pattern cards.
struct WordListView: View {
    let lesson: Lesson
    @Environment(AppSettings.self) private var settings

    var body: some View {
        ZStack {
            WoodBackground()
            ScrollView {
                LazyVStack(spacing: 14) {
                    sectionTitle("単語（\(lesson.words.count)語）")
                    ForEach(lesson.words) { word in
                        NavigationLink {
                            WordDetailView(word: word)
                        } label: {
                            PairCardView(word: word, showSpeaker: false)
                        }
                        .buttonStyle(.plain)
                    }
                    sectionTitle("文法：疑問詞")
                    ForEach(lesson.patterns) { pattern in
                        PatternCard(pattern: pattern)
                    }
                }
                .padding()
            }
        }
        .navigationTitle("単語リスト")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(.visible, for: .navigationBar)
    }

    private func sectionTitle(_ text: String) -> some View {
        Text(text)
            .font(.headline)
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity, alignment: .leading)
            .shadow(color: .black.opacity(0.4), radius: 2, y: 1)
    }
}

struct WordDetailView: View {
    let word: Word
    @Environment(AppSettings.self) private var settings

    var body: some View {
        ZStack {
            WoodBackground()
            VStack(spacing: 20) {
                PairCardView(word: word)
                if let ex = word.example { ExampleSlip(example: ex) }
                Spacer()
            }
            .padding()
        }
        .onAppear { if settings.audioAutoplay { Speaker.shared.speak(word.simplified) } }
    }
}

struct PatternCard: View {
    let pattern: GrammarPattern
    @Environment(AppSettings.self) private var settings

    var body: some View {
        PaperCard(hole: .leading, minHeight: 0) {
            VStack(alignment: .leading, spacing: 8) {
                HStack(alignment: .firstTextBaseline, spacing: 10) {
                    Text(pattern.hanzi(settings.script))
                        .font(.system(size: 30, weight: .medium, design: .serif))
                    Text(pattern.pinyin).font(.callout).foregroundStyle(Theme.inkSoft)
                    Spacer()
                    Text(pattern.ja).font(.headline).foregroundStyle(Theme.red)
                }
                ForEach(pattern.examples, id: \.simplified) { ex in
                    VStack(alignment: .leading, spacing: 1) {
                        Text(ex.hanzi(settings.script)).font(.body.weight(.medium))
                        Text(ex.pinyin).font(.caption).foregroundStyle(Theme.inkSoft)
                        Text(ex.ja).font(.caption).foregroundStyle(Theme.inkSoft)
                    }
                    .onTapGesture { Speaker.shared.speak(ex.simplified) }
                }
            }
            .foregroundStyle(Theme.ink)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}
