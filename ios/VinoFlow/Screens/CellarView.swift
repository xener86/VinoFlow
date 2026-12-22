import SwiftUI

struct CellarView: View {
    @Environment(AppModel.self) private var model
    @State private var filter = CellarFilter()

    private var cellar: CellarStore { model.cellar }

    var body: some View {
        let wines = filter.apply(to: cellar.wines)
        NavigationStack {
            List {
                if !cellar.wines.isEmpty {
                    filterBar.listRowInsets(EdgeInsets()).listRowSeparator(.hidden)
                }
                if let error = cellar.error {
                    Label(staleNotice(error), systemImage: "wifi.slash").font(.footnote).foregroundStyle(.secondary)
                }
                if !wines.isEmpty {
                    Section(countLabel(wines)) {
                        ForEach(wines) { wine in
                            NavigationLink(value: wine) { WineRow(wine: wine, locations: cellar.locations(of: wine)) }
                        }
                    }
                }
            }
            .listStyle(.plain)
            .overlay { if wines.isEmpty { empty } }
            .refreshable { await cellar.refresh() }
            .searchable(text: $filter.search, placement: .navigationBarDrawer(displayMode: .always), prompt: "Nom, domaine, région, cépage")
            .autocorrectionDisabled()
            .navigationTitle("Cave")
            .navigationBarTitleDisplayMode(.inline)
            .navigationDestination(for: Wine.self) { WineDetailView(wine: $0) }
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Menu("Trier", systemImage: "arrow.up.arrow.down") {
                        Picker("Trier", selection: $filter.sort) {
                            ForEach(CellarFilter.Sort.allCases) { Text($0.rawValue).tag($0) }
                        }
                    }
                }
                ToolbarItem(placement: .topBarTrailing) { AccountMenu() }
            }
        }
    }

    private var filterBar: some View {
        let types = WineType.allCases.filter { type in cellar.wines.contains { $0.type == type } }
        return ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                chip("Prêts à boire", isOn: filter.onlyReady) { filter.onlyReady.toggle() }
                ForEach(types) { type in
                    chip(type.label, isOn: filter.type == type) { filter.type = filter.type == type ? nil : type }
                }
            }
            .padding(.horizontal)
        }
    }

    private func chip(_ label: String, isOn: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(label)
                .font(.subheadline.weight(isOn ? .semibold : .regular))
                .padding(.horizontal, 14)
                .frame(minHeight: 36)
                .background(isOn ? AnyShapeStyle(.tint) : AnyShapeStyle(Color(.secondarySystemBackground)), in: .capsule)
                .foregroundStyle(isOn ? .white : .primary)
                .frame(minHeight: 44)
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(isOn ? .isSelected : [])
    }

    @ViewBuilder private var empty: some View {
        if cellar.isLoading, cellar.snapshot == nil {
            ProgressView("Chargement de la cave…")
        } else if cellar.snapshot == nil {
            ContentUnavailableView {
                Label("Cave indisponible", systemImage: "wifi.slash")
            } description: {
                Text(cellar.error ?? "")
            } actions: {
                Button("Réessayer") { Task { await cellar.refresh() } }
            }
        } else if cellar.wines.isEmpty {
            ContentUnavailableView("Aucune bouteille en cave", systemImage: "wineglass")
        } else {
            ContentUnavailableView {
                Label("Aucun vin trouvé", systemImage: "magnifyingglass")
            } actions: {
                Button("Effacer les filtres") { filter = CellarFilter(sort: filter.sort) }
            }
        }
    }

    private func countLabel(_ wines: [Wine]) -> String {
        let bottles = wines.reduce(0) { $0 + $1.bottles.count }
        return "\(wines.count) vin\(wines.count > 1 ? "s" : ""), \(bottles) bouteille\(bottles > 1 ? "s" : "")"
    }

    private func staleNotice(_ error: String) -> String {
        guard let date = cellar.snapshot?.updatedAt else { return error }
        return "\(error) Cave du \(date.formatted(.dateTime.day().month().hour().minute().locale(Locale(identifier: "fr_FR"))))."
    }
}

private struct WineRow: View {
    let wine: Wine
    let locations: [String]

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 10) {
            TypeDot(type: wine.type)
            VStack(alignment: .leading, spacing: 3) {
                Text(wine.title).font(.headline)
                Text([wine.producer?.nilIfBlank, wine.vintageLabel].compactMap { $0 }.joined(separator: ", "))
                    .font(.subheadline).foregroundStyle(.secondary)
                if let first = locations.first {
                    LocationLabel(text: locations.count > 1 ? "\(first) et ailleurs" : first).font(.subheadline).lineLimit(1)
                }
                if let peak = Peak(wine) {
                    Text(peak.state.label).font(.footnote.weight(.medium)).foregroundStyle(peak.state.color)
                }
            }
            Spacer(minLength: 8)
            Text("\(wine.bottles.count)")
                .font(.title3.monospacedDigit())
                .accessibilityLabel("\(wine.bottles.count) bouteille\(wine.bottles.count > 1 ? "s" : "")")
        }
        .accessibilityElement(children: .combine)
    }
}

struct WineDetailView: View {
    @Environment(AppModel.self) private var model
    let wine: Wine

    var body: some View {
        // Version à jour si la cave a été rafraîchie depuis l'ouverture de la fiche.
        let wine = model.cellar.wine(wine.id) ?? wine
        List {
            Section {
                VStack(alignment: .leading, spacing: 4) {
                    Text(wine.title).font(.title2.weight(.semibold))
                    if let producer = wine.producer?.nilIfBlank { Text(producer).foregroundStyle(.secondary) }
                }
                LabeledContent("Millésime", value: wine.vintageLabel)
                if let type = wine.type { LabeledContent("Couleur", value: type.label) }
                if !wine.origin.isEmpty { LabeledContent("Origine", value: wine.origin) }
                if let grapes = wine.grapeVarieties, !grapes.isEmpty {
                    LabeledContent("Cépages", value: grapes.joined(separator: ", "))
                }
            }
            Section("En cave : \(wine.bottles.count) bouteille\(wine.bottles.count > 1 ? "s" : "")") {
                ForEach(model.cellar.locations(of: wine), id: \.self) { LocationLabel(text: $0) }
            }
            if let peak = Peak(wine) {
                Section("Apogée") {
                    LabeledContent(peak.estimated ? "Fenêtre estimée" : "Fenêtre", value: "\(String(peak.start)) à \(String(peak.end))")
                    Text(peak.state.label).foregroundStyle(peak.state.color)
                }
            }
            if let text = wine.sensoryDescription?.nilIfBlank {
                Section("Dégustation") { Text(text) }
            }
            if let dishes = wine.suggestedFoodPairings, !dishes.isEmpty {
                Section("Avec") { ForEach(dishes.uniqued(), id: \.self) { Text($0) } }
            }
        }
        .navigationBarTitleDisplayMode(.inline)
    }
}
