import SwiftUI

/// One bundled component model, from `components.json` written by scripts/export_usdz.py.
struct Component: Codable, Identifiable, Hashable {
    let id: String
    let name: String
    let category: String
    let batch: String
    let description: String
    /// Real size in millimetres: [width, height, depth].
    var dimensionsMM: [Double]? = nil
    var price: Price? = nil

    struct Price: Codable, Hashable {
        let low: Double
        let high: Double
        let store: String?

        /// "$25 – $30", or a single figure when low == high.
        var label: String {
            func money(_ v: Double) -> String { "$" + v.formatted(.number.precision(.fractionLength(v.rounded() == v ? 0 : 2))) }
            return low == high ? money(low) : "\(money(low)) – \(money(high))"
        }
    }

    enum CodingKeys: String, CodingKey {
        case id, name, category, batch, description, price
        case dimensionsMM = "dimensions_mm"
    }

    static let all: [Component] = Bundle.main.url(forResource: "components", withExtension: "json")
        .flatMap { try? Data(contentsOf: $0) }
        .flatMap { try? JSONDecoder().decode([Component].self, from: $0) } ?? []

    var project: Project {
        Project(id: id, name: name, summary: description, model: "\(id).usdz", scale: 1)
    }

    /// `named:` keeps decoded images in the system cache, so re-rendering a row does not decode the file again.
    var thumbnail: UIImage? { UIImage(named: "\(id).jpg") }

    var size: (width: Double, height: Double, depth: Double)? {
        guard let d = dimensionsMM, d.count == 3 else { return nil }
        return (d[0], d[1], d[2])
    }

    /// "6.9 × 5.3 cm": width × depth, what it takes up on the table.
    func footprint(_ unit: LengthUnit) -> String? {
        size.map { "\(unit.value($0.width)) × \(unit.value($0.depth)) \(unit.rawValue)" }
    }

    var batchLabel: String { Self.label(forBatch: batch) }

    static func label(forBatch batch: String) -> String {
        switch batch {
        case "basic-parts": "Básicos"
        case "boards": "Placas"
        case "motors": "Motores"
        case "power": "Energía"
        case "controls": "Controles"
        case "mechanical": "Mecánica"
        case "screens-lights-sound": "Luz y sonido"
        case _ where batch.hasPrefix("sensors"): "Sensores"
        default: batch.replacingOccurrences(of: "-", with: " ").capitalized
        }
    }
}

/// Browse every component model: search, filter by family, open one to see its measurements.
struct ComponentsView: View {
    @Environment(\.dismiss) private var dismiss
    @AppStorage("lengthUnit") private var unit: LengthUnit = .cm
    @State private var search = ""
    @State private var batch: String?
    @State private var selected: Component?

    private static let batches = Set(Component.all.map(\.batch)).sorted { Component.label(forBatch: $0) < Component.label(forBatch: $1) }
    private let tile = Color(hex: 0xF7F5FF)

    private var matches: [Component] {
        Component.all.filter { item in
            (batch == nil || item.batch == batch)
                && (search.isEmpty || [item.name, item.id, item.category, item.batchLabel].contains { $0.localizedCaseInsensitiveContains(search) })
        }
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                LazyVStack(spacing: 14, pinnedViews: [.sectionHeaders]) {
                    header
                    Section {
                        if matches.isEmpty {
                            ContentUnavailableView.search(text: search)
                                .padding(.top, 24)
                        } else {
                            grid
                        }
                    } header: {
                        VStack(spacing: 10) { searchField; filters }
                            .padding(.vertical, 6)
                            .background(Color.white)
                    }
                }
            }
            .scrollDismissesKeyboard(.interactively)
            .background(Color.white.ignoresSafeArea())
            .toolbar(.hidden, for: .navigationBar)
            .navigationDestination(item: $selected) { ComponentDetailView(component: $0) }
        }
        .preferredColorScheme(.light)
    }

    // MARK: Pieces

    private var header: some View {
        VStack(spacing: 14) {
            HStack {
                CircleButton(systemImage: "chevron.left", label: "Volver") { dismiss() }
                Spacer()
                Chip(text: "\(Component.all.count) piezas")
            }
            HStack(alignment: .bottom) {
                VStack(alignment: .leading, spacing: 10) {
                    Text("Piezas")
                        .font(Theme.rounded(40, .black))
                        .accessibilityAddTraits(.isHeader)
                    Bubble(text: "¿Cuál vemos en tu mesa?", size: 16)
                }
                .padding(.bottom, 8)
                Spacer(minLength: 0)
                PetView(kind: .mechanical, happy: true, size: 124, tilt: 6).padding(.trailing, -8)
            }
        }
        .padding(.horizontal, 16)
        .padding(.top, 4)
    }

    private var searchField: some View {
        HStack(spacing: 10) {
            Image(systemName: "magnifyingglass")
                .font(.system(size: 17, weight: .bold))
                .foregroundStyle(Theme.muted)
                .accessibilityHidden(true)
            TextField("Buscar pieza", text: $search, prompt: Text("Servo, ESP32, sensor…"))
                .font(Theme.rounded(16, .semibold))
                .foregroundStyle(Theme.ink)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .submitLabel(.search)
            if !search.isEmpty {
                Button { search = "" } label: {
                    Image(systemName: "xmark.circle.fill").foregroundStyle(Theme.muted).frame(width: 44, height: 44)
                }
                .accessibilityLabel("Borrar búsqueda")
            }
        }
        .padding(.leading, 14)
        .frame(height: 50)
        .background(Theme.chrome, in: .rect(cornerRadius: 18))
        .padding(.horizontal, 16)
    }

    private var filters: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 8) {
                filter("Todo", active: batch == nil) { batch = nil }
                ForEach(Self.batches, id: \.self) { key in
                    filter(Component.label(forBatch: key), active: batch == key) { batch = key }
                }
            }
        }
        .contentMargins(.horizontal, 16, for: .scrollContent)
    }

    private func filter(_ title: String, active: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(Theme.rounded(15))
                .foregroundStyle(active ? .white : Theme.ink)
                .padding(.horizontal, 16)
                .frame(height: 38)
                .background(active ? Theme.purple : Theme.chrome, in: .capsule)
                .background(active ? Theme.purpleShadow : .clear, in: Capsule().offset(y: 4))
                .frame(height: 44)
                .contentShape(.rect)
        }
        .accessibilityAddTraits(active ? .isSelected : [])
        .animation(.snappy(duration: 0.15), value: active)
    }

    private var grid: some View {
        LazyVGrid(columns: [GridItem(.flexible(), spacing: 14), GridItem(.flexible())], spacing: 14) {
            ForEach(matches) { item in
                Button { selected = item } label: { card(item) }
                    .buttonStyle(CardButtonStyle())
            }
        }
        .padding(.horizontal, 16)
        .padding(.bottom, 24)
    }

    private func card(_ item: Component) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            ZStack {
                tile
                if let image = item.thumbnail {
                    // The renders have a studio backdrop, so the photo fills the tile instead of floating on it.
                    Image(uiImage: image).resizable().scaledToFill()
                } else {
                    Image(systemName: "cpu").font(.system(size: 32)).foregroundStyle(Theme.muted)
                }
            }
            .frame(height: 110)
            .clipShape(.rect(cornerRadius: 16))
            Text(item.name)
                .font(Theme.rounded(16))
                .foregroundStyle(Theme.ink)
                .lineLimit(2)
                .multilineTextAlignment(.leading)
                .padding(.horizontal, 4).padding(.top, 4)
            if let footprint = item.footprint(unit) {
                Text(footprint)
                    .font(Theme.rounded(13, .bold))
                    .foregroundStyle(Theme.muted)
                    .padding(.horizontal, 4)
            }
            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.init(top: 10, leading: 10, bottom: 14, trailing: 10))
        .background(.white, in: .rect(cornerRadius: 24))
        .overlay(RoundedRectangle(cornerRadius: 24).stroke(Theme.lilac.0, lineWidth: 2))
        .background(Theme.lilac.0, in: RoundedRectangle(cornerRadius: 24).offset(y: 6))
        .contentShape(.rect(cornerRadius: 24))
        .accessibilityElement(children: .combine)
    }
}

/// Cards dip slightly when pressed.
private struct CardButtonStyle: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.97 : 1)
            .animation(.snappy(duration: 0.12), value: configuration.isPressed)
    }
}

#Preview("Piezas") { ComponentsView() }
