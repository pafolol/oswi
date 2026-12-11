import XCTest
@testable import OSWIViewer

final class PetKindTests: XCTestCase {
    func testEveryPetHasItsImage() {
        for kind in PetKind.allCases {
            XCTAssertNotNil(kind.image, "missing \(kind.rawValue).webp in the bundle")
        }
    }
}
