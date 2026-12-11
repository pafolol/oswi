import ARKit
import Combine
import RealityKit
import SwiftUI

// MARK: - HUD state

enum DimAxis: String {
    case width, depth, height
    /// One pill with all three sizes, used when the part is too small on screen for separate pills.
    case size
    var name: String {
        switch self {
        case .size: "Medidas"
        case .width: "Ancho"
        case .depth: "Profundidad"
        case .height: "Alto"
        }
    }
}

/// Where a dimension label sits on screen.
struct DimLabel: Identifiable, Equatable {
    let axis: DimAxis
    let point: CGPoint
    var id: DimAxis { axis }

    /// Below this distance (pt) two ~70 pt pills overlap.
    static let crowdedDistance: CGFloat = 60

    /// Centroid of the labels when any two sit closer than `crowdedDistance`, else nil.
    static func crowdedCentre(_ labels: [DimLabel]) -> CGPoint? {
        for (i, a) in labels.enumerated() {
            for b in labels[(i + 1)...] where hypot(a.point.x - b.point.x, a.point.y - b.point.y) < crowdedDistance {
                let n = CGFloat(labels.count)
                return CGPoint(x: labels.map(\.point.x).reduce(0, +) / n, y: labels.map(\.point.y).reduce(0, +) / n)
            }
        }
        return nil
    }
}

/// Own object so the per-frame label updates only re-render the overlay, not the whole screen.
@MainActor
final class DimLabelStore: ObservableObject {
    @Published var labels: [DimLabel] = []
}

/// Shared between the SwiftUI chrome and the AR coordinator.
@MainActor
final class ARHud: ObservableObject {
    @Published var placed = false
    @Published var showDims = true
    /// Real size of the model in metres (bounds at scale 1).
    @Published var extents: SIMD3<Float> = .zero
    let dimLabels = DimLabelStore()
    /// Set only when the user has pinched the model away from its real size.
    @Published var scalePercent: Int?
    weak var view: ARView?
    weak var model: ModelEntity?
    private var turnTarget = simd_quatf(angle: 0, axis: [0, 1, 0])
    private var turnEnds = Date.distantPast

    /// Quarter turn about the vertical axis; taps in quick succession keep adding up.
    func rotate(reduceMotion: Bool) {
        guard let model else { return }
        let base = Date() < turnEnds ? turnTarget : model.orientation
        turnTarget = simd_quatf(angle: .pi / 2, axis: [0, 1, 0]) * base
        if reduceMotion {
            model.orientation = turnTarget
        } else {
            turnEnds = Date().addingTimeInterval(0.3)
            model.move(to: Transform(scale: model.scale, rotation: turnTarget, translation: model.position),
                       relativeTo: model.parent, duration: 0.25, timingFunction: .easeInOut)
        }
    }

    /// The camera view with the measurement labels baked in (ARView.snapshot leaves SwiftUI out).
    func photo(unit: LengthUnit) async -> UIImage? {
        guard let view else { return nil }
        let snap: UIImage? = await withCheckedContinuation { continuation in
            view.snapshot(saveToHDR: false) { continuation.resume(returning: $0) }
        }
        guard let snap else { return nil }
        let size = view.bounds.size
        let renderer = ImageRenderer(content: ZStack(alignment: .topLeading) {
            Image(uiImage: snap).resizable().scaledToFill().frame(width: size.width, height: size.height).clipped()
            LiveDimLabels(store: dimLabels, extents: extents, unit: unit)
        }.frame(width: size.width, height: size.height))
        renderer.scale = snap.scale
        return renderer.uiImage
    }
}

struct Shot: Identifiable {
    let id = UUID()
    let image: UIImage
}

// MARK: - Screen

/// Tap a surface to place the project; pinch, rotate and drag it; baked animations loop.
struct ARProjectView: View {
    let project: Project
    @Environment(\.dismiss) private var dismiss
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @AppStorage("lengthUnit") private var unit: LengthUnit = .cm
    @StateObject private var hud = ARHud()
    @State private var status = "Mueve el teléfono y toca una superficie"
    /// Parts of a shared design with no bundled model.
    @State private var skipped = 0
    @State private var shot: Shot?
    @State private var shooting = false

    private static let glass = Color.white.opacity(0.9)

    var body: some View {
        ZStack {
            ARProjectContainer(project: project, hud: hud, status: $status, skipped: $skipped).ignoresSafeArea()
            if hud.showDims {
                LiveDimLabels(store: hud.dimLabels, extents: hud.extents, unit: unit)
                    .ignoresSafeArea().allowsHitTesting(false)
            }
            VStack(spacing: 10) {
                topRow
                if hud.showDims, let percent = hud.scalePercent {
                    Label("Escala \(percent) %", systemImage: "arrow.up.left.and.arrow.down.right")
                        .font(Theme.rounded(14))
                        .foregroundStyle(Theme.ink)
                        .padding(.horizontal, 12).padding(.vertical, 7)
                        .background(Theme.butter, in: .capsule)
                        .accessibilityLabel("Escala al \(percent) por ciento. Las medidas son del tamaño real.")
                }
                Spacer()
                Text(status)
                    .font(Theme.rounded(14, .bold))
                    .foregroundStyle(Theme.ink)
                    .multilineTextAlignment(.center)
                    .padding(.horizontal, 14).padding(.vertical, 8)
                    .background(Self.glass, in: .capsule)
                bottomRow
            }
            .padding(.horizontal, 16)
            .padding(.top, 8)
            .animation(reduceMotion ? nil : .snappy, value: hud.scalePercent)
        }
        .sheet(item: $shot) { ActivitySheet(image: $0.image).presentationDetents([.medium, .large]) }
    }

    private var topRow: some View {
        HStack(spacing: 10) {
            CircleButton(systemImage: "xmark", label: "Cerrar", background: Self.glass) { dismiss() }
            VStack(alignment: .leading, spacing: 0) {
                Text(project.name).font(Theme.rounded(16, .heavy)).foregroundStyle(Theme.ink).lineLimit(1)
                if skipped > 0 {
                    Text("\(skipped) piezas no se pudieron mostrar")
                        .font(Theme.rounded(11, .bold)).foregroundStyle(Color(hex: 0xB45309)).lineLimit(1)
                }
            }
            .padding(.horizontal, 16)
            .frame(maxWidth: .infinity, minHeight: 46, alignment: .leading)
            .background(Self.glass, in: .capsule)
            .accessibilityElement(children: .combine)
            UnitToggle(unit: $unit, background: Self.glass)
        }
    }

    private var bottomRow: some View {
        HStack(spacing: 14) {
            Button { hud.rotate(reduceMotion: reduceMotion) } label: {
                Image(systemName: "rotate.3d").font(.system(size: 22, weight: .bold)).frame(width: 56, height: 56)
            }
            .buttonStyle(ARControlStyle())
            .disabled(!hud.placed)
            .accessibilityLabel("Girar")
            .accessibilityHint("Gira el modelo 90 grados")

            Button { hud.showDims.toggle() } label: {
                Label("Medidas", systemImage: "ruler")
                    .font(Theme.rounded(18)).padding(.horizontal, 24).frame(height: 62)
            }
            .buttonStyle(hud.showDims ? ARControlStyle(fill: Theme.purple, ink: .white, shadow: Theme.purpleShadow, depth: 6)
                                      : ARControlStyle())
            .accessibilityValue(hud.showDims ? "Activadas" : "Desactivadas")
            .accessibilityAddTraits(.isToggle)

            Button {
                guard !shooting else { return }
                shooting = true
                Task {
                    if let image = await hud.photo(unit: unit) { shot = Shot(image: image) }
                    shooting = false
                }
            } label: {
                Image(systemName: "camera.fill").font(.system(size: 22, weight: .bold)).frame(width: 56, height: 56)
            }
            .buttonStyle(ARControlStyle())
            .disabled(shooting)
            .accessibilityLabel("Foto")
        }
        .animation(reduceMotion ? nil : .snappy(duration: 0.2), value: hud.showDims)
    }
}

/// Round / pill control that floats over the camera on a hard shadow.
private struct ARControlStyle: ButtonStyle {
    var fill = Color.white.opacity(0.9)
    var ink = Theme.ink
    var shadow = Color.black.opacity(0.2)
    var depth: CGFloat = 6
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        let drop = configuration.isPressed ? 2 : depth
        configuration.label
            .foregroundStyle(ink)
            .background(fill, in: .capsule)
            .background(shadow, in: Capsule().offset(y: drop))
            .offset(y: depth - drop)
            .padding(.bottom, depth)
            .opacity(isEnabled ? 1 : 0.5)
            .animation(.snappy(duration: 0.12), value: configuration.isPressed)
    }
}

/// Observes the label store so only this overlay updates every frame.
struct LiveDimLabels: View {
    @ObservedObject var store: DimLabelStore
    let extents: SIMD3<Float>
    let unit: LengthUnit

    var body: some View { DimLabels(labels: store.labels, extents: extents, unit: unit) }
}

/// White pills with the real size of each edge, centred on the projected midpoint.
struct DimLabels: View {
    let labels: [DimLabel]
    let extents: SIMD3<Float>
    let unit: LengthUnit

    var body: some View {
        ZStack(alignment: .topLeading) {
            Color.clear
            ForEach(labels) { label in
                let text = label.axis == .size
                    ? [DimAxis.width, .depth, .height].map { unit.value(Double(mm($0))) }.joined(separator: " × ") + " " + unit.rawValue
                    : unit.label(Double(mm(label.axis)))
                Text(text)
                    .font(Theme.rounded(15))
                    .monospacedDigit()
                    .foregroundStyle(Theme.ink)
                    .padding(.horizontal, 12).padding(.vertical, 6)
                    .background(.white, in: .rect(cornerRadius: 14))
                    .background(Theme.purple, in: RoundedRectangle(cornerRadius: 14).offset(y: 5))
                    .fixedSize()
                    .position(label.point)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel("\(label.axis.name): \(text)")
            }
        }
    }

    private func mm(_ axis: DimAxis) -> Float {
        switch axis {
        case .width: extents.x * 1000
        case .depth: extents.z * 1000
        case .height: extents.y * 1000
        case .size: 0
        }
    }
}

private struct ActivitySheet: UIViewControllerRepresentable {
    let image: UIImage
    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: [image], applicationActivities: nil)
    }
    func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}
}

private struct ARProjectContainer: UIViewRepresentable {
    let project: Project
    let hud: ARHud
    @Binding var status: String
    @Binding var skipped: Int

    func makeUIView(context: Context) -> ARView {
        let view = ARView(frame: .zero)
        let config = ARWorldTrackingConfiguration()
        config.planeDetection = [.horizontal]
        config.environmentTexturing = .automatic
        view.session.run(config)

        let coaching = ARCoachingOverlayView()
        coaching.session = view.session
        coaching.goal = .horizontalPlane
        coaching.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(coaching)

        view.addGestureRecognizer(UITapGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.tap)))
        context.coordinator.view = view
        hud.view = view
        context.coordinator.observe(view)
        context.coordinator.loadModel()
        return view
    }

    func updateUIView(_ view: ARView, context: Context) {}

    static func dismantleUIView(_ view: ARView, coordinator: Coordinator) {
        coordinator.updates?.cancel()
        view.session.pause()
    }

    func makeCoordinator() -> Coordinator { Coordinator(project: project, hud: hud, status: $status, skipped: $skipped) }

    final class Coordinator: NSObject {
        let project: Project
        let hud: ARHud
        let status: Binding<String>
        let skipped: Binding<Int>
        weak var view: ARView?
        private var model: ModelEntity?
        private var anchor: AnchorEntity?
        /// Dimension lines (children of the model, so they follow every gesture) and their midpoints in model space.
        private var dims: Entity?
        private var dimMidpoints: [(axis: DimAxis, point: SIMD3<Float>)] = []
        var updates: Cancellable?

        init(project: Project, hud: ARHud, status: Binding<String>, skipped: Binding<Int>) {
            self.project = project
            self.hud = hud
            self.status = status
            self.skipped = skipped
        }

        func loadModel() {
            Task { @MainActor in
                do {
                    let entity: Entity
                    if let parts = project.parts {
                        entity = try await assemble(parts)
                    } else if let url = project.modelURL {
                        status.wrappedValue = "Descargando modelo…"
                        entity = try await Entity(contentsOf: ProjectLoader.localModelFile(url))
                    } else {
                        entity = ModelEntity(mesh: .generateBox(size: 0.1, cornerRadius: 0.01),
                                             materials: [SimpleMaterial(color: .systemOrange, isMetallic: false)])
                    }
                    entity.scale *= project.scale ?? 1
                    let holder = Self.wrapForGestures(entity)
                    // Real size: measured in the holder's own space, so pinch scaling never leaks in.
                    let bounds = holder.visualBounds(relativeTo: holder)
                    if !bounds.isEmpty {
                        let (lines, midpoints) = Self.makeDims(bounds)
                        holder.addChild(lines)
                        dims = lines
                        dimMidpoints = midpoints
                        hud.extents = bounds.extents
                    }
                    hud.model = holder
                    model = holder
                    status.wrappedValue = "Toca una superficie para colocarlo"
                } catch {
                    status.wrappedValue = "No se pudo cargar el modelo: \(error.localizedDescription)"
                }
            }
        }

        /// A shared design: every part from its bundled `<catalog_id>.usdz` (or a plain box/cylinder for custom parts),
        /// placed like the desktop view does. Parts we can't build are counted, not fatal.
        @MainActor private func assemble(_ parts: [Project.Part]) async throws -> Entity {
            let root = Entity()
            var missing = 0
            for part in parts {
                guard let entity = await Self.entity(for: part) else { missing += 1; continue }
                let placement = part.placement
                entity.position = placement.position
                entity.orientation = placement.orientation
                root.addChild(entity)
            }
            skipped.wrappedValue = missing
            if root.children.isEmpty {
                throw URLError(.fileDoesNotExist, userInfo: [NSLocalizedDescriptionKey: "Ninguna pieza se pudo mostrar."])
            }
            return root
        }

        @MainActor private static func entity(for part: Project.Part) async -> Entity? {
            if let id = part.catalogID {
                guard let url = Bundle.main.url(forResource: id, withExtension: "usdz") else { return nil }
                return try? await Entity(contentsOf: url)
            }
            guard let custom = part.custom else { return nil }
            let size = custom.size * 0.001
            let mesh = custom.shape == "cylinder"
                ? MeshResource.generateCylinder(height: size.y, radius: size.x / 2)
                : MeshResource.generateBox(size: size)
            let shape = ModelEntity(mesh: mesh, materials: [SimpleMaterial(color: UIColor(hex: custom.color), isMetallic: false)])
            // Custom parts are centred on their own origin; the desktop puts the part's origin at their base.
            shape.position.y = size.y / 2
            let holder = Entity()
            holder.addChild(shape)
            return holder
        }

        /// Gestures need a HasCollision entity, so the model goes inside one sized to its bounds.
        private static func wrapForGestures(_ entity: Entity) -> ModelEntity {
            let holder = ModelEntity()
            holder.addChild(entity)
            let bounds = entity.visualBounds(relativeTo: holder)
            // Sit the model on the surface instead of sinking half into it.
            entity.position.y -= bounds.min.y
            holder.collision = CollisionComponent(shapes: [
                ShapeResource.generateBox(size: bounds.extents).offsetBy(translation: [bounds.center.x, bounds.extents.y / 2, bounds.center.z])
            ])
            return holder
        }

        /// White unlit bars along three edges of the bounding box (width X, depth Z, height Y) with end caps.
        /// Thickness follows the box diagonal so lines read as ~2-3 px for a resistor and for a whole rover.
        private static func makeDims(_ bounds: BoundingBox) -> (Entity, [(axis: DimAxis, point: SIMD3<Float>)]) {
            let lo = bounds.min, hi = bounds.max
            let thickness = min(max(length(bounds.extents) * 0.012, 0.0006), 0.004)
            let edges: [(DimAxis, SIMD3<Float>, SIMD3<Float>)] = [
                (.width, [lo.x, lo.y, hi.z], [hi.x, lo.y, hi.z]),
                (.depth, [hi.x, lo.y, lo.z], [hi.x, lo.y, hi.z]),
                (.height, [lo.x, lo.y, hi.z], [lo.x, hi.y, hi.z]),
            ]
            let material = UnlitMaterial(color: .white)
            let root = Entity()
            var midpoints: [(axis: DimAxis, point: SIMD3<Float>)] = []
            for (axis, a, b) in edges where length(b - a) > 0.0005 {
                func bar(_ size: SIMD3<Float>, at position: SIMD3<Float>) {
                    let bar = ModelEntity(mesh: .generateBox(size: size), materials: [material])
                    bar.position = position
                    root.addChild(bar)
                }
                bar(SIMD3(repeating: thickness) + abs(b - a), at: (a + b) / 2)
                bar(SIMD3(repeating: thickness * 2.4), at: a)
                bar(SIMD3(repeating: thickness * 2.4), at: b)
                midpoints.append((axis, (a + b) / 2))
            }
            return (root, midpoints)
        }

        func observe(_ view: ARView) {
            updates = view.scene.subscribe(to: SceneEvents.Update.self) { [weak self] _ in
                MainActor.assumeIsolated { self?.tick() }
            }
        }

        /// Every frame: project each line's midpoint to the screen for the SwiftUI labels, and track the pinch scale.
        @MainActor private func tick() {
            guard let view, let model, model.scene != nil else { return }
            let scale = model.scale.x
            let percent = abs(scale - 1) > 0.02 ? Int((scale * 100).rounded()) : nil
            if hud.scalePercent != percent { hud.scalePercent = percent }
            dims?.isEnabled = hud.showDims

            var labels: [DimLabel] = []
            if hud.showDims {
                let camera = view.cameraTransform.matrix
                let eye = SIMD3(camera.columns.3.x, camera.columns.3.y, camera.columns.3.z)
                let forward = -SIMD3(camera.columns.2.x, camera.columns.2.y, camera.columns.2.z)
                let screen = view.bounds.insetBy(dx: -40, dy: -40)
                for (axis, local) in dimMidpoints {
                    let world = model.convert(position: local, to: nil)
                    guard dot(world - eye, forward) > 0.05,
                          let point = view.project(world), screen.contains(point) else { continue }
                    // Whole points: sub-point jitter must not republish every frame.
                    labels.append(DimLabel(axis: axis, point: CGPoint(x: point.x.rounded(), y: point.y.rounded())))
                }
                // Tiny part: the pills would pile up, so show one with all three sizes.
                if let centre = DimLabel.crowdedCentre(labels) {
                    labels = [DimLabel(axis: .size, point: CGPoint(x: centre.x.rounded(), y: centre.y.rounded()))]
                }
            }
            if hud.dimLabels.labels != labels { hud.dimLabels.labels = labels }
        }

        @MainActor @objc func tap(_ gesture: UITapGestureRecognizer) {
            guard let view, let model else { return }
            let point = gesture.location(in: view)
            // Taps on the placed model are for gestures, not re-placing.
            if anchor != nil, view.entity(at: point) != nil { return }
            guard let hit = view.raycast(from: point, allowing: .estimatedPlane, alignment: .horizontal).first else { return }

            let firstPlacement = anchor == nil
            anchor?.removeFromParent()
            let newAnchor = AnchorEntity(world: hit.worldTransform)
            newAnchor.addChild(model)
            view.scene.addAnchor(newAnchor)
            anchor = newAnchor
            if firstPlacement {
                hud.placed = true
                view.installGestures([.rotation, .scale, .translation], for: model)
                playAnimations(model)
            }
            status.wrappedValue = "Pellizca para escalar · gira con dos dedos"
        }

        /// USDZ files can carry their animations on any child, so play them all.
        private func playAnimations(_ entity: Entity) {
            for animation in entity.availableAnimations {
                entity.playAnimation(animation.repeat())
            }
            entity.children.forEach(playAnimations)
        }
    }
}

private extension UIColor {
    /// `#rrggbb`; anything else is grey.
    convenience init(hex: String) {
        let value = UInt32(hex.trimmingCharacters(in: CharacterSet(charactersIn: "#")), radix: 16) ?? 0x808080
        self.init(red: CGFloat((value >> 16) & 0xff) / 255, green: CGFloat((value >> 8) & 0xff) / 255, blue: CGFloat(value & 0xff) / 255, alpha: 1)
    }
}

#Preview("Cotas") {
    ZStack {
        Color.brown
        DimLabels(labels: [DimLabel(axis: .width, point: CGPoint(x: 195, y: 500)),
                           DimLabel(axis: .depth, point: CGPoint(x: 320, y: 380)),
                           DimLabel(axis: .height, point: CGPoint(x: 60, y: 420))],
                  extents: [0.0686, 0.015, 0.0534], unit: .cm)
    }
}
