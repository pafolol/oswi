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

    func testTouchAreaPadsSmallPartsOnly() {
        XCTAssertEqual(PlacementMath.touchSize(for: [0.01, 0.004, 0.003]), [0.08, 0.02, 0.08])
        XCTAssertEqual(PlacementMath.touchSize(for: [0.2, 0.05, 0.1]), [0.2, 0.05, 0.1])
        // Enlarged ×10: padding stays 8 cm on screen, not 80 cm.
        let enlarged = PlacementMath.touchSize(for: [0.01, 0.004, 0.003], scale: 10)
        XCTAssertEqual(enlarged.x, 0.01, accuracy: 1e-6)
        XCTAssertEqual(enlarged.y, 0.004, accuracy: 1e-6)
        XCTAssertEqual(enlarged.z, 0.008, accuracy: 1e-6)
    }

    func testSizeGhostClearsScaledModelEvenWhenOffCentre() {
        // Content spans x ∈ [-2, 11] cm around the holder origin; at ×2 its right edge is at 22 cm.
        let offset = PlacementMath.ghostOffset(minX: -0.02, maxX: 0.11, factor: 2)
        XCTAssertEqual(offset - 0.02, 0.22 + 0.02, accuracy: 1e-6, "ghost's left edge sits 2 cm past the model")
    }

    func testScaleIsClamped() {
        XCTAssertEqual(PlacementMath.clampScale(0.01), 0.1)
        XCTAssertEqual(PlacementMath.clampScale(2), 2)
        XCTAssertEqual(PlacementMath.clampScale(100), 30)
    }

    func testScaleLabelIsAMultiplier() {
        XCTAssertEqual(PlacementMath.scaleLabel(2.4), "×2.4")
        XCTAssertEqual(PlacementMath.scaleLabel(1.237), "×1.2")
        XCTAssertEqual(PlacementMath.scaleLabel(0.5), "×0.5")
        XCTAssertEqual(PlacementMath.scaleLabel(15.04), "×15.0")
        XCTAssertNil(PlacementMath.scaleLabel(1.04), "rounds to ×1.0, so it's real size")
    }
}
