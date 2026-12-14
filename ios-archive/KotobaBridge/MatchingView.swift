import SwiftUI
import KotobaCore

/// 5 Chinese cards on the left, 5 Japanese cards on the right. Tap one on
/// each side to pair them. Practice only.
struct MatchingView: View {
    let lesson: Lesson
    @State var game: MatchingGame
    var onComplete: () -> Void

    @State private var shakes: [String: CGFloat] = [:]
    @State private var flashWrong: Set<String> = []

    var body: some View {
        VStack(spacing: 14) {
            Text("ペアを見つけよう")
                .font(.title3.bold())
                .foregroundStyle(.white)
                .accessibilityIdentifier("matching.title")
            Text("左の中国語と右の日本語をタップしてつなげます")
                .font(.footnote)
                .foregroundStyle(.white.opacity(0.9))

            HStack(alignment: .center, spacing: 8) {
                column(game.left)
                ArrowStrip(compact: true)
                column(game.right)
            }

            Text("ミス \(game.mistakes)")
                .font(.footnote.bold())
                .foregroundStyle(.white.opacity(0.85))

            if game.isComplete {
                Button("テストへ進む", action: onComplete)
                    .buttonStyle(PaperButtonStyle(tint: Theme.red))
                    .accessibilityIdentifier("matching.done")
                    .transition(.opacity)
            }
        }
        .shadow(color: .black.opacity(0.2), radius: 1)
    }

    private func column(_ tiles: [MatchingGame.Tile]) -> some View {
        VStack(spacing: 10) {
            ForEach(tiles) { tile in tileView(tile) }
        }
    }

    private func tileView(_ tile: MatchingGame.Tile) -> some View {
        let word = lesson.word(id: tile.wordID)!
        let matched = game.isMatched(tile)
        let selected = game.selected == tile
        let wrong = flashWrong.contains(tile.id)
        let border: Color? = wrong ? Theme.red : selected ? (tile.side == .chinese ? Theme.red : Theme.blue) : matched ? Theme.green : nil

        return Button {
            tap(tile)
        } label: {
            PaperCard(hole: tile.side == .chinese ? .leading : .trailing, highlight: border, minHeight: 62) {
                if tile.side == .chinese {
                    ChineseFace(word: word, size: 24)
                } else {
                    JapaneseFace(text: word.ja, size: 16)
                }
            }
            .opacity(matched ? 0.45 : 1)
            .overlay(alignment: .topTrailing) {
                if matched {
                    Image(systemName: "checkmark.circle.fill")
                        .foregroundStyle(Theme.green)
                        .background(Circle().fill(.white))
                        .offset(x: 4, y: -4)
                }
            }
            .modifier(Shake(animatableData: shakes[tile.id, default: 0]))
            .scaleEffect(selected ? 1.04 : 1)
        }
        .buttonStyle(.plain)
        .disabled(matched)
        .accessibilityIdentifier("tile.\(tile.side.rawValue).\(tile.wordID)")
        .accessibilityLabel(tile.side == .chinese ? word.simplified : word.ja)
    }

    private func tap(_ tile: MatchingGame.Tile) {
        let outcome = withAnimation(.spring(duration: 0.25)) { game.tap(tile) }
        switch outcome {
        case .matched(let id):
            if let w = lesson.word(id: id) { Speaker.shared.speak(w.simplified) }
            if game.isComplete {
                UINotificationFeedbackGenerator().notificationOccurred(.success)
            }
        case .mismatched(let a, let b):
            UINotificationFeedbackGenerator().notificationOccurred(.error)
            flashWrong = [a.id, b.id]
            withAnimation(.linear(duration: 0.4)) {
                shakes[a.id, default: 0] += 1
                shakes[b.id, default: 0] += 1
            }
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { flashWrong = [] }
        default:
            break
        }
    }
}
