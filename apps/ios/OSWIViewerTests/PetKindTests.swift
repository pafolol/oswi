import XCTest
@testable import OSWIViewer

final class PetKindTests: XCTestCase {
    func testEveryPetHasItsImage() {
        for kind in PetKind.allCases {
            XCTAssertNotNil(kind.image, "missing \(kind.rawValue).webp in the bundle")
        }
    }

    func testWorkshopQuartetIsInTheCatalog() {
        for kind: PetKind in [.woodworking, .metalworking, .textile, .plastic] {
            XCTAssertTrue(PetKind.allCases.contains(kind))
        }
        XCTAssertEqual(PetKind.plastic.face, 68)
    }
}
