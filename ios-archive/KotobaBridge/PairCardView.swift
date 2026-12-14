import SwiftUI
import KotobaCore

/// Chinese face of a card: hanzi with pinyin above.
struct ChineseFace: View {
    let word: Word
    var showPinyin = true
    var size: CGFloat = 34
    @Environment(AppSettings.self) private var settings

    var body: some View {
        VStack(spacing: 2) {
            if showPinyin {
                Text(word.pinyin)
                    .font(.system(size: size * 0.45, design: .rounded))
                    .foregroundStyle(Theme.inkSoft)
            }
            Text(word.hanzi(settings.script))
                .font(.system(size: size, weight: .medium, design: .serif))
                .foregroundStyle(Theme.ink)
                .minimumScaleFactor(0.5)
                .lineLimit(1)
        }
    }
}

/// Japanese face of a card.
struct JapaneseFace: View {
    let text: String
    var size: CGFloat = 22

    var body: some View {
        Text(text)
            .font(.system(size: size, weight: .medium, design: .serif))
            .foregroundStyle(Theme.ink)
            .multilineTextAlignment(.center)
            .minimumScaleFactor(0.6)
    }
}

/// The paper-card pair: 中文 on the left, 日本語 on the right, arrows between.
struct PairCardView: View {
    let word: Word
    var showSpeaker = true

    var body: some View {
        HStack(spacing: 8) {
            PaperCard(hole: .leading, minHeight: 120) {
                ChineseFace(word: word)
            }
            .overlay(alignment: .bottomTrailing) {
                if showSpeaker { SpeakButton(word: word).padding(6) }
            }
            ArrowStrip()
            PaperCard(hole: .trailing, minHeight: 120) {
                JapaneseFace(text: word.ja)
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("pairCard")
    }
}

struct SpeakButton: View {
    let word: Word

    var body: some View {
        Button {
            Speaker.shared.speak(word.simplified)
        } label: {
            Image(systemName: "speaker.wave.2.fill")
                .font(.system(size: 14, weight: .semibold))
                .foregroundStyle(Theme.blue)
                .padding(6)
                .background(Theme.blue.opacity(0.1), in: Circle())
        }
        .accessibilityLabel("発音を聞く")
    }
}

/// Example sentence on a slip of paper.
struct ExampleSlip: View {
    let example: Example
    @Environment(AppSettings.self) private var settings

    var body: some View {
        PaperCard(hole: .none, minHeight: 70) {
            VStack(alignment: .leading, spacing: 4) {
                HStack {
                    Text("例文").font(.caption.bold()).foregroundStyle(Theme.red)
                    Spacer()
                    Button {
                        Speaker.shared.speak(example.simplified)
                    } label: {
                        Image(systemName: "speaker.wave.2").foregroundStyle(Theme.blue)
                    }
                    .accessibilityLabel("例文を聞く")
                }
                Text(example.pinyin).font(.footnote).foregroundStyle(Theme.inkSoft)
                Text(example.hanzi(settings.script)).font(.title3.weight(.medium)).foregroundStyle(Theme.ink)
                Text(example.ja).font(.subheadline).foregroundStyle(Theme.inkSoft)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
}
