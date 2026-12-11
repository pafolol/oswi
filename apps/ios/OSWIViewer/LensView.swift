import ARKit
import RealityKit
import SwiftUI

/// One explained spot. `x`/`y` are 0–1 from the image's top-left
/// (the photo for the generic lens, the reference image for the precise board).
struct Tip: Codable, Hashable {
    let name: String
    let what: String
    var tip: String?
    let x: Double
    let y: Double
}

/// A known board for the precise mode: `Board.json` + its photo in the app bundle.
struct Board: Codable {
    let image: String
    let widthMeters: Double
    let pins: [Tip]

    static let bundled: Board? = Bundle.main.url(forResource: "Board", withExtension: "json")
        .flatMap { try? Data(contentsOf: $0) }
        .flatMap { try? JSONDecoder().decode(Board.self, from: $0) }
}

struct ScreenTip: Identifiable {
    let id: Int
    let point: CGPoint
    let tip: Tip
}

@MainActor
final class LensModel: ObservableObject {
    /// Pins following the tracked board, updated every frame.
    @Published var live: [ScreenTip] = []
    /// Generic lens: the photo that was analyzed and its pins.
    @Published var snapshot: UIImage?
    @Published var found: [Tip] = []
    @Published var busy = false
    @Published var error: String?
    weak var view: ARView?

    func analyze() {
        guard let view, let frame = view.session.currentFrame,
              let image = Self.visibleImage(frame.capturedImage, viewport: view.bounds.size) else { return }
        snapshot = image
        found = []
        busy = true
        Task {
            defer { busy = false }
            do { found = try await LensAPI.analyze(image) }
            catch { self.error = error.localizedDescription; snapshot = nil }
        }
    }

    func reset() { snapshot = nil; found = [] }

    /// The portrait camera frame cropped to what ARView shows (aspect fill), so the
    /// photo sent for analysis is exactly what's on screen and maps 1:1 to it.
    private static func visibleImage(_ buffer: CVPixelBuffer, viewport: CGSize) -> UIImage? {
        let ci = CIImage(cvPixelBuffer: buffer).oriented(.right)
        guard viewport.width > 0, viewport.height > 0 else { return nil }
        let full = ci.extent
        let aspect = viewport.width / viewport.height
        let crop = full.width / full.height > aspect
            ? CGRect(x: full.midX - full.height * aspect / 2, y: full.minY, width: full.height * aspect, height: full.height)
            : CGRect(x: full.minX, y: full.midY - full.width / aspect / 2, width: full.width, height: full.width / aspect)
        guard let cg = CIContext().createCGImage(ci, from: crop) else { return nil }
        return UIImage(cgImage: cg)
    }
}

enum LensAPI {
    struct Response: Codable { let components: [Tip] }

    static func analyze(_ image: UIImage) async throws -> [Tip] {
        guard let endpoint = (Bundle.main.object(forInfoDictionaryKey: "OSWILensEndpoint") as? String).flatMap(URL.init(string:)),
              let jpeg = image.resized(maxSide: 1280).jpegData(compressionQuality: 0.7) else {
            throw URLError(.badURL)
        }
        var request = URLRequest(url: endpoint)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if let key = Bundle.main.object(forInfoDictionaryKey: "OSWILensKey") as? String, !key.isEmpty {
            request.setValue(key, forHTTPHeaderField: "X-OSWI-Key")
        }
        request.httpBody = try JSONEncoder().encode(["image": jpeg.base64EncodedString()])
        request.timeoutInterval = 60
        let (data, response) = try await URLSession.shared.data(for: request)
        guard (response as? HTTPURLResponse)?.statusCode == 200 else {
            throw NSError(domain: "Lens", code: 1, userInfo: [NSLocalizedDescriptionKey: String(decoding: data, as: UTF8.self)])
        }
        return try JSONDecoder().decode(Response.self, from: data).components
    }
}

struct LensView: View {
    @Environment(\.dismiss) private var dismiss
    @StateObject private var model = LensModel()

    var body: some View {
        ZStack {
            LensContainer(model: model).ignoresSafeArea()

            if let snapshot = model.snapshot {
                GeometryReader { geo in
                    let rect = aspectFillRect(snapshot.size, in: geo.size)
                    ZStack {
                        Image(uiImage: snapshot).resizable().scaledToFill()
                            .frame(width: geo.size.width, height: geo.size.height).clipped()
                        TipsOverlay(tips: model.found.enumerated().map { i, tip in
                            ScreenTip(id: i, point: CGPoint(x: rect.minX + tip.x * rect.width,
                                                            y: rect.minY + tip.y * rect.height), tip: tip)
                        })
                    }
                }
                .ignoresSafeArea()
            } else {
                TipsOverlay(tips: model.live).ignoresSafeArea()
            }

            VStack {
                HStack {
                    Text(model.live.isEmpty ? "Lupa" : "Placa reconocida").font(.headline)
                    Spacer()
                    Button { dismiss() } label: { Image(systemName: "xmark") }
                        .buttonStyle(.bordered)
                        .accessibilityLabel("Cerrar")
                }
                .padding(12)
                .background(.ultraThinMaterial, in: .rect(cornerRadius: 16))
                Spacer()
                if model.busy {
                    ProgressView("Analizando…")
                        .padding().background(.ultraThinMaterial, in: .rect(cornerRadius: 16))
                }
                Button {
                    model.snapshot == nil ? model.analyze() : model.reset()
                } label: {
                    Label(model.snapshot == nil ? "Analizar" : "Volver a la cámara",
                          systemImage: model.snapshot == nil ? "sparkle.magnifyingglass" : "camera")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
                .disabled(model.busy)
            }
            .padding()
        }
        .alert("La lupa falló", isPresented: .constant(model.error != nil)) {
            Button("OK") { model.error = nil }
        } message: { Text(model.error ?? "") }
    }

    private func aspectFillRect(_ image: CGSize, in container: CGSize) -> CGRect {
        let scale = max(container.width / image.width, container.height / image.height)
        let size = CGSize(width: image.width * scale, height: image.height * scale)
        return CGRect(x: (container.width - size.width) / 2, y: (container.height - size.height) / 2,
                      width: size.width, height: size.height)
    }
}

/// Dots with labels; tapping one opens its explanation.
struct TipsOverlay: View {
    let tips: [ScreenTip]
    @State private var selected: Int?

    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.clear
            ForEach(tips) { item in
                Button { selected = selected == item.id ? nil : item.id } label: {
                    HStack(spacing: 6) {
                        Circle().fill(.tint).frame(width: 12, height: 12)
                            .overlay(Circle().stroke(.white, lineWidth: 2))
                        if selected == item.id {
                            VStack(alignment: .leading, spacing: 4) {
                                Text(item.tip.name).font(.subheadline.bold())
                                Text(item.tip.what).font(.caption)
                                if let tip = item.tip.tip {
                                    Label(tip, systemImage: "lightbulb").font(.caption).foregroundStyle(.secondary)
                                }
                            }
                            .frame(maxWidth: 220, alignment: .leading)
                        } else {
                            Text(item.tip.name).font(.caption.bold())
                        }
                    }
                    .padding(.horizontal, 8).padding(.vertical, 6)
                    .background(.ultraThinMaterial, in: .rect(cornerRadius: 12))
                }
                .buttonStyle(.plain)
                .fixedSize()
                .animation(.snappy, value: selected)
                // Zero-size anchor so labels near the edge never resize the overlay; the dot sits on the point.
                .offset(x: -14)
                .frame(width: 0, height: 0, alignment: .leading)
                .position(item.point)
            }
        }
    }
}

private struct LensContainer: UIViewRepresentable {
    let model: LensModel

    func makeUIView(context: Context) -> ARView {
        let view = ARView(frame: .zero)
        let config = ARWorldTrackingConfiguration()
        let board = context.coordinator.board
        let boardImage = board.flatMap { Bundle.main.url(forResource: $0.image, withExtension: nil) }
            .flatMap { UIImage(contentsOfFile: $0.path)?.cgImage }
        if board != nil, boardImage == nil {
            print("OSWI: Board.json found but its photo is missing from the bundle; precise mode is off.")
        }
        if let board, let cg = boardImage {
            let reference = ARReferenceImage(cg, orientation: .up, physicalWidth: board.widthMeters)
            reference.name = "board"
            config.detectionImages = [reference]
            config.maximumNumberOfTrackedImages = 1
        }
        view.session.delegate = context.coordinator
        view.session.run(config)
        context.coordinator.view = view
        model.view = view
        return view
    }

    func updateUIView(_ view: ARView, context: Context) {}

    static func dismantleUIView(_ view: ARView, coordinator: Coordinator) { view.session.pause() }

    func makeCoordinator() -> Coordinator { Coordinator(model: model) }

    final class Coordinator: NSObject, ARSessionDelegate {
        let model: LensModel
        let board = Board.bundled
        weak var view: ARView?
        init(model: LensModel) { self.model = model }

        /// Runs on the main queue (ARSession's default delegate queue).
        func session(_ session: ARSession, didUpdate frame: ARFrame) {
            MainActor.assumeIsolated { update(frame) }
        }

        @MainActor private func update(_ frame: ARFrame) {
            guard let board, let view else { return }
            guard let anchor = frame.anchors.compactMap({ $0 as? ARImageAnchor }).first(where: { $0.isTracked }) else {
                if !model.live.isEmpty { model.live = [] }
                return
            }
            // The image lies in the anchor's x–z plane: x along its width, z down its height.
            let size = anchor.referenceImage.physicalSize
            model.live = board.pins.enumerated().compactMap { i, pin in
                let local = SIMD4<Float>(Float((pin.x - 0.5) * size.width), 0, Float((pin.y - 0.5) * size.height), 1)
                let world = anchor.transform * local
                guard let point = view.project(SIMD3(world.x, world.y, world.z)) else { return nil }
                return ScreenTip(id: i, point: point, tip: pin)
            }
        }
    }
}

private extension UIImage {
    func resized(maxSide: CGFloat) -> UIImage {
        let scale = min(1, maxSide / max(size.width, size.height))
        guard scale < 1 else { return self }
        let target = CGSize(width: size.width * scale, height: size.height * scale)
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1 // pixels, not points: the default 3x would enlarge the upload
        return UIGraphicsImageRenderer(size: target, format: format).image { _ in draw(in: CGRect(origin: .zero, size: target)) }
    }
}
