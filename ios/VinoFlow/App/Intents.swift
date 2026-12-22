// Siri et Raccourcis : ouvrir l'app directement sur un accord.

import AppIntents

struct PairDishIntent: AppIntent {
    static var title: LocalizedStringResource = "Trouver un vin pour un plat"
    static var description = IntentDescription("Cherche dans la cave une bouteille qui va avec le plat.")
    static var openAppWhenRun = true

    @Parameter(title: "Plat", requestValueDialog: "Avec quel plat ?")
    var dish: String

    @MainActor
    func perform() async throws -> some IntentResult {
        AppModel.shared.open(dish: dish)
        return .result()
    }
}

struct VinoFlowShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: PairDishIntent(),
            phrases: ["Trouve un vin avec \(.applicationName)", "Quel vin ce soir avec \(.applicationName)"],
            shortTitle: "Trouver un vin",
            systemImageName: "wineglass"
        )
    }
}
