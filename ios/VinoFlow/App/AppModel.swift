import Foundation
import Observation

@MainActor @Observable
final class AppModel {
    enum Tab { case pairing, cellar }

    static let shared = AppModel()

    private(set) var account: Session?
    private(set) var loginNotice: String?
    var tab = Tab.pairing
    let cellar: CellarStore
    let pairing: PairingModel
    @ObservationIgnored private let api: APIClient

    init(store: SessionStoring = KeychainSessionStore()) {
        // Le trousseau survit à la désinstallation : une app fraîchement installée repart déconnectée.
        if !UserDefaults.standard.bool(forKey: "installed") {
            store.save(nil)
            UserDefaults.standard.set(true, forKey: "installed")
        }
        let api = APIClient(store: store)
        self.api = api
        cellar = CellarStore(api: api)
        pairing = PairingModel(api: api)
        account = store.load()
        sessionStore = store
        cellar.onSessionExpired = { [weak self] in self?.expire() }
        pairing.onSessionExpired = { [weak self] in self?.expire() }
    }

    @ObservationIgnored private let sessionStore: SessionStoring
    var lastServer: String { UserDefaults.standard.string(forKey: "server") ?? "" }
    var lastEmail: String { UserDefaults.standard.string(forKey: "email") ?? "" }

    func login(server: String, email: String, password: String) async throws {
        try await api.login(server: server, email: email, password: password)
        account = sessionStore.load()
        loginNotice = nil
        if let account {
            UserDefaults.standard.set(account.baseURL.absoluteString, forKey: "server")
            UserDefaults.standard.set(account.email, forKey: "email")
        }
        await cellar.refresh()
    }

    func logout() async {
        account = nil
        loginNotice = nil
        cellar.clear()
        pairing.clear()
        await api.logout()
    }

    /// Lancement d'une recherche depuis Siri ou Raccourcis.
    func open(dish: String) {
        tab = .pairing
        pairing.search(dish)
    }

    private func expire() {
        guard account != nil else { return }
        account = nil
        loginNotice = APIError.sessionExpired.localizedDescription
    }
}
