import XCTest
import RealityKit
@testable import OSWIViewer

@MainActor
final class PartLoadingTests: XCTestCase {
    func testEveryComponentHasAThumbnail() {
        XCTAssertFalse(Component.all.isEmpty)
        let missing = Component.all.filter { $0.thumbnail == nil }.map(\.id)
        XCTAssertEqual(missing, [])
    }

    func testRepeatedPartsLoadOnceAndClone() async throws {
        let ids = ["tt-gear-motor", "tt-gear-motor", "wheel-65mm", "no-such-part"]
        let models = await PartModels.load(Set(ids))
        XCTAssertNotNil(models["tt-gear-motor"])
        XCTAssertNotNil(models["wheel-65mm"])
        XCTAssertNil(models["no-such-part"])
        let a = try XCTUnwrap(models["tt-gear-motor"]?.clone(recursive: true))
        let b = try XCTUnwrap(models["tt-gear-motor"]?.clone(recursive: true))
        XCTAssertFalse(a === b, "each part gets its own entity")
    }
}
