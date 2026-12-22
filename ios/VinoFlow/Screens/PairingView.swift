import SwiftUI

struct PairingView: View {
    @Environment(AppModel.self) private var model
    @State private var text = ""
    @FocusState private var focused: Bool

    /// Plats reconnus par le serveur, donc servis sans attendre l'IA.
    private static let ideas = ["Poulet rôti", "Entrecôte", "Saumon", "Risotto", "Pizza", "Raclette"]

    private var pairing: PairingModel { model.pairing }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 24) {
                    field
                    content
                }
                .padding()
            }
            .scrollDismissesKeyboard(.interactively)
            .navigationTitle("Quel plat ?")
            .navigationDestination(for: Wine.self) { WineDetailView(wine: $0) }
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) { AccountMenu() }
                // Le clavier s'ouvre au lancement et cache les onglets.
                ToolbarItem(placement: .keyboard) {
                    Button("Voir la cave") {
                        focused = false
                        model.tab = .cellar
                    }
                }
            }
        }
        .onAppear {
            // Ouvrir l'app, taper le plat : rien d'autre à toucher.
            if pairing.phase == .idle { focused = true }
        }
        .onChange(of: pairing.dish, initial: true) { _, dish in
            if !dish.isEmpty { text = dish }
        }
    }

    private var field: some View {
        HStack(spacing: 8) {
            TextField("Magret aux cerises, curry…", text: $text)
                .font(.title3)
                .focused($focused)
                .submitLabel(.search)
                .onSubmit { if text.nilIfBlank != nil { search(text) } }
            if !text.isEmpty {
                Button("Effacer", systemImage: "xmark.circle.fill") {
                    text = ""
                    pairing.reset()
                    focused = true
                }
                .labelStyle(.iconOnly)
                .foregroundStyle(.secondary)
                .frame(minWidth: 44, minHeight: 44)
            }
        }
        .padding(.leading, 16)
        .frame(minHeight: 56)
        .background(Color(.secondarySystemBackground), in: .rect(cornerRadius: 14))
    }

    @ViewBuilder private var content: some View {
        switch pairing.phase {
        case .idle:
            starters
        case .searching(let usingAI):
            HStack(spacing: 12) {
                ProgressView()
                Text(usingAI ? "Le sommelier parcourt la cave. Comptez jusqu'à une minute." : "Recherche…")
                    .foregroundStyle(.secondary)
            }
            .accessibilityElement(children: .combine)
        case .failed(let message):
            VStack(alignment: .leading, spacing: 12) {
                Text(message)
                Button("Réessayer") { pairing.retry() }.buttonStyle(.borderedProminent)
                if !model.cellar.wines.isEmpty {
                    Button("Voir la cave") { model.tab = .cellar }
                }
            }
        case .done(let result):
            PairingResultView(result: result) { search(result.dish, forceAI: true) }
        }
    }

    private var starters: some View {
        VStack(alignment: .leading, spacing: 4) {
            Button { search("") } label: {
                Label("Surprends-moi", systemImage: "sparkles").frame(maxWidth: .infinity, minHeight: 36)
            }
            .buttonStyle(.bordered)
            .padding(.bottom, 16)
            Text(pairing.recents.isEmpty ? "Idées" : "Récents").font(.headline)
            ForEach(pairing.recents.isEmpty ? Self.ideas : pairing.recents, id: \.self) { dish in
                Button { search(dish) } label: {
                    Text(dish).frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).contentShape(.rect)
                }
                .buttonStyle(.plain)
                Divider()
            }
        }
    }

    private func search(_ dish: String, forceAI: Bool = false) {
        focused = false
        text = dish
        pairing.search(dish, forceAI: forceAI)
    }
}

private struct PairingResultView: View {
    let result: Pairing
    let askSommelier: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 24) {
            if result.isEmpty {
                Text("Aucun vin de la cave ne convient vraiment à ce plat.")
            }
            ForEach(Array(result.suggestions.enumerated()), id: \.element.id) { index, suggestion in
                if index > 0 { Divider() }
                SuggestionView(suggestion: suggestion, isFirst: index == 0)
            }
            if let advice = result.advice {
                Text(advice).font(.callout).foregroundStyle(.secondary)
            }
            if !result.alternatives.isEmpty {
                VStack(alignment: .leading, spacing: 16) {
                    Text("Aussi possible").font(.headline)
                    ForEach(result.alternatives) { SuggestionView(suggestion: $0, isFirst: false) }
                }
            }
            if result.source == .prepared {
                Button(action: askSommelier) {
                    Text("Demander au sommelier").frame(maxWidth: .infinity, minHeight: 36)
                }
                .buttonStyle(.bordered)
                .accessibilityHint("Réponse plus détaillée, jusqu'à une minute")
            }
        }
    }
}

private struct SuggestionView: View {
    @Environment(AppModel.self) private var model
    let suggestion: Suggestion
    let isFirst: Bool

    var body: some View {
        if let wine = model.cellar.wine(suggestion.wineId) {
            NavigationLink(value: wine) {
                card(title: wine.vintage.map { "\(wine.title) \($0)" } ?? wine.title, producer: wine.producer,
                     type: wine.type, locations: model.cellar.locations(of: wine))
            }
            .buttonStyle(.plain)
        } else {
            card(title: suggestion.fallbackTitle ?? "Vin absent de la copie locale", producer: suggestion.fallbackProducer,
                 type: suggestion.fallbackType, locations: [suggestion.fallbackLocation].compactMap { $0 })
        }
    }

    private func card(title: String, producer: String?, type: WineType?, locations: [String]) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            if !suggestion.heading.isEmpty {
                Text(suggestion.heading).font(.subheadline.weight(.semibold)).foregroundStyle(.tint)
            }
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                TypeDot(type: type)
                VStack(alignment: .leading, spacing: 2) {
                    Text(title).font(isFirst ? .title2.weight(.semibold) : .headline)
                    if let producer = producer?.nilIfBlank { Text(producer).foregroundStyle(.secondary) }
                }
            }
            ForEach(locations, id: \.self) { LocationLabel(text: $0).font(isFirst ? .headline : .subheadline) }
            if !suggestion.reason.isEmpty { Text(suggestion.reason).font(.callout) }
            if let service = suggestion.service {
                Label(service, systemImage: "info.circle").font(.footnote).foregroundStyle(.secondary)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .contentShape(.rect)
    }
}

/// Compte connecté et déconnexion.
struct AccountMenu: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        Menu("Compte", systemImage: "person.crop.circle") {
            if let account = model.account {
                Section("\(account.email)\n\(account.baseURL.host() ?? "")") {
                    Button("Se déconnecter", systemImage: "rectangle.portrait.and.arrow.right", role: .destructive) {
                        Task { await model.logout() }
                    }
                }
            }
        }
    }
}
