import SwiftUI
import VisionKit

/// Full-screen QR scanner with a paste-a-link fallback. Calls `open` with the first valid URL.
struct ScanView: View {
    let open: (URL) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var link = ""
    @State private var problem: String?
    @FocusState private var typing: Bool

    private let cameraCard = Color(hex: 0x2B2A33)

    var body: some View {
        VStack(spacing: 16) {
            topBar
            camera
            Spacer(minLength: 0)
            if !typing { helper }
            if let problem {
                Text(problem)
                    .font(Theme.rounded(14, .bold))
                    .foregroundStyle(Color(hex: 0xB4232F))
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(.horizontal, 4)
            }
            linkRow
        }
        .padding(.horizontal, 16)
        .padding(.bottom, 8)
        .background(Color.white.ignoresSafeArea())
        .preferredColorScheme(.light)
        .animation(.snappy(duration: 0.2), value: typing)
        .onChange(of: link) { problem = nil }
        .onChange(of: problem) { _, text in
            if let text { AccessibilityNotification.Announcement(text).post() }
        }
    }

    private var topBar: some View {
        ZStack {
            Text("Escanear").font(Theme.rounded(17)).accessibilityAddTraits(.isHeader)
            HStack { CircleButton(systemImage: "chevron.left", label: "Volver") { dismiss() }; Spacer() }
        }
    }

    private var camera: some View {
        ZStack {
            if DataScannerViewController.isSupported {
                QRScannerView(found: open)
            } else {
                VStack(spacing: 6) {
                    Image(systemName: "camera.metering.unknown").font(.system(size: 40))
                    Text("Este iPhone no puede escanear QR.").font(Theme.rounded(16))
                    Text("Pega el link del proyecto abajo.").font(Theme.rounded(15, .semibold)).opacity(0.8)
                }
                .multilineTextAlignment(.center)
                .foregroundStyle(.white)
                .padding(24)
            }
            Brackets()
                .stroke(Theme.yellow.0, style: StrokeStyle(lineWidth: 6, lineCap: .round))
                .frame(width: 220, height: 220)
                .offset(y: -20)
                .accessibilityHidden(true)
            if DataScannerViewController.isSupported {
                Text("Buscando un QR de OSWI…")
                    .font(Theme.rounded(15, .bold))
                    .foregroundStyle(.white)
                    .padding(.horizontal, 14).padding(.vertical, 7)
                    .background(.black.opacity(0.45), in: .capsule)
                    .frame(maxHeight: .infinity, alignment: .bottom)
                    .padding(.bottom, 22)
            }
        }
        .frame(maxWidth: .infinity, minHeight: 160, maxHeight: 440)
        .background(cameraCard)
        .clipShape(.rect(cornerRadius: 34))
    }

    private var helper: some View {
        HStack(alignment: .bottom, spacing: 6) {
            PetView(kind: .chief, size: 108, tilt: -4)
            Bubble(text: "Apunta al QR del proyecto y lo traigo a tu mesa")
                .frame(maxWidth: 220, alignment: .leading)
                .padding(.bottom, 52)
            Spacer(minLength: 0)
        }
        .transition(.opacity)
    }

    private var linkRow: some View {
        HStack(alignment: .top, spacing: 10) {
            TextField("Link del proyecto", text: $link, prompt: Text("o pega un link"))
                .font(Theme.rounded(16, .semibold))
                .foregroundStyle(Theme.ink)
                .keyboardType(.URL)
                .textContentType(.URL)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .submitLabel(.go)
                .focused($typing)
                .onSubmit(submit)
                .padding(.horizontal, 14)
                .frame(height: 54)
                .background(Theme.chrome, in: .rect(cornerRadius: 18))
            Button(action: submit) { Text("Abrir").font(Theme.rounded(17)) }
                .buttonStyle(ToyButtonStyle((Theme.purple, Theme.purpleShadow), ink: .white, height: 54, radius: 18))
                .frame(width: 96)
                .disabled(link.trimmingCharacters(in: .whitespaces).isEmpty)
        }
    }

    private func submit() {
        let text = link.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return }
        // Same schemes ProjectLoader.jsonURL understands; it does the real validation.
        guard let url = URL(string: text), ["http", "https", "oswi"].contains(url.scheme?.lowercased()) else {
            problem = "Ese link no parece de un proyecto OSWI. Debe empezar con https://"
            return
        }
        typing = false
        open(url)
    }
}

/// Four corner brackets drawn in the corners of the rect they are stroked in.
private struct Brackets: Shape {
    var arm: CGFloat = 44
    var radius: CGFloat = 18

    func path(in r: CGRect) -> Path {
        var path = Path()
        for (x, y, sx, sy) in [(r.minX, r.minY, 1.0, 1.0), (r.maxX, r.minY, -1, 1), (r.minX, r.maxY, 1, -1), (r.maxX, r.maxY, -1, -1)] {
            path.move(to: CGPoint(x: x, y: y + sy * arm))
            path.addLine(to: CGPoint(x: x, y: y + sy * radius))
            path.addQuadCurve(to: CGPoint(x: x + sx * radius, y: y), control: CGPoint(x: x, y: y))
            path.addLine(to: CGPoint(x: x + sx * arm, y: y))
        }
        return path
    }
}

/// VisionKit's scanner; stops at the first QR that holds a URL.
struct QRScannerView: UIViewControllerRepresentable {
    let found: (URL) -> Void

    func makeUIViewController(context: Context) -> DataScannerViewController {
        let vc = DataScannerViewController(
            recognizedDataTypes: [.barcode(symbologies: [.qr])],
            isHighlightingEnabled: true
        )
        vc.delegate = context.coordinator
        try? vc.startScanning()
        return vc
    }

    func updateUIViewController(_ vc: DataScannerViewController, context: Context) {}

    func makeCoordinator() -> Coordinator { Coordinator(found: found) }

    final class Coordinator: NSObject, DataScannerViewControllerDelegate {
        let found: (URL) -> Void
        private var done = false
        init(found: @escaping (URL) -> Void) { self.found = found }

        func dataScanner(_ scanner: DataScannerViewController, didAdd items: [RecognizedItem], allItems: [RecognizedItem]) {
            guard !done else { return }
            for case .barcode(let code) in items {
                if let text = code.payloadStringValue, let url = URL(string: text) {
                    done = true
                    scanner.stopScanning()
                    found(url)
                    return
                }
            }
        }
    }
}

#Preview("Scan") { ScanView { _ in } }
