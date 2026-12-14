import SwiftUI
import KotobaCore

/// One multiple-choice question in the paper-pair look.
/// zhToJa: Chinese card on the left, "?" on the right, red arrow.
/// jaToZh: "?" on the left, Japanese card on the right, blue arrow.
struct ChoiceTestView: View {
    let lesson: Lesson
    let question: ChoiceQuestion
    var isPractice = false
    /// Called after the learner taps 次へ.
    var onNext: (_ correct: Bool) -> Void

    @Environment(AppSettings.self) private var settings
    @State private var picked: String?

    private var word: Word { lesson.word(id: question.wordID)! }
    private var answered: Bool { picked != nil }
    private var correct: Bool { picked.map(question.isCorrect) ?? false }

    var body: some View {
        VStack(spacing: 16) {
            HStack {
                DirectionBadge(skill: question.skill)
                    .accessibilityIdentifier("test.direction")
                if isPractice {
                    Text("練習").font(.caption.bold()).foregroundStyle(.white)
                        .padding(.horizontal, 8).padding(.vertical, 4)
                        .background(.black.opacity(0.35), in: Capsule())
                }
            }

            HStack(spacing: 8) {
                PaperCard(hole: .leading, highlight: answered && question.skill == .jaToZh ? resultColor : nil, minHeight: 120) {
                    if question.skill == .zhToJa || answered {
                        ChineseFace(word: word, showPinyin: question.skill == .zhToJa || answered)
                    } else {
                        questionMark
                    }
                }
                ArrowStrip(emphasize: question.skill)
                PaperCard(hole: .trailing, highlight: answered && question.skill == .zhToJa ? resultColor : nil, minHeight: 120) {
                    if question.skill == .jaToZh || answered {
                        JapaneseFace(text: word.ja)
                    } else {
                        questionMark
                    }
                }
            }

            VStack(spacing: 10) {
                ForEach(question.options, id: \.self) { option in
                    optionButton(option)
                }
            }

            if answered {
                VStack(spacing: 10) {
                    Text(correct ? "正解！" : "残念… 正解は「\(question.skill == .zhToJa ? word.ja : word.hanzi(settings.script))」")
                        .font(.headline)
                        .foregroundStyle(.white)
                        .padding(.horizontal, 14).padding(.vertical, 8)
                        .background((correct ? Theme.green : Theme.red), in: Capsule())
                    Button("次へ") { onNext(correct) }
                        .buttonStyle(PaperButtonStyle(tint: Theme.blue))
                        .accessibilityIdentifier("test.next")
                }
                .transition(.opacity)
            }
        }
        .onAppear {
            if question.skill == .zhToJa && settings.audioAutoplay { Speaker.shared.speak(word.simplified) }
        }
    }

    private var resultColor: Color { correct ? Theme.green : Theme.red }

    private var questionMark: some View {
        Text("？")
            .font(.system(size: 40, weight: .heavy, design: .rounded))
            .foregroundStyle(question.skill == .zhToJa ? Theme.red : Theme.blue)
    }

    private func optionButton(_ option: String) -> some View {
        let w = lesson.word(id: option)!
        let isAnswer = question.isCorrect(option)
        let border: Color? = !answered ? nil : isAnswer ? Theme.green : (picked == option ? Theme.red : nil)
        return Button {
            guard picked == nil else { return }
            withAnimation(.easeOut(duration: 0.2)) { picked = option }
            UINotificationFeedbackGenerator().notificationOccurred(isAnswer ? .success : .error)
            if question.skill == .jaToZh || !isAnswer { Speaker.shared.speak(word.simplified) }
        } label: {
            PaperCard(hole: question.skill == .zhToJa ? .trailing : .leading, highlight: border, minHeight: 54) {
                if question.skill == .zhToJa {
                    JapaneseFace(text: w.ja, size: 19)
                } else {
                    ChineseFace(word: w, showPinyin: answered, size: 26)
                }
            }
        }
        .buttonStyle(.plain)
        .allowsHitTesting(!answered)
        .accessibilityIdentifier("option.\(option)")
        .accessibilityLabel(question.skill == .zhToJa ? w.ja : w.simplified)
    }
}
