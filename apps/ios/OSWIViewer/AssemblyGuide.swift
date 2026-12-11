import SwiftUI

/// One step of the "Armar" guide in a shared design: which parts go in place now, and how.
struct GuideStep: Codable, Hashable {
    let title: String
    let details: String
    /// Ids of `graph.parts` put in place in this step.
    let parts: [String]

    init(title: String, details: String = "", parts: [String] = []) {
        self.title = title
        self.details = details
        self.parts = parts
    }

    enum CodingKeys: String, CodingKey { case title, details, parts }

    /// Only `title` is required: a step without text or parts is still a step.
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        title = try c.decode(String.self, forKey: .title)
        details = try c.decodeIfPresent(String.self, forKey: .details) ?? ""
        parts = try c.decodeIfPresent([String].self, forKey: .parts) ?? []
    }
}

/// What the AR view shows for each part at a given step; no RealityKit in here so it can be unit-tested.
/// `step` runs 0..<guide.count; `guide.count` itself is the finished state ("¡Listo!").
enum GuideProgress {
    enum PartState: Equatable {
        /// Put in place in an earlier step.
        case done
        /// Put in place in this step.
        case current
        /// Put in place in a later step.
        case later
        /// In no step (the user's own items, context): always shown as is.
        case always
    }

    /// A part listed in several steps counts from the first one.
    static func state(of partID: String, at step: Int, in guide: [GuideStep]) -> PartState {
        guard let placedAt = guide.firstIndex(where: { $0.parts.contains(partID) }) else { return .always }
        if placedAt < step { return .done }
        return placedAt == step ? .current : .later
    }

    struct Look: Equatable {
        var visible: Bool
        /// 1 = opaque. For `highlighted` parts this is the peak of the pulse.
        var opacity: Float
        var highlighted: Bool
    }

    /// Whole model while comparing with the real build: see-through, so the real one shows behind it.
    static let compareOpacity: Float = 0.35
    /// The current step's parts stay clearly visible while comparing.
    static let currentCompareOpacity: Float = 0.85

    static func look(_ state: PartState, compare: Bool) -> Look {
        switch state {
        case .later: Look(visible: false, opacity: 1, highlighted: false)
        case .current: Look(visible: true, opacity: compare ? currentCompareOpacity : 1, highlighted: true)
        case .done, .always: Look(visible: true, opacity: compare ? compareOpacity : 1, highlighted: false)
        }
    }

    /// 0.7...1, slow and smooth; multiplied into a highlighted part's opacity.
    static func pulse(at seconds: TimeInterval) -> Float {
        0.85 + 0.15 * Float(sin(seconds * 2 * .pi / 1.6))
    }

    static func isFinished(step: Int, in guide: [GuideStep]) -> Bool { step >= guide.count }

    /// "Paso 2 de 5" (1-based for people).
    static func heading(step: Int, count: Int) -> String { "Paso \(step + 1) de \(count)" }
}

// MARK: - Panel

/// Bottom card of "Armar": which step you're on, what to do, and the controls. Plain values so previews can show every state.
struct GuidePanel: View {
    let guide: [GuideStep]
    let step: Int
    let compare: Bool
    let previous: () -> Void
    let next: () -> Void
    let toggleCompare: () -> Void
    let rotate: () -> Void
    let exit: () -> Void
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var detailsHeight: CGFloat = 0
    private static let detailsMaxHeight: CGFloat = 96

    private var finished: Bool { GuideProgress.isFinished(step: step, in: guide) }
    private var isLast: Bool { step == guide.count - 1 }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            header
            if guide.indices.contains(step) {
                stepText(guide[step])
            } else {
                doneText
            }
            Toggle(isOn: Binding(get: { compare }, set: { _ in toggleCompare() })) {
                Label("Comparar con mi armado", systemImage: "square.on.square.dashed")
                    .font(Theme.rounded(15))
                    .foregroundStyle(Theme.ink)
            }
            .tint(Theme.purple)
            .padding(.horizontal, 14).frame(minHeight: 48)
            .background(Theme.lavender, in: .rect(cornerRadius: 16))
            .accessibilityHint("Hace el modelo transparente para ponerlo encima de lo que armaste")
            buttons
        }
        .padding(16)
        .background(.white, in: .rect(cornerRadius: 28))
        .shadow(color: .black.opacity(0.27), radius: 20, y: -6)
        .animation(reduceMotion ? nil : .snappy, value: step)
    }

    private var header: some View {
        HStack(spacing: 8) {
            if finished {
                Chip(text: "¡Listo!", ink: Color(hex: 0x0F6B4F), background: Color(hex: 0xD8F5EA))
            } else {
                Chip(text: GuideProgress.heading(step: step, count: guide.count), ink: Theme.purple, background: Theme.lavender)
                    .accessibilityHidden(true) // the title below carries "Paso N de M: …" for VoiceOver
            }
            Spacer(minLength: 0)
            CircleButton(systemImage: "rotate.3d", label: "Girar", action: rotate)
            CircleButton(systemImage: "xmark", label: "Salir de Armar", action: exit)
        }
    }

    private func stepText(_ current: GuideStep) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(current.title)
                .font(Theme.rounded(24))
                .foregroundStyle(Theme.ink)
                .lineLimit(3).minimumScaleFactor(0.8)
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityAddTraits(.isHeader)
                .accessibilityLabel("\(GuideProgress.heading(step: step, count: guide.count)): \(current.title)")
            if !current.details.isEmpty {
                // Short text sits as is; long text scrolls instead of eating the camera view.
                ScrollView {
                    details(current.details)
                        .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { detailsHeight = $0 }
                }
                .scrollBounceBehavior(.basedOnSize)
                .frame(height: min(detailsHeight, Self.detailsMaxHeight))
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func details(_ text: String) -> some View {
        Text(text)
            .font(Theme.rounded(16, .bold))
            .foregroundStyle(Theme.muted)
            .frame(maxWidth: .infinity, alignment: .leading)
            .fixedSize(horizontal: false, vertical: true)
    }

    private var doneText: some View {
        HStack(alignment: .center, spacing: 6) {
            PetView(kind: .mechanical, happy: true, size: 72)
            Bubble(text: "Tu proyecto quedó armado. Compáralo con el diseño.", size: 16, tail: .bottomLeading)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }

    private var buttons: some View {
        HStack(spacing: 10) {
            Button("Anterior", action: previous)
                .buttonStyle(ToyButtonStyle(Theme.lilac, height: 56))
                .disabled(step == 0)
            if finished {
                Button("Salir", action: exit)
                    .buttonStyle(ToyButtonStyle(Theme.mint, ink: .white, height: 56))
            } else {
                Button(isLast ? "Terminar" : "Siguiente", action: next)
                    .buttonStyle(ToyButtonStyle(isLast ? Theme.mint : (Theme.purple, Theme.purpleShadow), ink: .white, height: 56))
            }
        }
    }
}

private let sampleGuide = [
    GuideStep(title: "Pega los motores al chasis", details: "Alinea los ejes con los huecos laterales y fíjalos con dos tornillos cada uno.", parts: ["p1", "p2"]),
    GuideStep(title: "Monta la placa", details: String(repeating: "Colócala sobre los separadores y atornilla las cuatro esquinas sin apretar de más. ", count: 6), parts: ["p3"]),
    GuideStep(title: "Conecta la batería", parts: ["p4"]),
]

#Preview("Armar: paso") {
    ZStack(alignment: .bottom) {
        Color.brown
        GuidePanel(guide: sampleGuide, step: 0, compare: false, previous: {}, next: {}, toggleCompare: {}, rotate: {}, exit: {}).padding(16)
    }
}

#Preview("Armar: texto largo, comparando") {
    ZStack(alignment: .bottom) {
        Color.brown
        GuidePanel(guide: sampleGuide, step: 1, compare: true, previous: {}, next: {}, toggleCompare: {}, rotate: {}, exit: {}).padding(16)
    }
}

#Preview("Armar: último paso") {
    ZStack(alignment: .bottom) {
        Color.brown
        GuidePanel(guide: sampleGuide, step: 2, compare: false, previous: {}, next: {}, toggleCompare: {}, rotate: {}, exit: {}).padding(16)
    }
}

#Preview("Armar: listo") {
    ZStack(alignment: .bottom) {
        Color.brown
        GuidePanel(guide: sampleGuide, step: 3, compare: false, previous: {}, next: {}, toggleCompare: {}, rotate: {}, exit: {}).padding(16)
    }
}
