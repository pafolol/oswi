import SwiftUI

/// "Ficha": one component with its picture, real measurements (cm / in) and price.
struct ComponentDetailView: View {
    let component: Component
    @Environment(\.dismiss) private var dismiss
    @AppStorage("lengthUnit") private var unit: LengthUnit = .cm
    @State private var inAR = false

    private let stageHeight: CGFloat = 300
    private let thumbWidth: CGFloat = 240

    var body: some View {
        ScrollView {
            VStack(spacing: 16) {
                stage
                VStack(alignment: .leading, spacing: 18) {
                    titleBlock
                    if let size = component.size { measurements(size) }
                    if let price = component.price { priceRow(price) }
                }
                .padding(.horizontal, 20)
            }
            .padding(.horizontal, 12)
            .padding(.top, 4)
            .padding(.bottom, 12)
        }
        .background(Color.white.ignoresSafeArea())
        .safeAreaInset(edge: .bottom) {
            Button { inAR = true } label: { Text("Ver en mi mesa") }
                .buttonStyle(ToyButtonStyle(Theme.yellow))
                .padding(.horizontal, 16)
                .padding(.top, 6)
                .background(Color.white.opacity(0.95))
        }
        .toolbar(.hidden, for: .navigationBar)
        .fullScreenCover(isPresented: $inAR) { ARProjectView(project: component.project) }
        .preferredColorScheme(.light)
    }

    // MARK: Stage

    private var stage: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 34).fill(Theme.lavender)

            VStack(spacing: 18) {
                Group {
                    if let image = component.thumbnail {
                        // The renders have a studio backdrop, so show them as a photo card.
                        Image(uiImage: image).resizable().scaledToFill()
                    } else {
                        Image(systemName: "cpu").font(.system(size: 64)).foregroundStyle(Theme.muted)
                    }
                }
                .frame(width: thumbWidth, height: thumbWidth / 1.6)
                .background(Color.white)
                .clipShape(.rect(cornerRadius: 24))
                .accessibilityLabel(component.name)
                if let size = component.size {
                    DimensionLine(label: unit.label(size.width))
                        .frame(width: thumbWidth)
                        .accessibilityHidden(true)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomLeading)
            .padding(.leading, 30).padding(.bottom, 22)

            VStack(alignment: .trailing, spacing: 0) {
                Bubble(text: "¡Mira qué pieza!", size: 15, tail: .bottomTrailing)
                    .frame(maxWidth: 150, alignment: .trailing)
                PetView(kind: .electronics, happy: true, size: 92, tilt: -8)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topTrailing)
            .padding(.top, 14).padding(.trailing, 6)

            CircleButton(systemImage: "chevron.left", label: "Volver", background: .white) { dismiss() }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                .padding(12)
        }
        .frame(height: stageHeight)
    }

    // MARK: Info

    private var titleBlock: some View {
        VStack(alignment: .leading, spacing: 8) {
            Chip(text: component.batchLabel, ink: Color(hex: 0xB4232F), background: Theme.blush, radius: 10)
            Text(component.name)
                .font(Theme.rounded(32, .black))
                .accessibilityAddTraits(.isHeader)
            Text(component.description)
                .font(Theme.rounded(16, .medium))
                .foregroundStyle(Theme.muted)
        }
    }

    private func measurements(_ size: (width: Double, height: Double, depth: Double)) -> some View {
        VStack(spacing: 14) {
            HStack {
                Text("Medidas").font(Theme.rounded(19, .bold)).accessibilityAddTraits(.isHeader)
                Spacer()
                UnitToggle(unit: $unit)
            }
            HStack(spacing: 10) {
                tile("Ancho", size.width, Theme.butter)
                tile("Fondo", size.depth, Theme.lilac.0)
                tile("Alto", size.height, Theme.blush)
            }
        }
    }

    private func tile(_ title: String, _ mm: Double, _ color: Color) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(title).font(Theme.rounded(13, .bold)).foregroundStyle(Theme.muted)
            Text(unit.value(mm))
                .font(Theme.rounded(26, .black))
                .monospacedDigit()
                .lineLimit(1).minimumScaleFactor(0.6)
            Text(unit.name).font(Theme.rounded(12, .bold)).foregroundStyle(Theme.muted)
                .lineLimit(1).minimumScaleFactor(0.8)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(12)
        .background(color, in: .rect(cornerRadius: 20))
        .accessibilityElement(children: .combine)
    }

    private func priceRow(_ price: Component.Price) -> some View {
        HStack(spacing: 10) {
            PetView(kind: .economist, size: 54)
            VStack(alignment: .leading, spacing: 0) {
                Text(price.label).font(Theme.rounded(19, .black))
                Text(price.store ?? "Precio de referencia")
                    .font(Theme.rounded(13, .bold))
                    .foregroundStyle(Theme.muted)
            }
            Spacer(minLength: 0)
        }
        .accessibilityElement(children: .combine)
    }
}

/// Purple measuring line with end ticks and the value in a pill.
private struct DimensionLine: View {
    let label: String

    var body: some View {
        ZStack {
            Rectangle().fill(Theme.purple).frame(height: 2)
            HStack {
                Rectangle().fill(Theme.purple).frame(width: 2, height: 16)
                Spacer()
                Rectangle().fill(Theme.purple).frame(width: 2, height: 16)
            }
            Text(label)
                .font(Theme.rounded(13))
                .monospacedDigit()
                .foregroundStyle(.white)
                .padding(.horizontal, 10).padding(.vertical, 4)
                .background(Theme.purple, in: .rect(cornerRadius: 12))
        }
        .frame(height: 24)
    }
}

#Preview("Ficha") {
    ComponentDetailView(component: Component.all.first { $0.id == "arduino-uno-r3" } ?? Component.all[0])
}

#Preview("Ficha – sin medidas ni precio") {
    ComponentDetailView(component: Component(id: "arduino-uno-r3", name: "Arduino Uno R3 with a very long product name that wraps",
                                             category: "microcontroller", batch: "boards",
                                             description: "Microcontroller board."))
}
