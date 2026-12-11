import XCTest
@testable import OSWIViewer

final class DimLabelTests: XCTestCase {
    func testTinyPartCollapsesToCentroid() {
        let labels = [DimLabel(axis: .width, point: CGPoint(x: 100, y: 200)),
                      DimLabel(axis: .depth, point: CGPoint(x: 108, y: 204)),
                      DimLabel(axis: .height, point: CGPoint(x: 104, y: 196))]
        XCTAssertEqual(DimLabel.crowdedCentre(labels), CGPoint(x: 104, y: 200))
    }

    func testSpreadLabelsStaySeparate() {
        let labels = [DimLabel(axis: .width, point: CGPoint(x: 100, y: 200)),
                      DimLabel(axis: .depth, point: CGPoint(x: 260, y: 200))]
        XCTAssertNil(DimLabel.crowdedCentre(labels))
    }

    func testSingleLabelIsNeverCrowded() {
        XCTAssertNil(DimLabel.crowdedCentre([DimLabel(axis: .width, point: .zero)]))
    }
}
