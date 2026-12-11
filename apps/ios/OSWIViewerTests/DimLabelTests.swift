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

final class PlacementMathTests: XCTestCase {
    func testResistorSizedPartIsTiny() {
        XCTAssertTrue(PlacementMath.isTiny([0.0095, 0.0025, 0.0025]))
        XCTAssertFalse(PlacementMath.isTiny([0.0686, 0.015, 0.0534]))
        XCTAssertFalse(PlacementMath.isTiny(.zero))
    }

    func testBigScaleMakesLargestSideFifteenCentimetres() {
        XCTAssertEqual(PlacementMath.bigScale(for: [0.01, 0.002, 0.004]), 15, accuracy: 0.001)
    }

    func testDropHeightStaysBetweenSixAndEightCentimetres() {
        XCTAssertEqual(PlacementMath.dropHeight(for: [0.01, 0.01, 0.01]), 0.06, accuracy: 1e-6)
        XCTAssertEqual(PlacementMath.dropHeight(for: [0.5, 0.2, 0.3]), 0.08, accuracy: 1e-6)
    }

    func testSmoothingMovesPartWayAndSnapsWhenFar() {
        let step = PlacementMath.smoothed(from: .zero, toward: [1, 0, 0])
        XCTAssertEqual(step.x, 0.3, accuracy: 1e-6)
        // A jump of more than a metre is a new surface, not hand jitter.
        XCTAssertEqual(PlacementMath.smoothed(from: .zero, toward: [3, 0, 0]).x, 3, accuracy: 1e-6)
    }
}
