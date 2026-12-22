// Modèles lus depuis l'API VinoFlow (clés camelCase). Seuls les champs affichés sont décodés.

import Foundation

enum WineType: String, Codable, CaseIterable, Identifiable {
    case red = "RED", white = "WHITE", rose = "ROSE", sparkling = "SPARKLING", dessert = "DESSERT", fortified = "FORTIFIED"

    var id: String { rawValue }

    var label: String {
        switch self {
        case .red: "Rouge"
        case .white: "Blanc"
        case .rose: "Rosé"
        case .sparkling: "Bulles"
        case .dessert: "Moelleux"
        case .fortified: "Muté"
        }
    }
}

/// Emplacement d'une bouteille : case d'un casier, ou texte libre (« Non trié »).
enum BottleLocation: Codable, Hashable {
    case slot(rackId: String, x: Int, y: Int)
    case text(String)

    private enum Keys: String, CodingKey { case rackId, x, y }

    static let unsorted = "Non trié"

    init(from decoder: Decoder) throws {
        if let text = try? decoder.singleValueContainer().decode(String.self) {
            self = .text(text)
        } else if let c = try? decoder.container(keyedBy: Keys.self),
                  let rackId = try? c.decode(String.self, forKey: .rackId),
                  let x = try? c.decode(Int.self, forKey: .x), let y = try? c.decode(Int.self, forKey: .y) {
            self = .slot(rackId: rackId, x: x, y: y)
        } else {
            self = .text(Self.unsorted)
        }
    }

    func encode(to encoder: Encoder) throws {
        switch self {
        case .text(let text):
            var c = encoder.singleValueContainer()
            try c.encode(text)
        case .slot(let rackId, let x, let y):
            var c = encoder.container(keyedBy: Keys.self)
            try c.encode(rackId, forKey: .rackId)
            try c.encode(x, forKey: .x)
            try c.encode(y, forKey: .y)
        }
    }
}

struct Bottle: Codable, Hashable, Identifiable {
    let id: String
    let location: BottleLocation?
    let isConsumed: Bool?
}

struct Rack: Codable, Hashable, Identifiable {
    let id: String
    let name: String
}

struct Wine: Codable, Hashable, Identifiable {
    let id: String
    let name: String
    let cuvee: String?
    let producer: String?
    let vintage: Int?
    let region: String?
    let appellation: String?
    let country: String?
    let type: WineType?
    let format: String?
    let grapeVarieties: [String]?
    let sensoryDescription: String?
    let suggestedFoodPairings: [String]?
    let isFavorite: Bool?
    let peakStart: Int?
    let peakEnd: Int?
    var bottles: [Bottle]

    var inStock: [Bottle] { bottles.filter { $0.isConsumed != true } }

    var title: String {
        guard let cuvee, !cuvee.isEmpty, cuvee != name else { return name }
        return "\(name) \(cuvee)"
    }

    /// « 2019 » ou « Sans millésime ».
    var vintageLabel: String { vintage.map(String.init) ?? "Sans millésime" }

    var origin: String {
        [appellation, region].compactMap { $0?.nilIfBlank }.uniqued().joined(separator: ", ")
    }

    /// Texte comparé à la recherche, sans accents ni majuscules.
    var searchText: String {
        ([name, cuvee, producer, region, appellation, country, vintage.map(String.init), type?.label].compactMap { $0 }
            + (grapeVarieties ?? [])).joined(separator: " ").folded
    }
}

extension String {
    var folded: String { folding(options: [.diacriticInsensitive, .caseInsensitive], locale: Locale(identifier: "fr_FR")) }
    var nilIfBlank: String? { trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : self }
}

extension Array where Element: Hashable {
    func uniqued() -> [Element] {
        var seen = Set<Element>()
        return filter { seen.insert($0).inserted }
    }
}
