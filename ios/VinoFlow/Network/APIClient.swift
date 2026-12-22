// Client de l'API VinoFlow. Acteur : un seul renouvellement de session à la fois, car le
// serveur révoque toute la session si un jeton de renouvellement est présenté deux fois.

import Foundation

enum APIError: LocalizedError, Equatable {
    case invalidURL
    case sessionExpired
    case rateLimited
    case unreachable
    case timeout
    case server(Int, String?)
    case unreadable

    var errorDescription: String? {
        switch self {
        case .invalidURL: "Adresse invalide. Exemple : https://vin.exemple.fr"
        case .sessionExpired: "Session expirée. Reconnectez-vous."
        case .rateLimited: "Trop de demandes. Réessayez dans quelques minutes."
        case .unreachable: "Serveur injoignable. Vérifiez la connexion."
        case .timeout: "Le serveur met trop de temps à répondre. Réessayez."
        case .server(let code, let message): message ?? "Erreur du serveur (\(code))."
        case .unreadable: "Réponse illisible. Vérifiez l'adresse du serveur."
        }
    }
}

actor APIClient {
    private let store: SessionStoring
    private let http: URLSession
    private var session: Session?
    private var refreshing: Task<Session, Error>?

    init(store: SessionStoring = KeychainSessionStore(), http: URLSession = APIClient.makeHTTP()) {
        self.store = store
        self.http = http
        session = store.load()
    }

    /// Sans cache HTTP : les réponses de l'API ne doivent pas traîner sur le disque.
    static func makeHTTP() -> URLSession {
        let c = URLSessionConfiguration.ephemeral
        c.requestCachePolicy = .reloadIgnoringLocalCacheData
        return URLSession(configuration: c)
    }

    // MARK: Session

    /// « vin.exemple.fr/ » → https://vin.exemple.fr ; http seulement s'il est écrit.
    static func normalize(_ raw: String) -> URL? {
        var text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return nil }
        if !text.contains("://") { text = "https://" + text }
        guard let parts = URLComponents(string: text), let scheme = parts.scheme?.lowercased(),
              ["http", "https"].contains(scheme), let host = parts.host, !host.isEmpty else { return nil }
        var clean = URLComponents()
        clean.scheme = scheme
        clean.host = host
        clean.port = parts.port
        return clean.url
    }

    func login(server: String, email: String, password: String) async throws {
        guard let baseURL = Self.normalize(server) else { throw APIError.invalidURL }
        let body = try JSONEncoder().encode(["email": email, "password": password])
        let (data, status) = try await send(Self.request(baseURL, "POST", "auth/login", body: body))
        guard status == 200 else { throw Self.failure(status, data) }
        save(try Self.decodeSession(data, baseURL: baseURL))
    }

    func logout() async {
        let old = session
        save(nil)
        guard let old, let body = try? JSONEncoder().encode(["refresh_token": old.refreshToken]) else { return }
        _ = try? await send(Self.request(old.baseURL, "POST", "auth/logout", body: body, timeout: 5))
    }

    private func save(_ value: Session?) {
        session = value
        store.save(value)
    }

    /// Session valable au moins encore 30 s, renouvelée au besoin.
    private func validSession(rejected token: String? = nil) async throws -> Session {
        guard let current = session else { throw APIError.sessionExpired }
        if current.accessToken != token, current.expiresAt.timeIntervalSinceNow > 30 { return current }
        if let refreshing { return try await refreshing.value }
        // Tâche indépendante : l'annulation d'une recherche ne doit pas perdre le nouveau jeton.
        let task = Task { try await self.refresh(current) }
        refreshing = task
        defer { refreshing = nil }
        return try await task.value
    }

    private func refresh(_ old: Session) async throws -> Session {
        let body = try JSONEncoder().encode(["refresh_token": old.refreshToken])
        let (data, status) = try await send(Self.request(old.baseURL, "POST", "auth/refresh", body: body))
        // Déconnexion pendant l'appel : ne pas ressusciter la session.
        guard session?.refreshToken == old.refreshToken else { throw APIError.sessionExpired }
        if status == 401 {
            save(nil)
            throw APIError.sessionExpired
        }
        guard status == 200 else { throw Self.failure(status, data) }
        let next = try Self.decodeSession(data, baseURL: old.baseURL)
        save(next)
        return next
    }

    // MARK: Routes

    func wines() async throws -> [Wine] { try await get("wines", timeout: 30) }
    func racks() async throws -> [Rack] { try await get("racks") }

    func quickPairing(dish: String) async throws -> QuickResponse {
        try await get("sommelier/quick", query: [URLQueryItem(name: "dish", value: dish)])
    }

    /// Le proxy coupe à 60 s : attendre un peu plus pour recevoir sa réponse.
    func pairing(dish: String) async throws -> PairResponse {
        try decode(await authorized("POST", "sommelier/pair", body: JSONEncoder().encode(["dish": dish]), timeout: 65))
    }

    private func get<T: Decodable>(_ path: String, query: [URLQueryItem] = [], timeout: TimeInterval = 15) async throws -> T {
        try decode(await authorized("GET", path, query: query, timeout: timeout))
    }

    // MARK: Transport

    private func authorized(_ method: String, _ path: String, query: [URLQueryItem] = [], body: Data? = nil, timeout: TimeInterval) async throws -> Data {
        var current = try await validSession()
        for attempt in 0...1 {
            var request = Self.request(current.baseURL, method, path, query: query, body: body, timeout: timeout)
            request.setValue("Bearer \(current.accessToken)", forHTTPHeaderField: "Authorization")
            let (data, status) = try await send(request)
            if status == 401, attempt == 0 {
                current = try await validSession(rejected: current.accessToken)
                continue
            }
            guard (200..<300).contains(status) else { throw Self.failure(status, data) }
            return data
        }
        throw APIError.sessionExpired
    }

    private static func request(_ baseURL: URL, _ method: String, _ path: String, query: [URLQueryItem] = [], body: Data? = nil, timeout: TimeInterval = 15) -> URLRequest {
        var url = baseURL.appending(path: "api/\(path)")
        if !query.isEmpty { url.append(queryItems: query) }
        var request = URLRequest(url: url, timeoutInterval: timeout)
        request.httpMethod = method
        request.httpBody = body
        if body != nil { request.setValue("application/json", forHTTPHeaderField: "Content-Type") }
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        return request
    }

    private func send(_ request: URLRequest) async throws -> (Data, Int) {
        do {
            let (data, response) = try await http.data(for: request)
            return (data, (response as? HTTPURLResponse)?.statusCode ?? 0)
        } catch let error as URLError {
            switch error.code {
            case .cancelled: throw CancellationError()
            case .timedOut: throw APIError.timeout
            default: throw APIError.unreachable
            }
        }
    }

    private func decode<T: Decodable>(_ data: Data) throws -> T {
        do { return try JSONDecoder().decode(T.self, from: data) } catch { throw APIError.unreadable }
    }

    private static func decodeSession(_ data: Data, baseURL: URL) throws -> Session {
        struct Payload: Decodable {
            struct User: Decodable { let email: String }
            let user: User
            let access_token: String
            let refresh_token: String
            let expires_in: Double
        }
        guard let p = try? JSONDecoder().decode(Payload.self, from: data) else { throw APIError.unreadable }
        return Session(baseURL: baseURL, email: p.user.email, accessToken: p.access_token,
                       refreshToken: p.refresh_token, expiresAt: .now.addingTimeInterval(p.expires_in))
    }

    private static func failure(_ status: Int, _ data: Data) -> APIError {
        struct Payload: Decodable { let msg: String?; let error: String? }
        let payload = try? JSONDecoder().decode(Payload.self, from: data)
        switch status {
        case 429: return .rateLimited
        case 502, 503: return .unreachable
        case 504: return .timeout
        // Les champs « error » du serveur sont techniques et en anglais ; « msg » s'adresse à l'utilisateur.
        default: return .server(status, payload?.msg)
        }
    }
}
