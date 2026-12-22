// Réponses des deux routes d'accord, ramenées à une même forme pour l'écran.

import Foundation

/// GET /api/sommelier/quick : accords préparés la nuit, sans IA.
struct QuickResponse: Decodable {
    struct Pick: Decodable {
        let slot: String
        let wineId: String
        let wine: String
        let producer: String?
        let vintage: Int?
        let type: WineType?
        let reason: String
        let dish: String
        let tasteFirst: Bool
        let location: String?
    }
    struct Family: Decodable { let label: String }

    let ready: Bool
    let surprise: Bool
    let family: Family?
    let picks: [Pick]
}

/// POST /api/sommelier/pair : accord de l'IA sur toute la cave. Clés des choix en snake_case.
struct PairResponse: Decodable {
    struct Pick: Decodable {
        let wineId: String
        let reason: String?
        let serviceTempC: Double?
        let decantMinutes: Double?

        private enum CodingKeys: String, CodingKey {
            case wineId = "wine_id", reason, serviceTempC = "service_temp_c", decantMinutes = "decant_minutes"
        }
    }
    struct Picks: Decodable {
        let safe: Pick?
        let personal: Pick?
        let creative: Pick?
        let alternatives: [Pick]?
        let globalAdvice: String?

        private enum CodingKeys: String, CodingKey {
            case safe, personal, creative, alternatives, globalAdvice = "global_advice"
        }
    }
    let picks: Picks
}

struct Suggestion: Identifiable, Equatable {
    let wineId: String
    let heading: String
    let reason: String
    /// Libellés de secours quand le vin n'est pas (encore) dans la cave en cache.
    var fallbackTitle: String?
    var fallbackProducer: String?
    var fallbackType: WineType?
    var fallbackLocation: String?
    var service: String?

    var id: String { wineId }
}

struct Pairing: Equatable {
    enum Source { case prepared, sommelier }

    let dish: String
    let source: Source
    let suggestions: [Suggestion]
    let alternatives: [Suggestion]
    let advice: String?

    var isEmpty: Bool { suggestions.isEmpty && alternatives.isEmpty }

    /// nil si le serveur n'a rien de préparé pour ce plat : l'accord IA prend le relais.
    init?(dish: String, quick: QuickResponse) {
        guard quick.ready, !quick.picks.isEmpty else { return nil }
        self.dish = dish
        source = .prepared
        suggestions = quick.picks.map { p in
            let heading = switch p.slot {
            case "sure": "Le plus sûr"
            case "now": "À ouvrir maintenant"
            default: "Autre idée"
            }
            return Suggestion(
                wineId: p.wineId,
                heading: quick.surprise ? "\(heading), avec : \(p.dish)" : heading,
                reason: p.reason,
                fallbackTitle: [p.wine, p.vintage.map(String.init)].compactMap { $0 }.joined(separator: " "),
                fallbackProducer: p.producer, fallbackType: p.type, fallbackLocation: p.location,
                service: p.tasteFirst ? "Apogée dépassée : goûtez avant de servir" : nil
            )
        }
        alternatives = []
        advice = nil
    }

    init(dish: String, pair: PairResponse) {
        self.dish = dish
        source = .sommelier
        let p = pair.picks
        suggestions = [("Le plus sûr", p.safe), ("Selon vos goûts", p.personal), ("Plus audacieux", p.creative)]
            .compactMap { heading, pick in pick.map { Self.suggestion($0, heading: heading) } }
        alternatives = (p.alternatives ?? []).map { Self.suggestion($0, heading: "") }
        advice = p.globalAdvice?.nilIfBlank
    }

    private static func suggestion(_ pick: PairResponse.Pick, heading: String) -> Suggestion {
        var service: [String] = []
        if let t = pick.serviceTempC { service.append("Servir à \(Int(t.rounded())) °C") }
        if let d = pick.decantMinutes, d > 0 { service.append("carafer \(Int(d.rounded())) min") }
        return Suggestion(wineId: pick.wineId, heading: heading, reason: pick.reason ?? "",
                          service: service.isEmpty ? nil : service.joined(separator: ", "))
    }
}
