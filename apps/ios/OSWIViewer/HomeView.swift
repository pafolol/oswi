import SwiftUI

struct HomeView: View {
    let open: (URL) -> Void
    @State private var scanning = false
    @State private var lens = false
    @State private var components = false
    @State private var demo: Project?
    @State private var wobble = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private let buttonHeight: CGFloat = 78

    var body: some View {
        GeometryReader { geo in
            // The chief shrinks on short phones; below that the screen scrolls.
            let pet = min(270, max(150, geo.size.height - 566))
            ScrollView {
                VStack(spacing: 0) {
                    header
                    stage(pet: pet)
                    buttons
                    Spacer(minLength: 8)
                    footer
                }
                .padding(.horizontal, 16)
                .frame(minHeight: geo.size.height)
            }
            .scrollBounceBehavior(.basedOnSize)
        }
        .background(Color.white.ignoresSafeArea())
        .preferredColorScheme(.light)
        .fullScreenCover(isPresented: $scanning) {
            ScanView { url in
                scanning = false
                open(url)
            }
        }
        .fullScreenCover(isPresented: $lens) { LensView() }
        .fullScreenCover(isPresented: $components) { ComponentsView() }
        .fullScreenCover(item: $demo) { ARProjectView(project: $0) }
    }

    private var header: some View {
        HStack {
            Image("Wordmark")
                .resizable()
                .scaledToFit()
                .frame(height: 34)
                .accessibilityLabel("OSWI")
                .accessibilityAddTraits(.isHeader)
            Spacer()
            Chip(text: "\(PetKind.allCases.count) en tu equipo")
        }
        .padding(.top, 8)
    }

    private func stage(pet: CGFloat) -> some View {
        ZStack(alignment: .topLeading) {
            ZStack {
                Circle().fill(Theme.lavender).frame(width: pet * 1.33, height: pet * 1.33)
                PetView(kind: .chief, happy: true, size: pet, tilt: 4)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .trailing)
            .offset(x: 20, y: 24)

            Bubble(text: "¡Hola! ¿Qué armamos hoy?", size: 26)
                .frame(maxWidth: 250, alignment: .leading)
                .padding(.leading, 8).padding(.top, 10)
                .rotationEffect(.degrees(wobble ? 2 : -2), anchor: .bottomLeading)
                .onAppear {
                    guard !reduceMotion else { return }
                    withAnimation(.easeInOut(duration: 3).repeatForever(autoreverses: true)) { wobble = true }
                }
        }
        .frame(height: pet + 56)
        .padding(.top, 12)
    }

    private var buttons: some View {
        VStack(spacing: 14) {
            toy("Escanear proyecto", Theme.yellow, ink: Theme.ink, pet: .mechanical, size: 96, tilt: -10, x: -6, y: -30) {
                scanning = true
            }
            toy("\(Component.all.count) piezas en 3D", Theme.lilac, ink: Theme.ink, pet: .firmware, happy: true, size: 90, tilt: 8, x: -8, y: -26) {
                components = true
            }
            toy("Lupa mágica", Theme.coral, ink: .white, pet: .electronics, size: 96, tilt: -6, x: -6, y: -30) {
                lens = true
            }
        }
        .padding(.top, 14)
    }

    /// Tall toy button with a mascot peeking over its top-right edge.
    private func toy(_ title: String, _ colors: (Color, Color), ink: Color, pet: PetKind, happy: Bool = false,
                     size: CGFloat, tilt: Double, x: CGFloat, y: CGFloat, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(Theme.rounded(24))
                .lineLimit(1).minimumScaleFactor(0.7)
                .padding(.leading, 24).padding(.trailing, 112)
                .frame(maxWidth: .infinity, minHeight: buttonHeight, alignment: .leading)
                .overlay(alignment: .topTrailing) {
                    PetView(kind: pet, happy: happy, size: size, tilt: tilt).offset(x: x, y: y)
                }
        }
        .buttonStyle(ToyButtonStyle(colors, ink: ink, height: buttonHeight, radius: 26))
    }

    /// Woodworking, metalworking, textile and plastic always appear together, as their own squad.
    private var quartet: some View {
        HStack(alignment: .bottom, spacing: 0) {
            HStack(alignment: .bottom, spacing: -10) {
                PetView(kind: .woodworking, size: 50)
                PetView(kind: .metalworking, size: 50)
                PetView(kind: .textile, size: 50)
                PetView(kind: .plastic, size: 50)
            }
            Text("el cuarteto del taller")
                .font(Theme.rounded(14, .bold))
                .foregroundStyle(Theme.muted)
                .padding(.leading, 10).padding(.bottom, 12)
        }
        .padding(.horizontal, 16).padding(.top, 6)
        .background(Theme.lavender, in: RoundedRectangle(cornerRadius: 24, style: .continuous))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel("El cuarteto del taller: Carpintería, Herrería, Textil y Plástico")
    }

    private var footer: some View {
        VStack(spacing: 0) {
            HStack(alignment: .bottom, spacing: 4) {
                PetView(kind: .quality, happy: true, size: 56)
                PetView(kind: .economist, size: 62)
                Text("y la pandilla te ayuda")
                    .font(Theme.rounded(14, .bold))
                    .foregroundStyle(Theme.muted)
                    .padding(.leading, 8).padding(.bottom, 16)
            }
            quartet
            Button("Abrir demo local") { demo = ProjectLoader.demo }
                .font(Theme.rounded(13, .semibold))
                .foregroundStyle(Theme.muted)
                .frame(minHeight: 44)
        }
    }
}

#Preview("Home") { HomeView { _ in } }
