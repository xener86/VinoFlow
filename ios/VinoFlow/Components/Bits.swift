import SwiftUI

extension WineType {
    var color: Color {
        switch self {
        case .red: Color(red: 0.50, green: 0.11, blue: 0.11)
        case .white: Color(red: 0.86, green: 0.76, blue: 0.40)
        case .rose: Color(red: 0.91, green: 0.58, blue: 0.56)
        case .sparkling: Color(red: 0.78, green: 0.66, blue: 0.27)
        case .dessert: Color(red: 0.80, green: 0.51, blue: 0.14)
        case .fortified: Color(red: 0.36, green: 0.16, blue: 0.10)
        }
    }
}

extension Peak.State {
    var color: Color {
        switch self {
        case .keep: .secondary
        case .ready: Color(red: 0.13, green: 0.42, blue: 0.23)
        case .closing: Color(red: 0.65, green: 0.32, blue: 0.02)
        case .past: Color(red: 0.70, green: 0.13, blue: 0.13)
        }
    }
}

/// Pastille de la couleur du vin ; la couleur est aussi lue par VoiceOver.
struct TypeDot: View {
    let type: WineType?

    var body: some View {
        Circle()
            .fill(type?.color ?? .gray)
            .frame(width: 12, height: 12)
            .accessibilityLabel(type?.label ?? "Couleur inconnue")
    }
}

struct LocationLabel: View {
    let text: String

    var body: some View {
        // Pas de Label : dans une liste, il réserve une large colonne à l'icône.
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            Image(systemName: "mappin").foregroundStyle(.tint)
            Text(text)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("Emplacement : \(text)")
    }
}
