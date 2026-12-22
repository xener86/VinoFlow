// Recherche d'accord : réponse préparée d'abord (immédiate), accord IA sinon ou à la demande.

import Foundation
import Observation

@MainActor @Observable
final class PairingModel {
    enum Phase: Equatable {
        case idle
        case searching(usingAI: Bool)
        case done(Pairing)
        case failed(String)
    }

    private(set) var phase = Phase.idle
    private(set) var dish = ""
    private(set) var recents: [String]

    @ObservationIgnored private let api: APIClient
    @ObservationIgnored private let defaults: UserDefaults
    @ObservationIgnored private var task: Task<Void, Never>?
    @ObservationIgnored private var lastUsedAI = false
    @ObservationIgnored var onSessionExpired: () -> Void = {}

    static let recentsKey = "recentDishes"

    init(api: APIClient, defaults: UserDefaults = .standard) {
        self.api = api
        self.defaults = defaults
        recents = defaults.stringArray(forKey: Self.recentsKey) ?? []
    }

    /// Plat vide : « surprends-moi ».
    @discardableResult
    func search(_ text: String, forceAI: Bool = false) -> Task<Void, Never> {
        let dish = text.trimmingCharacters(in: .whitespacesAndNewlines)
        self.dish = dish
        lastUsedAI = forceAI
        task?.cancel()
        phase = .searching(usingAI: forceAI)
        remember(dish)
        let new = Task { await run(dish, forceAI: forceAI) }
        task = new
        return new
    }

    func retry() { search(dish, forceAI: lastUsedAI) }

    func reset() {
        task?.cancel()
        phase = .idle
        dish = ""
    }

    func clear() {
        reset()
        recents = []
        defaults.removeObject(forKey: Self.recentsKey)
    }

    private func run(_ dish: String, forceAI: Bool) async {
        do {
            if !forceAI {
                do {
                    let quick = try await api.quickPairing(dish: dish)
                    try Task.checkCancellation()
                    if let pairing = Pairing(dish: dish, quick: quick) {
                        phase = .done(pairing)
                        return
                    }
                } catch APIError.server {
                    // Accords préparés indisponibles : l'accord IA prend le relais, comme sur le web.
                }
                try Task.checkCancellation()
                phase = .searching(usingAI: true)
            }
            let request = dish.isEmpty ? "Surprends-moi : une belle bouteille à ouvrir ce soir" : dish
            let pair = try await api.pairing(dish: request)
            try Task.checkCancellation()
            phase = .done(Pairing(dish: dish, pair: pair))
        } catch is CancellationError {
            return
        } catch {
            guard !Task.isCancelled else { return }
            if case APIError.server(_, nil) = error {
                phase = .failed("Le sommelier n'a pas pu répondre. Réessayez, ou choisissez dans la cave.")
            } else {
                phase = .failed(error.localizedDescription)
            }
            if error as? APIError == .sessionExpired { onSessionExpired() }
        }
    }

    private func remember(_ dish: String) {
        guard !dish.isEmpty else { return }
        recents = Array(([dish] + recents.filter { $0.folded != dish.folded }).prefix(6))
        defaults.set(recents, forKey: Self.recentsKey)
    }
}
