import ARKit
import RealityKit
import SwiftUI

/// One explained spot. `x`/`y` are 0–1 from the image's top-left
/// (the photo for the generic lens, the reference image for the precise board).
struct Tip: Codable, Hashable {
    let name: String
    let what: String
    var tip: String?
    /// How it works inside, a few short steps, and a real project that uses it (generic lens only).
    var how: [String]?
    var example: String?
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
            // The server answers with short English text; show a friendly message instead.
            throw NSError(domain: "Lens", code: 1, userInfo: [NSLocalizedDescriptionKey: "La lupa no pudo analizar la foto. Inténtalo de nuevo en un momento."])
        }
        return try JSONDecoder().decode(Response.self, from: data).components
    }
}

struct LensView: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @StateObject private var model = LensModel()
    @State private var selected: Int?

    private static let glass = Color.white.opacity(0.9)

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
                        }, selected: $selected)
                    }
                }
                .ignoresSafeArea()
            } else {
                TipsOverlay(tips: model.live, selected: $selected).ignoresSafeArea()
            }

            VStack(spacing: 0) {
                topBar.padding(.horizontal, 16).padding(.top, 8)
                Spacer()
                bottomPanel
            }
        }
        .alert("La lupa falló", isPresented: .constant(model.error != nil)) {
            Button("OK") { model.error = nil }
        } message: { Text(model.error ?? "") }
    }

    private var topBar: some View {
        HStack(spacing: 10) {
            CircleButton(systemImage: "xmark", label: "Cerrar", background: Self.glass) { dismiss() }
            HStack(spacing: 8) {
                if !model.live.isEmpty { Circle().fill(Color(hex: 0x0B8A64)).frame(width: 10, height: 10) }
                Text(model.live.isEmpty ? "Lupa" : "¡Placa reconocida!")
                    .font(Theme.rounded(15)).foregroundStyle(Theme.ink)
            }
            .padding(.horizontal, 16)
            .frame(minHeight: 46)
            .background(Self.glass, in: .capsule)
            .accessibilityElement(children: .combine)
            Spacer()
        }
    }

    private var selectedTip: Tip? {
        guard let selected else { return nil }
        if model.snapshot != nil { return model.found.indices.contains(selected) ? model.found[selected] : nil }
        return model.live.first { $0.id == selected }?.tip
    }

    private var bottomPanel: some View {
        let tip = selectedTip
        return VStack(spacing: 14) {
            if model.busy {
                HStack(alignment: .bottom, spacing: 4) {
                    PetView(kind: .electronics, size: 84)
                    Bubble(text: "Déjame ver…").padding(.bottom, 14)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel("Analizando la foto")
                .accessibilityAddTraits(.updatesFrequently)
            } else if model.snapshot != nil, model.found.isEmpty {
                Bubble(text: "No encontré nada que explicar. Prueba con otra foto.", tail: .bottomLeading)
                    .frame(maxWidth: .infinity, alignment: .leading)
            } else if let tip {
                TipCard(tip: tip) { selected = nil }
            } else if model.snapshot != nil {
                Text("Toca un punto para ver qué es")
                    .font(Theme.rounded(14, .bold)).foregroundStyle(Theme.ink)
                    .padding(.horizontal, 14).padding(.vertical, 8)
                    .background(Self.glass, in: .capsule)
            }
            buttons
        }
        .padding(.horizontal, 16)
        .padding(.top, tip == nil || model.busy ? 0 : 22)
        .padding(.bottom, 8)
        .background {
            if tip != nil, !model.busy {
                UnevenRoundedRectangle(topLeadingRadius: 34, topTrailingRadius: 34)
                    .fill(.white)
                    .shadow(color: .black.opacity(0.27), radius: 20, y: -10)
                    .ignoresSafeArea(edges: .bottom)
            }
        }
        .animation(reduceMotion ? nil : .snappy, value: tip)
        .animation(reduceMotion ? nil : .snappy, value: model.busy)
    }

    @ViewBuilder private var buttons: some View {
        if model.snapshot == nil {
            Button {
                selected = nil
                model.analyze()
            } label: { Label("Analizar", systemImage: "sparkle.magnifyingglass") }
                .buttonStyle(ToyButtonStyle(Theme.coral, ink: .white, height: 56))
        } else {
            HStack(spacing: 10) {
                Button {
                    selected = ((selected ?? -1) + 1) % max(model.found.count, 1)
                } label: { Text("Siguiente") }
                    .buttonStyle(ToyButtonStyle(Theme.lilac, height: 56))
                    .disabled(model.busy || model.found.isEmpty)
                Button {
                    selected = nil
                    model.reset()
                } label: { Text("Otra foto") }
                    .buttonStyle(ToyButtonStyle(Theme.coral, ink: .white, height: 56))
                    .disabled(model.busy)
            }
        }
    }

    private func aspectFillRect(_ image: CGSize, in container: CGSize) -> CGRect {
        let scale = max(container.width / image.width, container.height / image.height)
        let size = CGSize(width: image.width * scale, height: image.height * scale)
        return CGRect(x: (container.width - size.width) / 2, y: (container.height - size.height) / 2,
                      width: size.width, height: size.height)
    }
}

/// Selected tip: the electronics pet, the name, the explanation in a bubble and the practical tip.
private struct TipCard: View {
    let tip: Tip
    let close: () -> Void
    @State private var showHow = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(tip.name)
                .font(Theme.rounded(28))
                .foregroundStyle(Theme.ink)
                .lineLimit(2).minimumScaleFactor(0.7)
                .padding(.leading, 116).padding(.trailing, 48)
                .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
                .accessibilityAddTraits(.isHeader)
                .overlay(alignment: .trailing) {
                    CircleButton(systemImage: "xmark", label: "Cerrar info", background: Theme.chrome, action: close)
                }
            Bubble(text: tip.what, tail: .topLeading)
            if let hint = tip.tip {
                HStack(alignment: .top, spacing: 10) {
                    Image(systemName: "lightbulb").font(.system(size: 18, weight: .semibold)).foregroundStyle(Color(hex: 0x7A5200))
                        .accessibilityHidden(true)
                    Text(hint).font(Theme.rounded(15, .bold)).foregroundStyle(Color(hex: 0x5C3D00))
                }
                .padding(.horizontal, 14).padding(.vertical, 12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Theme.butter, in: .rect(cornerRadius: 18))
            }
            if let how = tip.how, !how.isEmpty {
                if showHow {
                    HowItWorks(steps: how, example: tip.example)
                        .transition(.opacity.combined(with: .move(edge: .bottom)))
                }
                Button(showHow ? "Ocultar" : "Ver qué hace", systemImage: showHow ? "chevron.up" : "play.circle.fill") {
                    withAnimation(reduceMotion ? nil : .snappy) { showHow.toggle() }
                }
                .buttonStyle(ToyButtonStyle(Theme.lilac, height: 48))
            }
        }
        .onChange(of: tip) { showHow = false }
        .overlay(alignment: .topLeading) {
            PetView(kind: .electronics, happy: true, size: 108, tilt: -6).offset(x: -4, y: -52)
        }
    }
}

/// Dots with labels; tapping one selects it (its explanation is shown by the parent).
/// "Ver qué hace": the component's inner workings as numbered steps, plus a real use.
private struct HowItWorks: View {
    let steps: [String]
    let example: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            ForEach(Array(steps.enumerated()), id: \.offset) { i, step in
                HStack(alignment: .top, spacing: 10) {
                    Text("\(i + 1)")
                        .font(Theme.rounded(15)).foregroundStyle(.white)
                        .frame(width: 28, height: 28)
                        .background(Theme.purple, in: .circle)
                        .accessibilityHidden(true)
                    Text(step).font(Theme.rounded(15, .bold)).foregroundStyle(Theme.ink)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .accessibilityLabel("Paso \(i + 1): \(step)")
                }
            }
            if let example, !example.isEmpty {
                HStack(alignment: .top, spacing: 10) {
                    Image(systemName: "hammer.fill").font(.system(size: 16, weight: .semibold))
                        .foregroundStyle(Theme.purple).frame(width: 28)
                        .accessibilityHidden(true)
                    Text(example).font(Theme.rounded(15, .bold)).foregroundStyle(Theme.ink.opacity(0.8))
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .accessibilityLabel("Ejemplo: \(example)")
                }
                .padding(.top, 2)
            }
        }
        .padding(14)
        .background(Theme.lilac.0, in: .rect(cornerRadius: 18))
    }
}

/// Places each label beside its dot so labels never cover each other or another dot.
/// Greedy in the given order: right of the dot, then left, then stepping up and down until a free spot fits.
enum LabelLayout {
    static let dotRadius: CGFloat = 10

    static func place(points: [CGPoint], sizes: [CGSize], in bounds: CGSize) -> [CGRect] {
        let area = CGRect(origin: .zero, size: bounds).insetBy(dx: 6, dy: 6)
        let dots = points.map { CGRect(x: $0.x - dotRadius, y: $0.y - dotRadius, width: dotRadius * 2, height: dotRadius * 2) }
        var placed: [CGRect] = []
        for (p, size) in zip(points, sizes) {
            // side: 1 right of the dot, -1 left, 0 centred on it (used above or below). Slid sideways to stay on screen.
            func rect(side: CGFloat, dy: CGFloat) -> CGRect {
                let x = side > 0 ? p.x + dotRadius + 2 : side < 0 ? p.x - dotRadius - 2 - size.width : p.x - size.width / 2
                let r = CGRect(x: x, y: p.y - size.height / 2 + dy, width: size.width, height: size.height)
                return r.offsetBy(dx: min(max(area.minX - r.minX, 0), area.maxX - r.maxX), dy: 0)
            }
            func free(_ r: CGRect) -> Bool {
                area.contains(r) && !placed.contains { $0.insetBy(dx: -3, dy: -3).intersects(r) }
                    && !dots.contains { $0.intersects(r) }
            }
            var chosen: CGRect?
            search: for step in 0..<20 {
                // 0, -1, +1, -2, +2 … label heights away from the dot's row
                let dy = CGFloat((step + 1) / 2) * (size.height + 6) * (step % 2 == 0 ? 1 : -1)
                for side: CGFloat in [1, -1, 0] where free(rect(side: side, dy: dy)) {
                    chosen = rect(side: side, dy: dy)
                    break search
                }
            }
            // Nowhere free (very crowded): keep it next to its dot.
            placed.append(chosen ?? rect(side: p.x < bounds.width / 2 ? 1 : -1, dy: 0))
        }
        return placed
    }

    static func labelSize(_ name: String) -> CGSize {
        let font = UIFont.systemFont(ofSize: 14, weight: .heavy)
        let rounded = font.fontDescriptor.withDesign(.rounded).map { UIFont(descriptor: $0, size: 14) } ?? font
        let width = (name as NSString).size(withAttributes: [.font: rounded]).width
        return CGSize(width: min(ceil(width) + 24, 220), height: 30)
    }
}

struct TipsOverlay: View {
    let tips: [ScreenTip]
    @Binding var selected: Int?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        GeometryReader { geo in
            let rects = LabelLayout.place(points: tips.map(\.point), sizes: tips.map { LabelLayout.labelSize($0.tip.name) }, in: geo.size)
            ZStack(alignment: .topLeading) {
                Color.clear
                // Leader lines first, so dots and labels sit on top of them.
                Path { path in
                    for (item, rect) in zip(tips, rects) {
                        let end = CGPoint(x: min(max(item.point.x, rect.minX), rect.maxX), y: min(max(item.point.y, rect.minY), rect.maxY))
                        path.move(to: item.point)
                        path.addLine(to: end)
                    }
                }
                .stroke(.white.opacity(0.9), lineWidth: 2)
                .shadow(color: .black.opacity(0.25), radius: 1)
                .allowsHitTesting(false)

                ForEach(Array(zip(tips, rects)), id: \.0.id) { item, rect in
                    let isSelected = selected == item.id
                    let toggle = { selected = isSelected ? nil : item.id }
                    Circle().fill(isSelected ? Color(hex: 0xFFD84D) : Theme.purple).frame(width: 14, height: 14)
                        .overlay(Circle().stroke(.white, lineWidth: 2))
                        .frame(width: 44, height: 44).contentShape(.circle)
                        .onTapGesture(perform: toggle)
                        .accessibilityHidden(true)
                        .position(item.point)
                    Button(action: toggle) {
                        Text(item.tip.name).font(Theme.rounded(14)).lineLimit(1)
                            .foregroundStyle(isSelected ? .white : Theme.ink)
                            .frame(width: rect.width - 24)
                            .padding(.horizontal, 12).frame(height: rect.height)
                            .background(isSelected ? Theme.purple : Color.white.opacity(0.92), in: .rect(cornerRadius: 15))
                            .background(isSelected ? Theme.purpleShadow : .clear, in: RoundedRectangle(cornerRadius: 15).offset(y: 4))
                            .frame(minHeight: 44)
                            .contentShape(.rect)
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(isSelected ? .isSelected : [])
                    .animation(reduceMotion ? nil : .snappy, value: selected)
                    .position(x: rect.midX, y: rect.midY)
                    .zIndex(isSelected ? 1 : 0)
                }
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

#Preview("Tip card") {
    ZStack(alignment: .bottom) {
        Color.gray
        TipCard(tip: Tip(name: "ATmega328P", what: "Es el chip que corre tu programa: 8 bits a 16 MHz.",
                         tip: "Si se calienta mucho, algo está en corto.",
                         how: ["Lee las entradas de sus pines.", "Ejecuta tu programa, una instrucción tras otra.", "Prende o apaga sus salidas según el resultado."],
                         example: "En un Arduino Uno es el cerebro que hace parpadear el LED.", x: 0.5, y: 0.5)) {}
            .padding(16).padding(.top, 60).background(.white)
    }
}
