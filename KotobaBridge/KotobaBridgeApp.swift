import SwiftUI
import SwiftData
import KotobaCore

@main
struct KotobaBridgeApp: App {
    let container: ModelContainer
    let lesson: Lesson

    init() {
        let args = ProcessInfo.processInfo.arguments
        let inMemory = args.contains("-uiTesting")
        let schema = Schema([LearningCard.self, ReviewLog.self, AppSettings.self])
        let config = ModelConfiguration(schema: schema, isStoredInMemoryOnly: inMemory, cloudKitDatabase: .none)
        do {
            container = try ModelContainer(for: schema, configurations: config)
        } catch {
            fatalError("Could not open progress store: \(error)")
        }
        do {
            lesson = try Lesson.bundled(5)
        } catch {
            fatalError("Lesson 5 content missing: \(error)")
        }
        if args.contains("-seedDemo") {
            let context = ModelContext(container)
            MainActor.assumeIsolated {
                Progress(context: context, scheduler: LeitnerScheduler()).seedDemo(lesson: lesson)
            }
        }
    }

    var body: some Scene {
        WindowGroup {
            RootView(lesson: lesson)
        }
        .modelContainer(container)
    }
}

/// Makes sure one AppSettings exists and hands it to every screen.
struct RootView: View {
    let lesson: Lesson
    @Environment(\.modelContext) private var context
    @Query private var settings: [AppSettings]

    var body: some View {
        Group {
            if let current = settings.first {
                HomeView(lesson: lesson)
                    .environment(current)
            } else {
                Color.clear.onAppear {
                    context.insert(AppSettings())
                    try? context.save()
                }
            }
        }
    }
}
