// Session VinoFlow (adresse, compte, jetons), gardée dans le trousseau de l'iPhone.

import Foundation
import Security

struct Session: Codable, Equatable {
    var baseURL: URL
    var email: String
    var accessToken: String
    var refreshToken: String
    var expiresAt: Date
}

protocol SessionStoring: Sendable {
    func load() -> Session?
    func save(_ session: Session?)
}

struct KeychainSessionStore: SessionStoring {
    private var query: [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "com.xavier.vinoflow",
            kSecAttrAccount as String: "session",
        ]
    }

    func load() -> Session? {
        var q = query
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &result) == errSecSuccess, let data = result as? Data else { return nil }
        return try? JSONDecoder().decode(Session.self, from: data)
    }

    func save(_ session: Session?) {
        guard let session, let data = try? JSONEncoder().encode(session) else {
            SecItemDelete(query as CFDictionary)
            return
        }
        let values: [String: Any] = [
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
        ]
        if SecItemUpdate(query as CFDictionary, values as CFDictionary) == errSecItemNotFound {
            SecItemAdd(query.merging(values) { $1 } as CFDictionary, nil)
        }
    }
}
