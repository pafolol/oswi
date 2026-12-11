import XCTest
@testable import OSWIViewer

/// Answers like a static host: the model with an ETag, or 304 when the client already has that ETag.
final class StubHost: URLProtocol {
    nonisolated(unsafe) static var downloads = 0
    nonisolated(unsafe) static var etag = "\"v1\""

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() {}
    override func startLoading() {
        let url = request.url!
        if request.value(forHTTPHeaderField: "If-None-Match") == Self.etag {
            client?.urlProtocol(self, didReceive: HTTPURLResponse(url: url, statusCode: 304, httpVersion: nil, headerFields: nil)!, cacheStoragePolicy: .notAllowed)
        } else {
            Self.downloads += 1
            client?.urlProtocol(self, didReceive: HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: ["ETag": Self.etag])!, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: Data("model \(Self.etag)".utf8))
        }
        client?.urlProtocolDidFinishLoading(self)
    }
}

final class ModelCacheTests: XCTestCase {
    func testUnchangedModelIsNotDownloadedAgain() async throws {
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [StubHost.self]
        let session = URLSession(configuration: config)
        let url = URL(string: "https://example.test/p/\(UUID().uuidString)/rover.usdz")!

        let first = try await ProjectLoader.localModelFile(url, session: session)
        let second = try await ProjectLoader.localModelFile(url, session: session)
        XCTAssertEqual(StubHost.downloads, 1)
        XCTAssertEqual(first, second)
        XCTAssertEqual(try String(contentsOf: second, encoding: .utf8), "model \"v1\"")

        StubHost.etag = "\"v2\""
        let third = try await ProjectLoader.localModelFile(url, session: session)
        XCTAssertEqual(StubHost.downloads, 2, "a changed model is downloaded again")
        XCTAssertEqual(try String(contentsOf: third, encoding: .utf8), "model \"v2\"")
    }
}
