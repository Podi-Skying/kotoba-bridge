import SwiftUI
import SwiftData
import KotobaCore

/// Daily review: due cards only, shuffled, answered-today excluded.
/// A wrong card goes to the end of the round as practice; practice never
/// changes boxes.
struct ReviewView: View {
    let lesson: Lesson

    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var context

    @State private var queue = AnswerQueue<String>([])
    @State private var cards: [String: LearningCard] = [:]
    @State private var question: ChoiceQuestion?
    @State private var started = false
    @State private var rngBox = RNGBox()

    private var progress: Progress { Progress(context: context, scheduler: LeitnerScheduler()) }

    var body: some View {
        ZStack {
            WoodBackground()
            ScrollView {
                VStack(spacing: 18) {
                    HStack {
                        Button {
                            dismiss()
                        } label: {
                            Image(systemName: "xmark").font(.headline).foregroundStyle(.white)
                                .padding(10).background(.black.opacity(0.25), in: Circle())
                        }
                        .accessibilityLabel("閉じる")
                        .accessibilityIdentifier("review.close")
                        Spacer()
                        Text(title).font(.subheadline.bold()).foregroundStyle(.white)
                        Spacer()
                        Color.clear.frame(width: 40, height: 1)
                    }

                    if let q = question, let entry = queue.current {
                        ChoiceTestView(lesson: lesson, question: q, isPractice: entry.isPractice) { correct in
                            record(correct: correct)
                        }
                        .id("\(queue.position)")
                    } else if started {
                        summary
                    }
                }
                .padding()
            }
        }
        .onAppear(perform: start)
    }

    private var title: String {
        let first = queue.entries.prefix(queue.position).filter { !$0.isPractice }.count
        return queue.isFinished ? "復習 完了" : "復習 \(min(first + 1, queue.scheduledCount))/\(queue.scheduledCount)"
    }

    private func start() {
        guard !started else { return }
        started = true
        let due = progress.dueCards()
        cards = Dictionary(due.map { ($0.cardID, $0) }, uniquingKeysWith: { a, _ in a })
        queue = AnswerQueue(due.map(\.cardID))
        nextQuestion()
    }

    private func nextQuestion() {
        guard let entry = queue.current, let card = cards[entry.item] else {
            question = nil
            return
        }
        question = ChoiceQuestion.make(wordID: card.wordID, skill: card.skill,
                                       pool: lesson.words.map(\.id), using: &rngBox.rng)
    }

    private func record(correct: Bool) {
        guard let entry = queue.current, let card = cards[entry.item] else { return }
        progress.answerReview(card, correct: correct, isPractice: entry.isPractice)
        try? context.save()
        queue.answer(correct: correct)
        nextQuestion()
    }

    private var summary: some View {
        let total = queue.scheduledCount
        let missed = queue.missedFirstTime.count
        return PaperCard(hole: .leading, minHeight: 0) {
            VStack(spacing: 12) {
                Text(total == 0 ? "今日の復習はありません" : "復習完了！").font(.title2.bold())
                if total > 0 {
                    Text("\(total)枚中 \(total - missed)枚 正解").font(.headline)
                    if missed > 0 {
                        Text("間違えた\(missed)枚は1つ下のボックスに戻り、明日もう一度出てきます。")
                            .font(.footnote).multilineTextAlignment(.center)
                    }
                }
                Button("ホームへ") { dismiss() }
                    .buttonStyle(PaperButtonStyle(tint: Theme.blue))
                    .accessibilityIdentifier("review.finish")
            }
            .foregroundStyle(Theme.ink)
        }
    }
}
