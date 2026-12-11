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

    var body: some View {
        ZStack {
            ARProjectContainer(project: project, status: $status, skipped: $skipped).ignoresSafeArea()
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
                Text(status)
                    .font(.footnote)
                    .padding(.horizontal, 14).padding(.vertical, 8)
                    .background(.ultraThinMaterial, in: .capsule)
            }
            .padding()
        }
    }
}

private struct ARProjectContainer: UIViewRepresentable {
    let project: Project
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
        context.coordinator.loadModel()
        return view
    }

    func updateUIView(_ view: ARView, context: Context) {}

    static func dismantleUIView(_ view: ARView, coordinator: Coordinator) { view.session.pause() }

    func makeCoordinator() -> Coordinator { Coordinator(project: project, status: $status, skipped: $skipped) }

    final class Coordinator: NSObject {
        let project: Project
        let status: Binding<String>
        let skipped: Binding<Int>
        weak var view: ARView?
        private var model: ModelEntity?
        private var anchor: AnchorEntity?

        init(project: Project, status: Binding<String>, skipped: Binding<Int>) {
            self.project = project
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
                    model = Self.wrapForGestures(entity)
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

        @objc func tap(_ gesture: UITapGestureRecognizer) {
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
