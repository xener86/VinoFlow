// Cave en stock : copie locale affichée tout de suite (et hors ligne), puis rafraîchie.

import Foundation
import Observation

struct CellarSnapshot: Codable, Equatable {
    var wines: [Wine]
    var racks: [Rack]
    var updatedAt: Date

    /// Ne garde que les vins en stock et leurs bouteilles non bues.
    init(wines: [Wine], racks: [Rack], updatedAt: Date) {
        self.wines = wines.compactMap { wine in
            var w = wine
            w.bottles = wine.inStock
            return w.bottles.isEmpty ? nil : w
        }
        self.racks = racks
        self.updatedAt = updatedAt
    }
}

@MainActor @Observable
final class CellarStore {
    private(set) var snapshot: CellarSnapshot?
    private(set) var isLoading = false
    private(set) var error: String?

    @ObservationIgnored private let api: APIClient
    @ObservationIgnored private let file: URL
    @ObservationIgnored private var loading: Task<CellarSnapshot, Error>?
    @ObservationIgnored var onSessionExpired: () -> Void = {}

    init(api: APIClient, file: URL = URL.applicationSupportDirectory.appending(path: "cave.json")) {
        self.api = api
        self.file = file
        snapshot = (try? Data(contentsOf: file)).flatMap { try? JSONDecoder().decode(CellarSnapshot.self, from: $0) }
    }

    var wines: [Wine] { snapshot?.wines ?? [] }
    var bottleCount: Int { wines.reduce(0) { $0 + $1.bottles.count } }

    func wine(_ id: String) -> Wine? { wines.first { $0.id == id } }

    func refresh() async {
        // Indépendant de la vue : le geste « tirer pour rafraîchir » peut annuler sa propre tâche.
        let task = loading ?? Task { [api] in
            async let wines = api.wines()
            async let racks = api.racks()
            return try await CellarSnapshot(wines: wines, racks: racks, updatedAt: .now)
        }
        let owner = loading == nil
        loading = task
        isLoading = true
        let result = await task.result
        guard owner, loading == task else { return }
        loading = nil
        isLoading = false
        switch result {
        case .success(let fresh):
            snapshot = fresh
            error = nil
            save(fresh)
        case .failure(APIError.sessionExpired):
            onSessionExpired()
        case .failure(let failure):
            error = failure.localizedDescription
        }
    }

    func clear() {
        loading?.cancel()
        loading = nil
        isLoading = false
        snapshot = nil
        error = nil
        try? FileManager.default.removeItem(at: file)
    }

    private func save(_ snapshot: CellarSnapshot) {
        try? FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? JSONEncoder().encode(snapshot).write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }

    // MARK: Emplacements

    /// « Casier nord : B3, B4 », puis le texte libre. Même repérage que le web (rangée en lettre, colonne en chiffre).
    func locations(of wine: Wine) -> [String] {
        let names = Dictionary((snapshot?.racks ?? []).map { ($0.id, $0.name) }, uniquingKeysWith: { a, _ in a })
        var slots: [String: [(Int, Int)]] = [:]
        var texts: [String: Int] = [:]
        for bottle in wine.bottles {
            switch bottle.location ?? .text(BottleLocation.unsorted) {
            case .slot(let rackId, let x, let y): slots[names[rackId] ?? "Casier inconnu", default: []].append((y, x))
            case .text(let text): texts[text.nilIfBlank ?? BottleLocation.unsorted, default: 0] += 1
            }
        }
        return slots.sorted { $0.key.localizedStandardCompare($1.key) == .orderedAscending }.map { name, cells in
            "\(name) : " + cells.sorted { $0 < $1 }.map { Self.cell(row: $0.0, column: $0.1) }.joined(separator: ", ")
        } + texts.sorted { $0.key < $1.key }.map { $0.value > 1 ? "\($0.key) (\($0.value))" : $0.key }
    }

    static func cell(row: Int, column: Int) -> String {
        let letter = UnicodeScalar(65 + max(row, 0)).map { String(Character($0)) } ?? "?"
        return "\(letter)\(column + 1)"
    }
}

// MARK: Filtre et tri de la liste

struct CellarFilter: Equatable {
    enum Sort: String, CaseIterable, Identifiable {
        case drinkFirst = "À boire d'abord", name = "Nom", vintage = "Millésime"
        var id: String { rawValue }
    }

    var search = ""
    var type: WineType?
    var onlyReady = false
    var sort = Sort.drinkFirst

    func apply(to wines: [Wine], now: Date = .now) -> [Wine] {
        let words = search.folded.split(separator: " ")
        let kept = wines.filter { wine in
            guard type == nil || wine.type == type else { return false }
            if onlyReady {
                guard let state = Peak(wine, now: now)?.state, state != .keep else { return false }
            }
            guard !words.isEmpty else { return true }
            let text = wine.searchText
            return words.allSatisfy { text.contains($0) }
        }
        let byName: (Wine, Wine) -> Bool = {
            let order = $0.title.localizedStandardCompare($1.title)
            return order == .orderedSame ? ($0.vintage ?? 0) < ($1.vintage ?? 0) : order == .orderedAscending
        }
        func sorted(by key: (Wine) -> Int) -> [Wine] {
            kept.map { ($0, key($0)) }.sorted { $0.1 == $1.1 ? byName($0.0, $1.0) : $0.1 < $1.1 }.map(\.0)
        }
        switch sort {
        case .name: return kept.sorted(by: byName)
        case .vintage: return sorted { $0.vintage ?? .max }
        case .drinkFirst: return sorted { Peak($0, now: now)?.end ?? .max }
        }
    }
}
