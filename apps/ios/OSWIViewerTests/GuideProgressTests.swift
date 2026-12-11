import XCTest
@testable import OSWIViewer

final class GuideProgressTests: XCTestCase {
    private let guide = [
        GuideStep(title: "Base", details: "", parts: ["a", "b"]),
        GuideStep(title: "Motores", details: "", parts: ["c"]),
        GuideStep(title: "Placa", details: "", parts: ["d"]),
    ]

    func testPartsAreDoneCurrentOrLaterByStep() {
        XCTAssertEqual(GuideProgress.state(of: "a", at: 0, in: guide), .current)
        XCTAssertEqual(GuideProgress.state(of: "b", at: 0, in: guide), .current)
        XCTAssertEqual(GuideProgress.state(of: "c", at: 0, in: guide), .later)
        XCTAssertEqual(GuideProgress.state(of: "a", at: 1, in: guide), .done)
        XCTAssertEqual(GuideProgress.state(of: "c", at: 1, in: guide), .current)
        XCTAssertEqual(GuideProgress.state(of: "d", at: 1, in: guide), .later)
        XCTAssertEqual(GuideProgress.state(of: "d", at: 2, in: guide), .current)
    }

    func testPartInNoStepIsAlwaysShown() {
        for step in 0...guide.count {
            XCTAssertEqual(GuideProgress.state(of: "mine", at: step, in: guide), .always)
        }
    }

    func testFinishedStateMarksEverythingDone() {
        XCTAssertTrue(GuideProgress.isFinished(step: 3, in: guide))
        XCTAssertFalse(GuideProgress.isFinished(step: 2, in: guide))
        for id in ["a", "b", "c", "d"] {
            XCTAssertEqual(GuideProgress.state(of: id, at: guide.count, in: guide), .done)
        }
    }

    func testPartInSeveralStepsCountsFromTheFirst() {
        let repeated = guide + [GuideStep(title: "Otra vez", details: "", parts: ["a"])]
        XCTAssertEqual(GuideProgress.state(of: "a", at: 0, in: repeated), .current)
        XCTAssertEqual(GuideProgress.state(of: "a", at: 3, in: repeated), .done)
    }

    func testLooksWithoutCompare() {
        XCTAssertEqual(GuideProgress.look(.done, compare: false), .init(visible: true, opacity: 1, highlighted: false))
        XCTAssertEqual(GuideProgress.look(.always, compare: false), .init(visible: true, opacity: 1, highlighted: false))
        XCTAssertEqual(GuideProgress.look(.current, compare: false), .init(visible: true, opacity: 1, highlighted: true))
        XCTAssertFalse(GuideProgress.look(.later, compare: false).visible)
    }

    func testCompareMakesEverythingSeeThroughButTheCurrentStepStaysClearer() {
        let done = GuideProgress.look(.done, compare: true)
        let current = GuideProgress.look(.current, compare: true)
        XCTAssertEqual(done.opacity, GuideProgress.compareOpacity)
        XCTAssertEqual(GuideProgress.look(.always, compare: true).opacity, GuideProgress.compareOpacity)
        XCTAssertGreaterThan(current.opacity, done.opacity)
        XCTAssertTrue(current.highlighted)
        XCTAssertFalse(GuideProgress.look(.later, compare: true).visible)
    }

    func testPulseStaysGentle() {
        let samples = stride(from: 0.0, to: 3.2, by: 0.05).map { GuideProgress.pulse(at: $0) }
        XCTAssertGreaterThanOrEqual(samples.min()!, 0.69)
        XCTAssertLessThanOrEqual(samples.max()!, 1.0001)
    }

    func testHeadingIsOneBased() {
        XCTAssertEqual(GuideProgress.heading(step: 0, count: 5), "Paso 1 de 5")
        XCTAssertEqual(GuideProgress.heading(step: 4, count: 5), "Paso 5 de 5")
    }
}
