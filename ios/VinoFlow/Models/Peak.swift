// État de garde d'un vin. Même règle que le serveur : backend/src/notifications/classify.js
// et backend/src/sommelier/peakWindow.js (à garder alignés).

import Foundation

struct Peak: Equatable {
    enum State: Equatable {
        case keep, ready, closing, past

        var label: String {
            switch self {
            case .keep: "À garder"
            case .ready: "Prêt à boire"
            case .closing: "À boire vite"
            case .past: "Apogée dépassée"
            }
        }
    }

    let state: State
    let start: Int
    let end: Int
    /// Fenêtre déduite du millésime et de la couleur, faute d'apogée enregistrée.
    let estimated: Bool

    init?(_ wine: Wine, now: Date = .now, calendar: Calendar = .current) {
        if let s = wine.peakStart, let e = wine.peakEnd, s > 0, e > 0 {
            (start, end, estimated) = (s, e, false)
        } else if let vintage = wine.vintage, vintage > 0, let type = wine.type {
            let wait = type == .red ? 5 : type == .white ? 2 : 1
            (start, end, estimated) = (vintage + wait, vintage + wait + 5, true)
        } else {
            return nil
        }
        let year = calendar.component(.year, from: now)
        // Mois restants, mois courant inclus, jusqu'au 31/12 de la dernière année.
        let monthsLeft = (end - year) * 12 + (12 - calendar.component(.month, from: now)) + 1
        if year > end { state = .past }
        else if monthsLeft <= 12 { state = .closing }
        else if year >= start { state = .ready }
        else { state = .keep }
    }
}
