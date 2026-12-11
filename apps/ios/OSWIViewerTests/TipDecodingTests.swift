import XCTest
@testable import OSWIViewer

final class TipDecodingTests: XCTestCase {
    func testLensAnswerWithHowItWorksDecodes() throws {
        let json = #"{"components":[{"name":"LED","what":"Da luz.","tip":"Usa resistencia.","how":["Entra corriente.","El chip brilla."],"example":"Un semáforo.","x":0.5,"y":0.4}]}"#
        let tip = try JSONDecoder().decode(LensAPI.Response.self, from: Data(json.utf8)).components[0]
        XCTAssertEqual(tip.how, ["Entra corriente.", "El chip brilla."])
        XCTAssertEqual(tip.example, "Un semáforo.")
    }

    func testOldAnswersAndBoardPinsStillDecodeWithoutIt() throws {
        let json = #"{"components":[{"name":"LED","what":"Da luz.","x":0.5,"y":0.4}]}"#
        let tip = try JSONDecoder().decode(LensAPI.Response.self, from: Data(json.utf8)).components[0]
        XCTAssertNil(tip.how)
        XCTAssertNil(tip.example)
    }
}
