import XCTest
@testable import VinoFlow

// MARK: Outils

final class StubProtocol: URLProtocol {
    static let lock = NSLock()
    static var handler: ((URLRequest) -> (Int, String))?
    static var log: [String] = []

    static func reset(_ h: @escaping (URLRequest) -> (Int, String)) {
        lock.withLock { handler = h; log = [] }
    }
    static func calls(_ path: String) -> Int { lock.withLock { log.filter { $0 == path }.count } }

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func startLoading() {
        let (status, body) = Self.lock.withLock {
            Self.log.append(request.url!.path)
            return Self.handler!(request)
        }
        if status == 0 {
            client?.urlProtocol(self, didFailWithError: URLError(.notConnectedToInternet))
            return
        }
        client?.urlProtocol(self, didReceive: HTTPURLResponse(url: request.url!, statusCode: status, httpVersion: nil, headerFields: nil)!, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: Data(body.utf8))
        client?.urlProtocolDidFinishLoading(self)
    }
    override func stopLoading() {}
}

final class MemoryStore: SessionStoring, @unchecked Sendable {
    private let lock = NSLock()
    private var session: Session?
    init(_ s: Session?) { session = s }
    func load() -> Session? { lock.withLock { session } }
    func save(_ s: Session?) { lock.withLock { session = s } }
}

private func session(expiresIn seconds: Double = 900) -> Session {
    Session(baseURL: URL(string: "https://vin.test")!, email: "a@b.fr", accessToken: "old", refreshToken: "r1", expiresAt: .now.addingTimeInterval(seconds))
}

private func client(_ store: MemoryStore) -> APIClient {
    let c = URLSessionConfiguration.ephemeral
    c.protocolClasses = [StubProtocol.self]
    return APIClient(store: store, http: URLSession(configuration: c))
}

private let refreshed = #"{"user":{"id":"1","email":"a@b.fr"},"access_token":"new","refresh_token":"r2","expires_in":900}"#

private func wine(_ name: String, type: String = "RED", vintage: Int? = 2015, start: Int? = nil, end: Int? = nil, bottles: String = #"[{"id":"b","location":"Non trié","isConsumed":false}]"#) -> Wine {
    let opt = { (v: Int?) in v.map(String.init) ?? "null" }
    let json = #"{"id":"\#(name)","name":"\#(name)","producer":"Domaine Évrard","type":"\#(type)","vintage":\#(opt(vintage)),"peakStart":\#(opt(start)),"peakEnd":\#(opt(end)),"purchasePrice":"12.50","bottles":\#(bottles)}"#
    return try! JSONDecoder().decode(Wine.self, from: Data(json.utf8))
}

private func day(_ y: Int, _ m: Int) -> Date { Calendar.current.date(from: DateComponents(year: y, month: m, day: 15))! }

// MARK: Session

final class APIClientTests: XCTestCase {
    func testNormalizeServer() {
        XCTAssertEqual(APIClient.normalize(" vin.exemple.fr/ ")?.absoluteString, "https://vin.exemple.fr")
        XCTAssertEqual(APIClient.normalize("http://nas.local:5001/login")?.absoluteString, "http://nas.local:5001")
        XCTAssertNil(APIClient.normalize("ftp://x.fr"))
        XCTAssertNil(APIClient.normalize(""))
    }

    func testConcurrentCallsRefreshOnce() async throws {
        StubProtocol.reset { $0.url!.path == "/api/auth/refresh" ? (200, refreshed) : (200, "[]") }
        let store = MemoryStore(session(expiresIn: -1))
        let api = client(store)
        async let a = api.wines()
        async let b = api.racks()
        _ = try await (a, b)
        XCTAssertEqual(StubProtocol.calls("/api/auth/refresh"), 1)
        XCTAssertEqual(store.load()?.refreshToken, "r2")
    }

    func testRejectedTokenIsRefreshedAndReplayed() async throws {
        StubProtocol.reset { r in
            if r.url!.path == "/api/auth/refresh" { return (200, refreshed) }
            return r.value(forHTTPHeaderField: "Authorization") == "Bearer new" ? (200, "[]") : (401, "{}")
        }
        _ = try await client(MemoryStore(session())).racks()
        XCTAssertEqual(StubProtocol.calls("/api/racks"), 2)
    }

    func testRefusedRefreshEndsSession() async {
        StubProtocol.reset { _ in (401, "{}") }
        let store = MemoryStore(session(expiresIn: -1))
        do { _ = try await client(store).racks(); XCTFail("erreur attendue") }
        catch { XCTAssertEqual(error as? APIError, .sessionExpired) }
        XCTAssertNil(store.load())
    }

    func testOfflineRefreshKeepsSession() async {
        StubProtocol.reset { _ in (0, "") }
        let store = MemoryStore(session(expiresIn: -1))
        do { _ = try await client(store).racks(); XCTFail("erreur attendue") }
        catch { XCTAssertEqual(error as? APIError, .unreachable) }
        XCTAssertNotNil(store.load())
    }
}

// MARK: Accord

@MainActor
final class PairingTests: XCTestCase {
    private let ai = #"{"picks":{"safe":{"wine_id":"w1","reason":"Oui","service_temp_c":16,"decant_minutes":30},"personal":null,"creative":null,"alternatives":[{"wine_id":"w2","reason":"Aussi"}],"global_advice":""}}"#

    private func model() -> PairingModel {
        let defaults = UserDefaults(suiteName: "tests")!
        defaults.removePersistentDomain(forName: "tests")
        return PairingModel(api: client(MemoryStore(session())), defaults: defaults)
    }

    func testPreparedAnswerSkipsAI() async {
        StubProtocol.reset { _ in (200, #"{"ready":true,"surprise":false,"family":{"key":"canard","label":"Canard"},"picks":[{"slot":"sure","wineId":"w1","wine":"Madiran","producer":null,"vintage":2016,"type":"RED","score":3,"reason":"Tanins","dish":"Canard","tasteFirst":false,"location":"Nord"}]}"#) }
        let m = model()
        await m.search("magret").value
        guard case .done(let p) = m.phase else { return XCTFail("\(m.phase)") }
        XCTAssertEqual(p.source, .prepared)
        XCTAssertEqual(p.suggestions.first?.heading, "Le plus sûr")
        XCTAssertEqual(p.suggestions.first?.fallbackTitle, "Madiran 2016")
        XCTAssertEqual(StubProtocol.calls("/api/sommelier/pair"), 0)
    }

    func testUnknownDishFallsBackToAI() async {
        let ai = ai
        StubProtocol.reset { $0.url!.path.hasSuffix("quick") ? (200, #"{"ready":false,"surprise":false,"family":null,"picks":[]}"#) : (200, ai) }
        let m = model()
        await m.search("poulet aux morilles").value
        guard case .done(let p) = m.phase else { return XCTFail("\(m.phase)") }
        XCTAssertEqual(p.source, .sommelier)
        XCTAssertEqual(p.suggestions.map(\.wineId), ["w1"])
        XCTAssertEqual(p.suggestions.first?.service, "Servir à 16 °C, carafer 30 min")
        XCTAssertEqual(p.alternatives.map(\.wineId), ["w2"])
        XCTAssertNil(p.advice)
    }

    func testOfflineFailsWithoutTryingAI() async {
        StubProtocol.reset { _ in (0, "") }
        let m = model()
        await m.search("magret").value
        XCTAssertEqual(m.phase, .failed(APIError.unreachable.localizedDescription))
        XCTAssertEqual(StubProtocol.calls("/api/sommelier/pair"), 0)
    }

    func testServerErrorNamesTheSommelier() async {
        StubProtocol.reset { _ in (500, #"{"error":"Failed to compute pairing"}"#) }
        let m = model()
        await m.search("magret").value
        guard case .failed(let message) = m.phase else { return XCTFail("\(m.phase)") }
        XCTAssertTrue(message.contains("sommelier"))
        XCTAssertEqual(StubProtocol.calls("/api/sommelier/pair"), 1)
    }

    func testRecentsAreUniqueAndCapped() async {
        StubProtocol.reset { _ in (0, "") }
        let m = model()
        for dish in ["a", "b", "c", "d", "e", "f", "g", "É", "e", ""] { await m.search(dish).value }
        XCTAssertEqual(m.recents, ["e", "g", "f", "d", "c", "b"])
    }
}

// MARK: Cave

@MainActor
final class CellarTests: XCTestCase {
    func testPeakMatchesServerRule() {
        XCTAssertEqual(Peak(wine("a", start: 2020, end: 2030), now: day(2026, 12))?.state, .ready)
        XCTAssertEqual(Peak(wine("a", start: 2020, end: 2027), now: day(2026, 12))?.state, .ready)
        XCTAssertEqual(Peak(wine("a", start: 2020, end: 2027), now: day(2027, 1))?.state, .closing)
        XCTAssertEqual(Peak(wine("a", start: 2020, end: 2025), now: day(2026, 12))?.state, .past)
        XCTAssertEqual(Peak(wine("a", start: 2030, end: 2040), now: day(2026, 12))?.state, .keep)
        XCTAssertEqual(Peak(wine("a", vintage: 2020), now: day(2026, 12))?.end, 2030)
        XCTAssertNil(Peak(wine("a", vintage: nil)))
    }

    func testSnapshotKeepsOnlyStockAndSurvivesEncoding() throws {
        let mixed = #"[{"id":"1","location":{"rackId":"r","x":0,"y":1},"isConsumed":false},{"id":"2","location":null,"isConsumed":true}]"#
        let s = CellarSnapshot(wines: [wine("a", bottles: mixed), wine("vide", bottles: "[]")], racks: [Rack(id: "r", name: "Nord")], updatedAt: .now)
        XCTAssertEqual(s.wines.map(\.id), ["a"])
        XCTAssertEqual(s.wines[0].bottles.map(\.id), ["1"])
        XCTAssertEqual(try JSONDecoder().decode(CellarSnapshot.self, from: JSONEncoder().encode(s)), s)
    }

    func testOfflineRefreshKeepsCachedCellarAndFormatsLocations() async throws {
        let file = URL.temporaryDirectory.appending(path: "\(UUID()).json")
        let bottles = #"[{"id":"1","location":{"rackId":"r","x":2,"y":1},"isConsumed":false},{"id":"2","location":{"rackId":"r","x":0,"y":0},"isConsumed":false},{"id":"3","location":null,"isConsumed":false}]"#
        let s = CellarSnapshot(wines: [wine("a", bottles: bottles)], racks: [Rack(id: "r", name: "Nord")], updatedAt: .now)
        try JSONEncoder().encode(s).write(to: file)
        StubProtocol.reset { _ in (0, "") }
        let store = CellarStore(api: client(MemoryStore(session())), file: file)
        await store.refresh()
        XCTAssertEqual(store.wines.count, 1)
        XCTAssertNotNil(store.error)
        XCTAssertEqual(store.locations(of: store.wines[0]), ["Nord : A1, B3", "Non trié"])
        store.clear()
        XCTAssertFalse(FileManager.default.fileExists(atPath: file.path))
    }

    func testFilter() {
        let all = [wine("Zèbre", start: 2020, end: 2030), wine("Alpha", type: "WHITE", start: 2028, end: 2035), wine("Beta", start: 2015, end: 2024)]
        let now = day(2026, 12)
        var f = CellarFilter()
        XCTAssertEqual(f.apply(to: all, now: now).map(\.id), ["Beta", "Zèbre", "Alpha"])
        f.search = "zebre evrard"
        XCTAssertEqual(f.apply(to: all, now: now).map(\.id), ["Zèbre"])
        f = CellarFilter(type: .white)
        XCTAssertEqual(f.apply(to: all, now: now).map(\.id), ["Alpha"])
        f = CellarFilter(onlyReady: true, sort: .name)
        XCTAssertEqual(f.apply(to: all, now: now).map(\.id), ["Beta", "Zèbre"])
    }
}
