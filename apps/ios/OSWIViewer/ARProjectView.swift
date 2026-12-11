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

/// Pure numbers behind placement, kept apart from RealityKit so they can be unit-tested.
enum PlacementMath {
    /// Parts smaller than this (largest side, metres) get the "Ver grande" button.
    static let tinyLimit: Float = 0.03
    /// Largest side of a tiny part when shown enlarged.
    static let bigSide: Float = 0.15

    static func isTiny(_ extents: SIMD3<Float>) -> Bool {
        let largest = extents.max()
        return largest > 0 && largest < tinyLimit
    }

    static func bigScale(for extents: SIMD3<Float>) -> Float { bigSide / extents.max() }

    /// Smallest footprint the gestures can grab: a 1 cm resistor is otherwise nearly impossible to pinch or drag.
    static let minTouchSide: Float = 0.08

    /// Collision box for the gestures, in model space: the real bounds, padded so that on screen (after `scale`)
    /// it's at least `minTouchSide` wide and 2 cm tall. Padding in real metres keeps an enlarged part from
    /// swallowing every tap on the table.
    static func touchSize(for extents: SIMD3<Float>, scale: Float = 1) -> SIMD3<Float> {
        let side = minTouchSide / scale
        return SIMD3(max(extents.x, side), max(extents.y, 0.02 / scale), max(extents.z, side))
    }

    /// Pinch and +/- stay between 10 % and 30×: past that the model vanishes or swallows the room.
    static func clampScale(_ scale: Float) -> Float { min(max(scale, 0.1), 30) }

    /// "×2.4", "×0.5": scale rounded to a tenth; nil when that reads as real size (×1.0).
    static func scaleLabel(_ scale: Float) -> String? {
        let tenths = Int((scale * 10).rounded())
        return tenths == 10 ? nil : "×\(tenths / 10).\(tenths % 10)"
    }

    /// One tap of the + / − buttons.
    static let zoomStep: Float = 1.25

    /// Where the 1:1 ghost goes along the model's x so its left edge sits 2 cm past the scaled model's right edge.
    /// The pinch scales around the holder origin, which for shared designs isn't the content's centre.
    static func ghostOffset(minX: Float, maxX: Float, factor: Float) -> Float {
        factor * maxX - minX + 0.02
    }

    /// Start height of the drop: 6-8 cm, closer to 8 for bigger models.
    static func dropHeight(for extents: SIMD3<Float>) -> Float { min(max(extents.max() * 0.4, 0.06), 0.08) }

    /// One lerp step toward `target`; a jump over a metre is a different surface, so it snaps.
    static func smoothed(from current: SIMD3<Float>, toward target: SIMD3<Float>, factor: Float = 0.3) -> SIMD3<Float> {
        distance(current, target) > 1 ? target : current + (target - current) * factor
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
    @Published var scaleLabel: String?
    /// Tiny part currently shown at ~15 cm.
    @Published var enlarged = false
    /// "Armar": the guide, the step shown (nil = mode off; `guide.count` = finished) and the see-through comparison.
    @Published var guide: [GuideStep] = []
    @Published var guideStep: Int?
    @Published var compare = false
    /// True from tap until the drop has settled: move/turn/scale animations would fight it.
    var locked = false
    weak var view: ARView?
    weak var model: ModelEntity?
    private var turnTarget = simd_quatf(angle: 0, axis: [0, 1, 0])
    private var turnEnds = Date.distantPast

    /// Quarter turn about the vertical axis; taps in quick succession keep adding up.
    func rotate(reduceMotion: Bool) {
        guard let model, !locked else { return }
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

    /// Tiny parts: toggle between real size and ~15 cm on the longest side.
    func toggleSize(reduceMotion: Bool) {
        guard let model, !locked else { return }
        enlarged = model.scale.x < 1.02
        scale(to: enlarged ? PlacementMath.bigScale(for: extents) : 1, reduceMotion: reduceMotion)
    }

    /// Back to 1:1 after any pinch.
    var realSizePending = false

    func resetSize(reduceMotion: Bool) {
        enlarged = false
        scale(to: 1, reduceMotion: reduceMotion)
    }

    /// Armar starts at real size, because the point is to hold the model against a physical build.
    func enterGuide(_ steps: [GuideStep], reduceMotion: Bool) {
        guard !steps.isEmpty else { return }
        guide = steps
        compare = false
        // While the model is still dropping into place, scale(to:) is ignored: apply it once it lands.
        if locked { realSizePending = true } else if placed { resetSize(reduceMotion: reduceMotion) }
        goToStep(0)
    }

    func exitGuide() {
        guideStep = nil
        compare = false
    }

    func goToStep(_ step: Int) {
        let clamped = min(max(step, 0), guide.count)
        guideStep = clamped
        let text = guide.indices.contains(clamped)
            ? "\(GuideProgress.heading(step: clamped, count: guide.count)): \(guide[clamped].title)"
            : "¡Listo! Tu proyecto quedó armado."
        AccessibilityNotification.Announcement(text).post()
    }

    private var zoomTarget: Float = 1
    private var zoomEnds = Date.distantPast

    /// + / − buttons; taps in quick succession keep multiplying instead of restarting from mid-animation.
    func zoom(by step: Float, reduceMotion: Bool) {
        guard let model, !locked else { return }
        let base = Date() < zoomEnds ? zoomTarget : model.scale.x
        zoomTarget = PlacementMath.clampScale(base * step)
        zoomEnds = Date().addingTimeInterval(0.3)
        scale(to: zoomTarget, reduceMotion: reduceMotion)
    }

    private func scale(to factor: Float, reduceMotion: Bool) {
        guard let model, !locked else { return }
        let target = Transform(scale: SIMD3(repeating: factor), rotation: model.orientation, translation: model.position)
        if reduceMotion {
            model.transform = target
        } else {
            model.move(to: target, relativeTo: model.parent, duration: 0.3, timingFunction: .easeInOut)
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
    @State private var status = "Mueve el teléfono despacio para encontrar la mesa"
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
                let scaled = hud.scaleLabel != nil
                if hud.guideStep == nil, hud.placed, let steps = project.guide, !steps.isEmpty {
                    Button { hud.enterGuide(steps, reduceMotion: reduceMotion) } label: {
                        Label("Armar", systemImage: "list.number")
                            .font(Theme.rounded(15)).padding(.horizontal, 18).frame(height: 44)
                    }
                    .buttonStyle(ARControlStyle())
                    .accessibilityHint("Te lleva paso a paso para armarlo a tamaño real")
                }
                if hud.guideStep == nil, hud.placed, scaled || PlacementMath.isTiny(hud.extents) {
                    Button {
                        scaled ? hud.resetSize(reduceMotion: reduceMotion) : hud.toggleSize(reduceMotion: reduceMotion)
                    } label: {
                        Label(scaled ? "Tamaño real" : "Ver grande",
                              systemImage: scaled ? "minus.magnifyingglass" : "plus.magnifyingglass")
                            .font(Theme.rounded(15)).padding(.horizontal, 18).frame(height: 44)
                    }
                    .buttonStyle(ARControlStyle())
                    .accessibilityHint(scaled ? "Vuelve al tamaño real" : "Agranda la pieza a unos 15 centímetros")
                }
                if hud.showDims, let label = hud.scaleLabel {
                    Label(label, systemImage: "arrow.up.left.and.arrow.down.right")
                        .font(Theme.rounded(14))
                        .monospacedDigit()
                        .foregroundStyle(Theme.ink)
                        .padding(.horizontal, 12).padding(.vertical, 7)
                        .background(Theme.butter, in: .capsule)
                        .accessibilityLabel("Escala \(label.dropFirst()) veces. Las cotas y la copia transparente son del tamaño real.")
                }
                Spacer()
                if !status.isEmpty {
                    Text(status)
                        .font(Theme.rounded(14, .bold))
                        .foregroundStyle(Theme.ink)
                        .multilineTextAlignment(.center)
                        .padding(.horizontal, 14).padding(.vertical, 8)
                        .background(Self.glass, in: .capsule)
                        .transition(.opacity)
                }
                if let step = hud.guideStep {
                    GuidePanel(guide: hud.guide, step: step, compare: hud.compare,
                               previous: { hud.goToStep(step - 1) },
                               next: { hud.goToStep(step + 1) },
                               toggleCompare: { hud.compare.toggle() },
                               rotate: { hud.rotate(reduceMotion: reduceMotion) },
                               exit: { hud.exitGuide() })
                } else {
                    bottomRow
                }
            }
            .padding(.horizontal, 16)
            .padding(.top, 8)
            .animation(reduceMotion ? nil : .snappy, value: hud.scaleLabel)
            .animation(reduceMotion ? nil : .easeOut(duration: 0.25), value: status.isEmpty)
            if hud.placed, hud.guideStep == nil { zoomButtons }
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

    /// Big + / − on the right edge, thumb height, for anyone who'd rather not pinch.
    private var zoomButtons: some View {
        VStack(spacing: 12) {
            zoomButton("plus", label: "Agrandar", step: PlacementMath.zoomStep)
            zoomButton("minus", label: "Achicar", step: 1 / PlacementMath.zoomStep)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .trailing)
        .padding(.trailing, 16)
    }

    private func zoomButton(_ symbol: String, label: String, step: Float) -> some View {
        Button { hud.zoom(by: step, reduceMotion: reduceMotion) } label: {
            Image(systemName: symbol).font(.system(size: 24, weight: .heavy)).frame(width: 60, height: 60)
        }
        .buttonStyle(ARControlStyle())
        .buttonRepeatBehavior(.enabled)
        .accessibilityLabel(label)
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
        // Hands and arms in front of the model hide it (A12+, no LiDAR needed).
        if ARWorldTrackingConfiguration.supportsFrameSemantics(.personSegmentationWithDepth) {
            config.frameSemantics.insert(.personSegmentationWithDepth)
        }
        view.session.run(config)

        let coaching = ARCoachingOverlayView()
        coaching.session = view.session
        coaching.goal = .horizontalPlane
        coaching.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(coaching)

        view.addGestureRecognizer(UITapGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.tap)))
        // Pinch anywhere on screen: RealityKit's own scale gesture only starts when both fingers land on the model.
        let pinch = UIPinchGestureRecognizer(target: context.coordinator, action: #selector(Coordinator.pinch))
        pinch.delegate = context.coordinator
        view.addGestureRecognizer(pinch)
        context.coordinator.view = view
        hud.view = view
        context.coordinator.observe(view)
        context.coordinator.loadModel()
        return view
    }

    func updateUIView(_ view: ARView, context: Context) {}

    static func dismantleUIView(_ view: ARView, coordinator: Coordinator) {
        coordinator.teardown()
        view.session.pause()
    }

    func makeCoordinator() -> Coordinator { Coordinator(project: project, hud: hud, status: $status, skipped: $skipped) }

    final class Coordinator: NSObject, UIGestureRecognizerDelegate {
        let project: Project
        let hud: ARHud
        let status: Binding<String>
        let skipped: Binding<Int>
        weak var view: ARView?
        private var model: ModelEntity?
        private var anchor: AnchorEntity?
        /// The ARKit anchor behind `anchor`: ARKit keeps refining it as tracking improves.
        private var arAnchor: ARAnchor?
        /// Ghost + reticle that follow the screen-centre raycast until the first placement (world-space, so no anchor of its own).
        private var preview: Entity?
        private var gestures: [EntityGestureRecognizer] = []
        private var missedFrames = 0
        private var lastStatus = ""
        /// The user has pinched, rotated or dragged once: the gesture hint has done its job and stays hidden.
        private var gesturesLearned = false
        /// Model is parked invisible until ARKit has resolved its new anchor, so it never flashes at the world origin.
        private var pending: (rest: Transform, firstTime: Bool, deadline: Date)?
        private var dropTask: Task<Void, Never>?
        /// Dimension lines (children of the model, so they follow every gesture) and their midpoints in model space.
        private var dims: Entity?
        private var dimMidpoints: [(axis: DimAxis, point: SIMD3<Float>)] = []
        /// Translucent 1:1 copy that stands beside the model while it's scaled, so real and scaled size read side by side.
        private var sizeGhost: Entity?
        /// The model's x extent in holder space at 1:1, for placing `sizeGhost`.
        private var spanX: (min: Float, max: Float) = (0, 0)
        /// 1:1 bounds in holder space, to resize the touch box when the scale changes.
        private var realBounds: BoundingBox?
        /// Part entities by graph part id, so "Armar" can show, hide and highlight them one by one.
        private var partEntities: [String: Entity] = [:]
        private struct GuideKey: Equatable { var step: Int?; var compare: Bool }
        private var appliedGuide = GuideKey(step: nil, compare: false)
        /// Highlighted parts of the current step with their peak opacity; they pulse every frame.
        private var pulsing: [(entity: Entity, peak: Float)] = []
        /// Materials swapped out for the highlight tint, to put back.
        private var originalMaterials: [ObjectIdentifier: [any RealityKit.Material]] = [:]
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
                    makePreview(of: holder, footprint: bounds.isEmpty ? [0.1, 0, 0.1] : bounds.extents)
                    sizeGhost = Self.makeSizeGhost(of: holder)
                    spanX = (bounds.min.x, bounds.max.x)
                    realBounds = bounds
                    Self.forEachEntity(holder) { if $0.components.has(ModelComponent.self) { $0.components.set(GroundingShadowComponent(castsShadow: true)) } }
                    if !bounds.isEmpty {
                        if let blob = Self.makeContactShadow(bounds) { holder.addChild(blob) }
                        let (lines, midpoints) = Self.makeDims(bounds)
                        holder.addChild(lines)
                        dims = lines
                        dimMidpoints = midpoints
                        hud.extents = bounds.extents
                    }
                    hud.model = holder
                    model = holder
                    lastStatus = "Mueve el teléfono despacio para encontrar la mesa"
                    status.wrappedValue = lastStatus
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
            let models = await PartModels.load(Set(parts.compactMap(\.catalogID)))
            for part in parts {
                guard let entity = Self.entity(for: part, models: models) else { missing += 1; continue }
                let placement = part.placement
                entity.position = placement.position
                entity.orientation = placement.orientation
                root.addChild(entity)
                if let id = part.id { partEntities[id] = entity }
            }
            skipped.wrappedValue = missing
            if root.children.isEmpty {
                throw URLError(.fileDoesNotExist, userInfo: [NSLocalizedDescriptionKey: "Ninguna pieza se pudo mostrar."])
            }
            return root
        }

        @MainActor private static func entity(for part: Project.Part, models: [String: Entity]) -> Entity? {
            if let id = part.catalogID {
                return models[id]?.clone(recursive: true)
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
            setTouchBox(holder, bounds: entity.visualBounds(relativeTo: holder), scale: 1)
            return holder
        }

        private static func setTouchBox(_ holder: ModelEntity, bounds: BoundingBox, scale: Float) {
            let touch = PlacementMath.touchSize(for: bounds.extents, scale: scale)
            holder.collision = CollisionComponent(shapes: [
                ShapeResource.generateBox(size: touch).offsetBy(translation: [bounds.center.x, bounds.min.y + touch.y / 2, bounds.center.z])
            ])
        }

        /// Cloned before the dims and contact shadow are added, so it's just the model: tinted, collision-free.
        private static func makeSizeGhost(of holder: ModelEntity) -> Entity {
            let ghost = holder.clone(recursive: true)
            // Flat brand-purple silhouette: a see-through copy of the real textures got lost against tables and floors.
            var tint = UnlitMaterial(color: UIColor(hex: "7A5AF8"))
            tint.blending = .transparent(opacity: 0.6)
            forEachEntity(ghost) { entity in
                entity.components.remove(CollisionComponent.self)
                if var model = entity.components[ModelComponent.self] {
                    model.materials = model.materials.map { _ in tint }
                    entity.components.set(model)
                }
            }
            ghost.isEnabled = false
            return ghost
        }

        private static func forEachEntity(_ entity: Entity, _ body: (Entity) -> Void) {
            body(entity)
            entity.children.forEach { forEachEntity($0, body) }
        }

        /// Draws into a transparent RGBA texture for an unlit, alpha-blended plane.
        private static func transparentMaterial(side: CGFloat = 256, draw: (CGContext, CGRect) -> Void) -> UnlitMaterial? {
            let format = UIGraphicsImageRendererFormat()
            format.scale = 1
            format.opaque = false
            let rect = CGRect(x: 0, y: 0, width: side, height: side)
            let image = UIGraphicsImageRenderer(size: rect.size, format: format).image { draw($0.cgContext, rect) }
            guard let cgImage = image.cgImage, let texture = try? TextureResource(image: cgImage, options: .init(semantic: .color)) else { return nil }
            var material = UnlitMaterial()
            material.color = .init(tint: .white, texture: .init(texture))
            material.blending = .transparent(opacity: 1.0)
            return material
        }

        /// Soft dark ellipse under the model, a child of the holder so it follows move/rotate/scale.
        private static func makeContactShadow(_ bounds: BoundingBox) -> ModelEntity? {
            let material = transparentMaterial { ctx, rect in
                let gradient = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(),
                                          colors: [UIColor(white: 0, alpha: 0.5).cgColor, UIColor(white: 0, alpha: 0.22).cgColor, UIColor(white: 0, alpha: 0).cgColor] as CFArray,
                                          locations: [0, 0.55, 1])!
                let centre = CGPoint(x: rect.midX, y: rect.midY)
                ctx.drawRadialGradient(gradient, startCenter: centre, startRadius: 0, endCenter: centre, endRadius: rect.width / 2, options: [])
            }
            guard let material else { return nil }
            let mesh = MeshResource.generatePlane(width: max(bounds.extents.x * 1.5, 0.012), depth: max(bounds.extents.z * 1.5, 0.012))
            let shadow = ModelEntity(mesh: mesh, materials: [material])
            shadow.position = [bounds.center.x, 0.0005, bounds.center.z]
            return shadow
        }

        /// Translucent clone of the model plus a flat ring, both unlit/collision-free so taps ignore them.
        @MainActor private func makePreview(of holder: ModelEntity, footprint: SIMD3<Float>) {
            guard let view else { return }
            let ghost = holder.clone(recursive: true)
            Self.forEachEntity(ghost) { $0.components.remove(CollisionComponent.self) }
            ghost.components.set(OpacityComponent(opacity: 0.45))

            let pivot = Entity()
            pivot.addChild(ghost)
            let radius = min(max(max(footprint.x, footprint.z) * 0.6, 0.03), 0.3)
            let ring = Self.transparentMaterial { ctx, rect in
                let centre = CGPoint(x: rect.midX, y: rect.midY)
                let r = rect.width / 2
                ctx.setFillColor(UIColor(white: 1, alpha: 0.12).cgColor)
                ctx.fillEllipse(in: rect.insetBy(dx: r * 0.1, dy: r * 0.1))
                ctx.setStrokeColor(UIColor(hex: "7A5AF8").withAlphaComponent(0.35).cgColor)
                ctx.setLineWidth(r * 0.16)
                ctx.strokeEllipse(in: CGRect(x: centre.x - r * 0.88, y: centre.y - r * 0.88, width: r * 1.76, height: r * 1.76))
                ctx.setStrokeColor(UIColor.white.cgColor)
                ctx.setLineWidth(r * 0.06)
                ctx.strokeEllipse(in: CGRect(x: centre.x - r * 0.9, y: centre.y - r * 0.9, width: r * 1.8, height: r * 1.8))
            }
            if let ring {
                let disc = ModelEntity(mesh: .generatePlane(width: radius * 2, depth: radius * 2), materials: [ring])
                disc.position.y = 0.003
                pivot.addChild(disc)
            }
            pivot.isEnabled = false
            let root = AnchorEntity(world: .zero)
            root.addChild(pivot)
            view.scene.addAnchor(root)
            preview = pivot
        }

        /// Detected plane geometry first, then ARKit's estimate. No infinite planes: a detected floor's infinite
        /// extension would catch rays aimed at a table that isn't detected yet and sink the model into it.
        private func surfaceHit(at point: CGPoint) -> ARRaycastResult? {
            guard let view else { return nil }
            for target in [ARRaycastQuery.Target.existingPlaneGeometry, .estimatedPlane] {
                if let hit = view.raycast(from: point, allowing: target, alignment: .horizontal).first { return hit }
            }
            return nil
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

        func teardown() {
            updates?.cancel()
            dropTask?.cancel()
        }

        func observe(_ view: ARView) {
            updates = view.scene.subscribe(to: SceneEvents.Update.self) { [weak self] _ in
                MainActor.assumeIsolated { self?.tick() }
            }
        }

        /// Every frame: project each line's midpoint to the screen for the SwiftUI labels, and track the pinch scale.
        @MainActor private func tick() {
            guard let view, let model else { return }
            syncGuide()
            guard anchor != nil else { updatePreview(in: view); return }
            guard model.scene != nil else { return }
            for gesture in gestures where gesture.isEnabled == hud.locked { gesture.isEnabled = !hud.locked }
            if let pending, anchor?.isAnchored == true || Date() > pending.deadline { reveal(model, pending) }
            if !hud.locked, hud.realSizePending {
                hud.realSizePending = false
                if hud.guideStep != nil { hud.resetSize(reduceMotion: UIAccessibility.isReduceMotionEnabled) }
            }
            if !hud.locked {
                let scale = model.scale.x
                let label = PlacementMath.scaleLabel(scale)
                if hud.scaleLabel != label {
                    hud.scaleLabel = label
                    if let realBounds { Self.setTouchBox(model, bounds: realBounds, scale: scale) }
                }
                if hud.enlarged != (scale > 1.02) { hud.enlarged = scale > 1.02 }
            }
            dims?.isEnabled = hud.showDims
            if let sizeGhost {
                let scale = model.scale.x
                // Shown with the scale chip; Armar is always 1:1 and the ghost has every part, so it stays away.
                sizeGhost.isEnabled = !hud.locked && pending == nil && hud.scaleLabel != nil && hud.guideStep == nil
                if sizeGhost.isEnabled {
                    sizeGhost.orientation = model.orientation
                    let offset = PlacementMath.ghostOffset(minX: spanX.min, maxX: spanX.max, factor: scale)
                    sizeGhost.position = model.position + model.orientation.act([offset, 0, 0])
                }
            }

            var labels: [DimLabel] = []
            if hud.showDims, pending == nil {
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

        // MARK: Armar glue (the rules live in GuideProgress)

        private static let highlight = SimpleMaterial(color: UIColor(hex: "FFD84D"), roughness: 0.45, isMetallic: false)

        /// Re-applies the look only when the step or "Comparar" changed; the pulse of highlighted parts runs every frame.
        @MainActor private func syncGuide() {
            let key = GuideKey(step: hud.guideStep, compare: hud.compare)
            if key != appliedGuide {
                appliedGuide = key
                applyGuide(key)
            }
            guard !pulsing.isEmpty else { return }
            let pulse = UIAccessibility.isReduceMotionEnabled ? 1 : GuideProgress.pulse(at: CACurrentMediaTime())
            for (entity, peak) in pulsing { entity.components.set(OpacityComponent(opacity: peak * pulse)) }
        }

        @MainActor private func applyGuide(_ key: GuideKey) {
            pulsing = []
            for (id, entity) in partEntities {
                guard let step = key.step else {
                    entity.isEnabled = true
                    setMaterials(of: entity, tinted: false)
                    entity.components.remove(OpacityComponent.self)
                    continue
                }
                let look = GuideProgress.look(GuideProgress.state(of: id, at: step, in: hud.guide), compare: key.compare)
                entity.isEnabled = look.visible
                setMaterials(of: entity, tinted: look.highlighted)
                if look.opacity < 1 {
                    entity.components.set(OpacityComponent(opacity: look.opacity))
                } else {
                    entity.components.remove(OpacityComponent.self)
                }
                if look.highlighted { pulsing.append((entity, look.opacity)) }
            }
        }

        private func setMaterials(of part: Entity, tinted: Bool) {
            Self.forEachEntity(part) { entity in
                guard var model = entity.components[ModelComponent.self] else { return }
                let key = ObjectIdentifier(entity)
                if tinted {
                    if originalMaterials[key] == nil { originalMaterials[key] = model.materials }
                    model.materials = model.materials.map { _ in Self.highlight }
                } else if let original = originalMaterials.removeValue(forKey: key) {
                    model.materials = original
                } else {
                    return
                }
                entity.components.set(model)
            }
        }

        @objc private func userGestured(_ gesture: UIGestureRecognizer) {
            guard gesture.state == .began, !gesturesLearned else { return }
            gesturesLearned = true
            setStatus("")
        }

        private func setStatus(_ text: String) {
            guard text != lastStatus else { return }
            lastStatus = text
            status.wrappedValue = text
        }

        /// Before the first placement: ring + ghost follow the screen-centre raycast, smoothed so they don't jitter.
        @MainActor private func updatePreview(in view: ARView) {
            guard let preview, view.bounds.width > 0 else { return }
            guard let hit = surfaceHit(at: CGPoint(x: view.bounds.midX, y: view.bounds.midY)) else {
                // A few missed frames are noise; only hide once the surface is really gone.
                missedFrames += 1
                if missedFrames > 6 {
                    preview.isEnabled = false
                    setStatus("Mueve el teléfono despacio para encontrar la mesa")
                }
                return
            }
            missedFrames = 0
            let t = hit.worldTransform
            let target = SIMD3(t.columns.3.x, t.columns.3.y, t.columns.3.z)
            let rotation = simd_quatf(t)
            if preview.isEnabled {
                preview.setPosition(PlacementMath.smoothed(from: preview.position(relativeTo: nil), toward: target), relativeTo: nil)
                preview.setOrientation(simd_slerp(preview.orientation(relativeTo: nil), rotation, 0.3), relativeTo: nil)
            } else {
                preview.setPosition(target, relativeTo: nil)
                preview.setOrientation(rotation, relativeTo: nil)
                preview.isEnabled = true
            }
            setStatus("Toca para ponerlo aquí")
        }

        private var pinchStart: Float = 1

        @MainActor @objc func pinch(_ gesture: UIPinchGestureRecognizer) {
            guard let model, anchor != nil else { return }
            if gesture.state == .began {
                pinchStart = model.scale.x
                userGestured(gesture)
            }
            // Armar compares against a real build: it stays at real size.
            guard gesture.state == .changed, !hud.locked, hud.guideStep == nil else { return }
            model.scale = SIMD3(repeating: PlacementMath.clampScale(pinchStart * Float(gesture.scale)))
        }

        /// Pinch alongside RealityKit's two-finger rotate and drag.
        func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer,
                               shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool { true }

        @MainActor @objc func tap(_ gesture: UITapGestureRecognizer) {
            guard let view, let model, !hud.locked else { return }
            let point = gesture.location(in: view)
            // Taps on the placed model are for gestures, not re-placing.
            if anchor != nil, view.entity(at: point) != nil { return }
            let pose: simd_float4x4
            if anchor == nil, let preview, preview.isEnabled {
                pose = preview.transformMatrix(relativeTo: nil)
            } else if let hit = surfaceHit(at: point) {
                pose = hit.worldTransform
            } else {
                return
            }
            place(model, at: pose, in: view)
        }

        /// ARAnchor made by hand instead of `AnchorEntity(raycastResult:)`: that one hangs the model off the ARPlaneAnchor
        /// (which moves when ARKit merges planes) or, for estimated hits, off a fixed world transform. A free world
        /// anchor keeps the exact tapped point and still gets drift/relocalisation corrections.
        @MainActor private func place(_ model: ModelEntity, at pose: simd_float4x4, in view: ARView) {
            let firstPlacement = anchor == nil
            dropTask?.cancel()
            if let anchor { view.scene.removeAnchor(anchor) }
            if let arAnchor { view.session.remove(anchor: arAnchor) }
            let newARAnchor = ARAnchor(name: "oswi.model", transform: pose)
            view.session.add(anchor: newARAnchor)
            let newAnchor = AnchorEntity(anchor: newARAnchor)
            newAnchor.addChild(model)
            if let sizeGhost { newAnchor.addChild(sizeGhost) }
            view.scene.addAnchor(newAnchor)
            anchor = newAnchor
            arAnchor = newARAnchor
            preview?.anchor?.removeFromParent()
            preview = nil

            // Rest pose sits on the anchor; the drop starts above it, a little smaller.
            let rest = Transform(scale: model.scale, rotation: model.orientation, translation: .zero)
            let reduceMotion = UIAccessibility.isReduceMotionEnabled
            model.transform = reduceMotion ? rest
                : Transform(scale: rest.scale * 0.85, rotation: rest.rotation, translation: [0, PlacementMath.dropHeight(for: hud.extents), 0])
            model.isEnabled = false
            hud.locked = true
            pending = (rest, firstPlacement, Date().addingTimeInterval(0.5))

            if firstPlacement {
                hud.placed = true
                gestures = view.installGestures([.rotation, .translation], for: model)
                for gesture in gestures { gesture.addTarget(self, action: #selector(userGestured(_:))) }
            }
            setStatus(gesturesLearned ? "" : "Pellizca en cualquier parte o usa + / − para escalar")
        }

        /// The anchor is live: show the model, drop it, thud, settle.
        @MainActor private func reveal(_ model: ModelEntity, _ pending: (rest: Transform, firstTime: Bool, deadline: Date)) {
            self.pending = nil
            model.isEnabled = true
            if pending.firstTime {
                playAnimations(model)
                if let sizeGhost { playAnimations(sizeGhost) }
            }
            let haptic = UIImpactFeedbackGenerator(style: .medium)
            haptic.prepare()
            guard !UIAccessibility.isReduceMotionEnabled else {
                haptic.impactOccurred()
                hud.locked = false
                return
            }
            let rest = pending.rest
            model.move(to: rest, relativeTo: model.parent, duration: 0.35, timingFunction: .easeOut)
            dropTask = Task { @MainActor [weak self, weak model] in
                try? await Task.sleep(for: .milliseconds(350))
                guard !Task.isCancelled, let model else { return }
                haptic.impactOccurred()
                // Settle: squash toward the surface (y only, so the scale chip stays quiet), then spring back.
                var squash = rest
                squash.scale.y *= 0.94
                model.move(to: squash, relativeTo: model.parent, duration: 0.07, timingFunction: .easeOut)
                try? await Task.sleep(for: .milliseconds(70))
                guard !Task.isCancelled else { return }
                model.move(to: rest, relativeTo: model.parent, duration: 0.12, timingFunction: .easeInOut)
                try? await Task.sleep(for: .milliseconds(120))
                guard !Task.isCancelled else { return }
                self?.hud.locked = false
            }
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

/// The bundled models of a design's catalog parts.
enum PartModels {
    /// Loads each distinct model once, all at the same time; parts that repeat clone it.
    @MainActor static func load(_ ids: Set<String>) async -> [String: Entity] {
        await withTaskGroup(of: (String, Entity?).self) { group in
            for id in ids {
                group.addTask { @MainActor in
                    guard let url = Bundle.main.url(forResource: id, withExtension: "usdz") else { return (id, nil) }
                    return (id, try? await Entity(contentsOf: url))
                }
            }
            var models: [String: Entity] = [:]
            for await (id, entity) in group {
                models[id] = entity
            }
            return models
        }
    }
}
