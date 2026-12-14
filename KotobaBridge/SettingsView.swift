import SwiftUI
import KotobaCore

struct SettingsView: View {
    @Environment(AppSettings.self) private var settings
    @Environment(\.modelContext) private var context

    var body: some View {
        @Bindable var s = settings
        Form {
            Section("文字") {
                Picker("字体", selection: Binding(get: { s.script }, set: { s.script = $0; save() })) {
                    Text("简体字").tag(Script.simplified)
                    Text("繁體字").tag(Script.traditional)
                }
                .pickerStyle(.segmented)
                .accessibilityIdentifier("settings.script")
            }
            Section("学習") {
                Stepper(value: Binding(get: { s.dailyNewLimit }, set: { s.dailyNewLimit = $0; save() }), in: 1...20) {
                    Text("1日の新しい単語：\(s.dailyNewLimit)語")
                }
                Toggle("発音を自動で再生", isOn: Binding(get: { s.audioAutoplay }, set: { s.audioAutoplay = $0; save() }))
            }
            Section("データについて") {
                Text("学習の記録はこの iPhone の中だけに保存されます。アプリを削除すると、記録もすべて消えます。")
                    .font(.footnote)
            }
        }
        .navigationTitle("設定")
    }

    private func save() { try? context.save() }
}
