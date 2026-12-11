import ARKit
import RealityKit
import SwiftUI

/// Tap a surface to place the project; pinch, rotate and drag it; baked animations loop.
struct ARProjectView: View {
    let project: Project
    @Environment(\.dismiss) private var dismiss
    @State private var status = "Mueve el teléfono y toca una superficie"
    /// Parts of a shared design with no bundled model.
    @State private var skipped = 0
    /// Real size and current pinch factor of the placed model; nil until placed.
    @State private var size: SizeInfo?
    @State private var resets = 0

    var body: some View {
        ZStack {
            ARProjectContainer(project: project, status: $status, skipped: $skipped, size: $size, resets: resets).ignoresSafeArea()
            VStack {
                HStack(alignment: .top) {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(project.name).font(.headline)
                        if let summary = project.summary {
                            Text(summary).font(.caption).foregroundStyle(.secondary).lineLimit(2)
                        }
                        if skipped > 0 {
                            Text(skipped == 1 ? "1 pieza no se pudo mostrar" : "\(skipped) piezas no se pudieron mostrar").font(.caption).foregroundStyle(.orange)
                        }
                    }
                    Spacer()
                    Button { dismiss() } label: { Image(systemName: "xmark") }
                        .buttonStyle(.bordered)
                        .accessibilityLabel("Cerrar")
                }
                .padding(12)
                .background(.ultraThinMaterial, in: .rect(cornerRadius: 16))
                Spacer()
                if let size {
                    HStack(spacing: 8) {
                        Text(size.label).font(.footnote.monospacedDigit())
                        if !size.isReal {
                            Button("Tamaño real") { resets += 1 }
                                .font(.footnote.weight(.semibold))
                                .buttonStyle(.borderedProminent)
                                .controlSize(.small)
                        }
                    }
                    .padding(.horizontal, 14).padding(.vertical, 8)
                    .background(.ultraThinMaterial, in: .capsule)
                    .animation(.default, value: size.isReal)
                }
                Text(status)
                    .font(.footnote)
                    .padding(.horizontal, 14).padding(.vertical, 8)
                    .background(.ultraThinMaterial, in: .capsule)
            }
            .padding()
        }
    }
}

/// Metres of the model at 1:1 and how much the pinch has scaled it.
struct SizeInfo: Equatable {
    let real: SIMD3<Float>
    var factor: Float = 1

    /// Within 5% of 1:1 counts as real size.
    var isReal: Bool { abs(factor - 1) < 0.05 }

    /// "Real 6.9 × 5.3 × 1.2 cm · ×2.4 → 16.6 × 12.7 × 2.9 cm" (length × width × height).
    var label: String {
        func cm(_ v: SIMD3<Float>) -> String {
            [v.x, v.z, v.y].map { String(format: "%.1f", $0 * 100) }.joined(separator: " × ") + " cm"
        }
        let base = "Real \(cm(real))"
        return isReal ? base : base + " · ×\(String(format: "%.1f", factor)) → \(cm(real * factor))"
    }

    /// Where the 1:1 ghost goes (along the model's x) so its left edge sits 2 cm past the scaled model's right edge.
    /// The pinch scales around the holder origin, which for shared designs isn't the content's centre.
    static func ghostOffset(minX: Float, maxX: Float, factor: Float) -> Float {
        factor * maxX - minX + 0.02
    }
}

private struct ARProjectContainer: UIViewRepresentable {
    let project: Project
    @Binding var status: String
    @Binding var skipped: Int
    @Binding var size: SizeInfo?
    let resets: Int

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
        context.coordinator.loadModel()
        return view
    }

    func updateUIView(_ view: ARView, context: Context) { context.coordinator.resetIfNeeded(resets) }

    static func dismantleUIView(_ view: ARView, coordinator: Coordinator) { view.session.pause() }

    func makeCoordinator() -> Coordinator { Coordinator(project: project, status: $status, skipped: $skipped, size: $size) }

    final class Coordinator: NSObject {
        let project: Project
        let status: Binding<String>
        let skipped: Binding<Int>
        let size: Binding<SizeInfo?>
        weak var view: ARView?
        private var model: ModelEntity?
        /// Translucent 1:1 copy that stays beside the model while it's scaled.
        private var ghost: Entity?
        private var realSize: SIMD3<Float> = .zero
        /// The model's x extent in holder space at 1:1, for placing the ghost.
        private var spanX: (min: Float, max: Float) = (0, 0)
        private var anchor: AnchorEntity?
        /// A surface tapped while the model was still loading; it goes there once ready.
        private var pending: simd_float4x4?
        private var resets = 0

        init(project: Project, status: Binding<String>, skipped: Binding<Int>, size: Binding<SizeInfo?>) {
            self.project = project
            self.status = status
            self.skipped = skipped
            self.size = size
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
                    let (holder, bounds) = Self.wrapForGestures(entity)
                    realSize = bounds.extents
                    spanX = (bounds.min.x, bounds.max.x)
                    ghost = Self.ghost(of: entity)
                    model = holder
                    if let pending {
                        place(at: pending)
                    } else {
                        status.wrappedValue = "Toca una superficie para colocarlo"
                    }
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

        /// Smallest footprint the gestures can grab: a 1 cm resistor is otherwise nearly impossible to pinch.
        private static let minTouchSide: Float = 0.08

        /// Gestures need a HasCollision entity, so the model goes inside one sized to its bounds
        /// (padded up to `minTouchSide`). Returns the holder and the model's 1:1 bounds in holder space.
        private static func wrapForGestures(_ entity: Entity) -> (ModelEntity, BoundingBox) {
            let holder = ModelEntity()
            holder.addChild(entity)
            let bounds = entity.visualBounds(relativeTo: holder)
            // Sit the model on the surface instead of sinking half into it.
            entity.position.y -= bounds.min.y
            let touch = SIMD3(max(bounds.extents.x, minTouchSide), max(bounds.extents.y, 0.02), max(bounds.extents.z, minTouchSide))
            holder.collision = CollisionComponent(shapes: [
                ShapeResource.generateBox(size: touch).offsetBy(translation: [bounds.center.x, touch.y / 2, bounds.center.z])
            ])
            return (holder, holder.visualBounds(relativeTo: holder))
        }

        /// Same model, translucent, no collision (so taps and gestures go to the real one).
        private static func ghost(of entity: Entity) -> Entity {
            let copy = entity.clone(recursive: true)
            let ghost = Entity()
            ghost.addChild(copy)
            ghost.components.set(OpacityComponent(opacity: 0.35))
            ghost.isEnabled = false
            return ghost
        }

        @objc func tap(_ gesture: UITapGestureRecognizer) {
            guard let view else { return }
            let point = gesture.location(in: view)
            // Taps on the placed model are for gestures, not re-placing.
            if anchor != nil, view.entity(at: point) != nil { return }
            guard let hit = view.raycast(from: point, allowing: .estimatedPlane, alignment: .horizontal).first else { return }
            guard model != nil else {
                pending = hit.worldTransform
                status.wrappedValue = "Cargando… aparecerá donde tocaste"
                return
            }
            place(at: hit.worldTransform)
        }

        private func place(at transform: simd_float4x4) {
            guard let view, let model else { return }
            pending = nil
            let firstPlacement = anchor == nil
            anchor?.removeFromParent()
            let newAnchor = AnchorEntity(world: transform)
            newAnchor.addChild(model)
            if let ghost { newAnchor.addChild(ghost) }
            view.scene.addAnchor(newAnchor)
            anchor = newAnchor
            if firstPlacement {
                for recognizer in view.installGestures([.rotation, .scale, .translation], for: model) {
                    recognizer.addTarget(self, action: #selector(gestureChanged))
                }
                playAnimations(model)
                if let ghost { playAnimations(ghost) }
            }
            status.wrappedValue = "Pellizca para escalar · gira con dos dedos"
            refreshSize()
        }

        @objc private func gestureChanged() { refreshSize() }

        /// Updates the size chip and keeps the 1:1 ghost just beside the model, on its right, while scaled.
        private func refreshSize() {
            guard let model else { return }
            let info = SizeInfo(real: realSize, factor: model.scale.x)
            // Skip SwiftUI updates for sub-1% pinch jitter.
            if let current = size.wrappedValue, abs(current.factor - info.factor) < 0.01 {} else { size.wrappedValue = info }
            guard let ghost else { return }
            ghost.isEnabled = !info.isReal
            ghost.orientation = model.orientation
            let offset = SizeInfo.ghostOffset(minX: spanX.min, maxX: spanX.max, factor: info.factor)
            ghost.position = model.position + model.orientation.act([offset, 0, 0])
        }

        func resetIfNeeded(_ requested: Int) {
            guard requested != resets else { return }
            resets = requested
            model?.scale = .one
            // Called from updateUIView: writing the SwiftUI binding there would modify state mid-update.
            DispatchQueue.main.async { self.refreshSize() }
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
