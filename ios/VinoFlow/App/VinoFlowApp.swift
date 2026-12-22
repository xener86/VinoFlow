import SwiftUI

@main
struct VinoFlowApp: App {
    @State private var model = AppModel.shared
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            Group {
                if model.account == nil {
                    LoginView()
                } else {
                    TabView(selection: $model.tab) {
                        PairingView()
                            .tabItem { Label("Accord", systemImage: "fork.knife") }
                            .tag(AppModel.Tab.pairing)
                        CellarView()
                            .tabItem { Label("Cave", systemImage: "wineglass") }
                            .tag(AppModel.Tab.cellar)
                    }
                }
            }
            .environment(model)
            .environment(\.locale, Locale(identifier: "fr_FR"))
            .tint(.accentColor)
        }
        .onChange(of: scenePhase, initial: true) { _, phase in
            if phase == .active, model.account != nil { Task { await model.cellar.refresh() } }
        }
    }
}
