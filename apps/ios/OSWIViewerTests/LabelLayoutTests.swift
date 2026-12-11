import XCTest
@testable import OSWIViewer

final class LabelLayoutTests: XCTestCase {
    func testCrowdedLabelsNeverOverlapAndStayOnScreen() {
        let bounds = CGSize(width: 390, height: 844)
        // Eight components bunched together, like a small board seen from afar.
        let points = (0..<8).map { CGPoint(x: 180 + CGFloat($0 % 3) * 14, y: 400 + CGFloat($0 / 3) * 12) }
        let sizes = points.indices.map { LabelLayout.labelSize("Componente número \($0)") }
        let rects = LabelLayout.place(points: points, sizes: sizes, in: bounds)
        let screen = CGRect(origin: .zero, size: bounds)
        for (i, r) in rects.enumerated() {
            XCTAssertTrue(screen.contains(r), "label \(i) off screen: \(r)")
            for j in rects.indices where j > i {
                XCTAssertFalse(r.intersects(rects[j]), "labels \(i) and \(j) overlap")
            }
        }
    }

    func testALoneLabelSitsRightNextToItsDot() {
        let r = LabelLayout.place(points: [CGPoint(x: 100, y: 300)], sizes: [CGSize(width: 80, height: 30)], in: CGSize(width: 390, height: 844))[0]
        XCTAssertEqual(r.minX, 100 + LabelLayout.dotRadius + 2)
        XCTAssertEqual(r.midY, 300)
    }
}
