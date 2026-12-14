import SwiftUI
import SwiftData
import KotobaCore

struct HomeView: View {
    let lesson: Lesson
    @Environment(\.modelContext) private var context
    @Environment(AppSettings.self) private var settings
    @Query private var cards: [LearningCard]

    @State private var route: Route?
    /// Bumped when a session ends so the counts refresh even on the same day.
    @State private var refresh = 0

    enum Route: Identifiable {
        case learn([String]), review
        var id: String {
            switch self {
            case .learn(let ids): "learn-" + ids.joined(separator: ",")
            case .review: "review"
            }
        }
    }

    private var progress: Progress { Progress(context: context, scheduler: LeitnerScheduler()) }

    var body: some View {
        let _ = refresh
        let dueCount = progress.dueCards().count
        let newIDs = progress.newWordIDs(lesson: lesson, dailyLimit: settings.dailyNewLimit)
        let introducedToday = progress.introducedTodayCount()
        let learnedWords = Set(cards.map(\.wordID)).count

        NavigationStack {
            ZStack {
                WoodBackground()
                ScrollView {
                    VStack(spacing: 18) {
                        header
                        PaperCard(hole: .leading, minHeight: 0) {
                            VStack(spacing: 10) {
                                Text("今日の復習").font(.headline).foregroundStyle(Theme.inkSoft)
                                Text("\(dueCount)")
                                    .font(.system(size: 54, weight: .bold, design: .rounded))
                                    .foregroundStyle(Theme.ink)
                                    .accessibilityIdentifier("home.dueCount")
                                Text("枚").font(.subheadline).foregroundStyle(Theme.inkSoft)
                                Button("復習する") { route = .review }
                                    .buttonStyle(PaperButtonStyle(tint: dueCount > 0 ? Theme.red : .gray))
                                    .disabled(dueCount == 0)
                                    .accessibilityIdentifier("home.review")
                            }
                        }

                        Button {
                            route = .learn(newIDs)
                        } label: {
                            VStack(spacing: 2) {
                                Text(newIDs.isEmpty ? "今日の新しい単語は終わりました" : "新しい単語（\(newIDs.count)語）")
                                Text("今日 \(introducedToday)/\(settings.dailyNewLimit) ・ 学習済み \(learnedWords)/\(lesson.words.count)")
                                    .font(.caption)
                                    .opacity(0.85)
                            }
                        }
                        .buttonStyle(PaperButtonStyle(tint: newIDs.isEmpty ? .gray : Theme.blue))
                        .disabled(newIDs.isEmpty)
                        .accessibilityIdentifier("home.learn")

                        BoxChart(counts: progress.boxDistribution())

                        NavigationLink {
                            WordListView(lesson: lesson)
                        } label: {
                            Label("単語リスト・文法", systemImage: "list.bullet.rectangle")
                                .frame(maxWidth: .infinity, minHeight: 48)
                                .foregroundStyle(Theme.ink)
                                .background(Theme.paper, in: RoundedRectangle(cornerRadius: 12))
                        }
                        .accessibilityIdentifier("home.wordList")
                    }
                    .padding()
                }
            }
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    NavigationLink {
                        SettingsView()
                    } label: {
                        Image(systemName: "gearshape.fill").foregroundStyle(.white)
                    }
                    .accessibilityLabel("設定")
                    .accessibilityIdentifier("home.settings")
                }
            }
            .toolbarBackground(.hidden, for: .navigationBar)
        }
        .fullScreenCover(item: $route, onDismiss: { refresh += 1 }) { r in
            Group {
                switch r {
                case .learn(let ids): LearnFlowView(lesson: lesson, wordIDs: ids)
                case .review: ReviewView(lesson: lesson)
                }
            }
            .environment(settings)
        }
    }

    private var header: some View {
        VStack(spacing: 4) {
            Text("ことばブリッジ")
                .font(.system(size: 30, weight: .heavy, design: .rounded))
                .foregroundStyle(.white)
            Text("第\(lesson.lesson)課　\(lesson.title.hanzi(settings.script))")
                .font(.headline)
                .foregroundStyle(.white.opacity(0.9))
        }
        .shadow(color: .black.opacity(0.4), radius: 2, y: 1)
        .padding(.top, 4)
    }
}

/// Box 1–7 distribution as small paper stacks.
struct BoxChart: View {
    let counts: [Int]

    var body: some View {
        let top = max(counts.max() ?? 0, 1)
        PaperCard(hole: .none, minHeight: 0) {
            VStack(alignment: .leading, spacing: 8) {
                Text("ボックス別カード数").font(.subheadline.bold()).foregroundStyle(Theme.inkSoft)
                HStack(alignment: .bottom, spacing: 8) {
                    ForEach(0..<counts.count, id: \.self) { i in
                        VStack(spacing: 4) {
                            Text("\(counts[i])").font(.caption2.bold()).foregroundStyle(Theme.ink)
                            RoundedRectangle(cornerRadius: 3)
                                .fill(i < 3 ? Theme.red.opacity(0.75) : Theme.blue.opacity(0.75))
                                .frame(height: max(4, 70 * CGFloat(counts[i]) / CGFloat(top)))
                            Text("\(i + 1)").font(.caption2).foregroundStyle(Theme.inkSoft)
                        }
                        .frame(maxWidth: .infinity)
                    }
                }
                .frame(height: 104, alignment: .bottom)
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("ボックス別カード数 " + counts.enumerated().map { "ボックス\($0.offset + 1) \($0.element)枚" }.joined(separator: "、"))
        .accessibilityIdentifier("home.boxChart")
    }
}
