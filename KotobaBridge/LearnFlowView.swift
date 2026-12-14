import SwiftUI
import KotobaCore

/// New words: (1) look at each pair and listen, (2) matching game,
/// (3) choice test in both directions. A word gets a Box 1 card for a
/// direction only after passing that direction's test.
struct LearnFlowView: View {
    let lesson: Lesson
    let wordIDs: [String]

    @Environment(\.dismiss) private var dismiss
    @Environment(\.modelContext) private var context
    @Environment(AppSettings.self) private var settings

    struct TestItem: Hashable, Sendable {
        let wordID: String
        let skill: SkillType
    }

    enum Phase { case intro(Int), matching, test, done }

    @State private var phase: Phase = .intro(0)
    @State private var queue: AnswerQueue<TestItem>
    @State private var question: ChoiceQuestion?
    @State private var cardsCreated = 0

    init(lesson: Lesson, wordIDs: [String]) {
        self.lesson = lesson
        self.wordIDs = wordIDs
        let items = wordIDs.flatMap { id in SkillType.allCases.map { TestItem(wordID: id, skill: $0) } }
        _queue = State(initialValue: AnswerQueue(items.shuffled()))
    }

    private var progress: Progress { Progress(context: context, scheduler: LeitnerScheduler()) }

    var body: some View {
        ZStack {
            WoodBackground()
            ScrollView {
                VStack(spacing: 18) {
                    topBar
                    content
                }
                .padding()
            }
        }
    }

    private var topBar: some View {
        HStack {
            Button {
                dismiss()
            } label: {
                Image(systemName: "xmark").font(.headline).foregroundStyle(.white)
                    .padding(10).background(.black.opacity(0.25), in: Circle())
            }
            .accessibilityLabel("閉じる")
            .accessibilityIdentifier("learn.close")
            Spacer()
            Text(stepTitle).font(.subheadline.bold()).foregroundStyle(.white)
            Spacer()
            Color.clear.frame(width: 40, height: 1)
        }
    }

    private var stepTitle: String {
        switch phase {
        case .intro(let i): "① 覚える \(i + 1)/\(wordIDs.count)"
        case .matching: "② マッチング"
        case .test: "③ テスト"
        case .done: "完了"
        }
    }

    @ViewBuilder private var content: some View {
        switch phase {
        case .intro(let i):
            intro(index: i)
        case .matching:
            MatchingView(lesson: lesson, game: MatchingGame(wordIDs: wordIDs)) {
                withAnimation { phase = .test }
                nextQuestion()
            }
        case .test:
            if let q = question, let entry = queue.current {
                ChoiceTestView(lesson: lesson, question: q, isPractice: entry.isPractice) { correct in
                    record(correct: correct)
                }
                .id("\(queue.position)")
            }
        case .done:
            doneView
        }
    }

    private func intro(index: Int) -> some View {
        let word = lesson.word(id: wordIDs[index])!
        return VStack(spacing: 18) {
            PairCardView(word: word)
            if let ex = word.example { ExampleSlip(example: ex) }
            Button(index + 1 < wordIDs.count ? "次の単語" : "マッチングへ") {
                withAnimation { phase = index + 1 < wordIDs.count ? .intro(index + 1) : .matching }
            }
            .buttonStyle(PaperButtonStyle(tint: Theme.red))
            .accessibilityIdentifier("learn.next")
        }
        .id(index)
        .onAppear { if settings.audioAutoplay { Speaker.shared.speak(word.simplified) } }
    }

    private func nextQuestion() {
        guard let entry = queue.current else {
            withAnimation { phase = .done }
            return
        }
        question = ChoiceQuestion.make(wordID: entry.item.wordID, skill: entry.item.skill,
                                       pool: lesson.words.map(\.id), using: &rngBox.rng)
    }

    private func record(correct: Bool) {
        guard let entry = queue.current else { return }
        if correct {
            progress.passFirstTest(wordID: entry.item.wordID, skill: entry.item.skill)
            cardsCreated += 1
        } else {
            progress.logLearnMiss(wordID: entry.item.wordID, skill: entry.item.skill, isPractice: entry.isPractice)
        }
        queue.answer(correct: correct)
        nextQuestion()
    }

    private var doneView: some View {
        let failed = Set(queue.entries.map(\.item)).subtracting(queue.passed).count
        return PaperCard(hole: .leading, minHeight: 0) {
            VStack(spacing: 12) {
                Text("おつかれさま！").font(.title2.bold())
                Text("\(cardsCreated)枚のカードをボックス1に入れました。\n明日から復習に出てきます。")
                    .multilineTextAlignment(.center)
                if failed > 0 {
                    Text("\(failed)枚はまだ合格していません。次回もう一度出てきます。")
                        .font(.footnote).foregroundStyle(Theme.red).multilineTextAlignment(.center)
                }
                Button("ホームへ") { dismiss() }
                    .buttonStyle(PaperButtonStyle(tint: Theme.blue))
                    .accessibilityIdentifier("learn.finish")
            }
            .foregroundStyle(Theme.ink)
        }
    }

    // A reference box so the generator keeps state across questions.
    @State private var rngBox = RNGBox()
}

final class RNGBox {
    var rng = SystemRandomNumberGenerator()
}
