import XCTest
import simd
@testable import OSWIViewer

final class SharedDesignTests: XCTestCase {
    private let url = URL(string: "https://oswi.pafodev.com/p/abcd1234.json")!

    private func design(version: Int = 1, format: String = "oswi.design") -> Data {
        Data("""
        {"format":"\(format)","version":\(version),"name":"Rover","prompt":"a rover",
         "graph":{"parts":[
           {"id":"p1","name":"Board","catalog_id":"esp32-s3-devkitc","custom":null,"position":[100,5,-20],"rotation":[0,90,0]},
           {"id":"p2","name":"Plate","catalog_id":null,"custom":{"shape":"cylinder","size":[40,10,40],"color":"#ff8800"},"position":[0,0,0],"rotation":[0,0,0]}
         ],"wires":[],"firmware":[],"requirements":[],"assumptions":[],"counter":2}}
        """.utf8)
    }

    func testDecodesSharedDesignIntoAssembly() throws {
        let project = try ProjectLoader.decode(design(), from: url)
        XCTAssertEqual(project.id, "abcd1234")
        XCTAssertEqual(project.name, "Rover")
        XCTAssertEqual(project.parts?.count, 2)
        XCTAssertEqual(project.parts?[0].catalogID, "esp32-s3-devkitc")
        XCTAssertEqual(project.parts?[1].custom?.shape, "cylinder")
        XCTAssertEqual(project.parts?[1].custom?.size, [40, 10, 40])
    }

    func testRejectsNewerVersionInSpanish() {
        XCTAssertThrowsError(try ProjectLoader.decode(design(version: 2), from: url)) {
            XCTAssertEqual($0.localizedDescription, "Este diseño es de una versión más nueva de OSWI. Actualiza la app.")
        }
    }

    func testRejectsOtherFormats() {
        XCTAssertThrowsError(try ProjectLoader.decode(design(format: "other"), from: url))
    }

    func testMalformedPartIsReportedInSpanish() {
        let data = Data(#"{"format":"oswi.design","version":1,"name":"Rover","graph":{"parts":[{"name":"Board"}]}}"#.utf8)
        XCTAssertThrowsError(try ProjectLoader.decode(data, from: url)) {
            XCTAssertEqual($0.localizedDescription, "El diseño está incompleto o dañado.")
        }
    }

    func testPlainProjectStillDecodes() throws {
        let data = Data(#"{"id":"demo","name":"Demo","model":"x.usdz","scale":2}"#.utf8)
        let project = try ProjectLoader.decode(data, from: url)
        XCTAssertEqual(project.name, "Demo")
        XCTAssertNil(project.parts)
    }

    func testMillimetresBecomeMetres() throws {
        let part = try XCTUnwrap(ProjectLoader.decode(design(), from: url).parts?[0])
        XCTAssertEqual(part.placement.position.x, 0.1, accuracy: 1e-6)
        XCTAssertEqual(part.placement.position.y, 0.005, accuracy: 1e-6)
        XCTAssertEqual(part.placement.position.z, -0.02, accuracy: 1e-6)
    }

    func testRotationIsDegreesInThreeJSXYZOrder() {
        let part = Project.Part(name: "x", catalogID: nil, custom: nil, position: [0, 0, 0], rotation: [90, 90, 0])
        // three.js Euler XYZ: matrix = Rx * Ry * Rz, so a vector is turned by Rz first, then Ry, then Rx.
        let expected = simd_quatf(angle: .pi / 2, axis: [1, 0, 0]) * simd_quatf(angle: .pi / 2, axis: [0, 1, 0])
        let got = part.placement.orientation.act([1, 0, 0])
        let want = expected.act([1, 0, 0])
        XCTAssertEqual(got.x, want.x, accuracy: 1e-5)
        XCTAssertEqual(got.y, want.y, accuracy: 1e-5)
        XCTAssertEqual(got.z, want.z, accuracy: 1e-5)
        // Ry(90) sends +X to -Z, then Rx(90) sends -Z to +Y.
        XCTAssertEqual(got.y, 1, accuracy: 1e-5)
    }

    func testSharedLinkResolvesToJSON() {
        let link = URL(string: "https://oswi.pafodev.com/p/abcd1234")!
        XCTAssertEqual(ProjectLoader.jsonURL(from: link)?.absoluteString, "https://oswi.pafodev.com/p/abcd1234.json")
    }
}
