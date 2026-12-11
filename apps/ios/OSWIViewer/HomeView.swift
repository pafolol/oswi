import SwiftUI
import VisionKit

struct HomeView: View {
    let open: (URL) -> Void
    @State private var scanning = false
    @State private var lens = false
    @State private var components = false
    @State private var demo: Project?

    var body: some View {
        NavigationStack {
            VStack(spacing: 16) {
                Spacer()
                Image(systemName: "cube.transparent")
                    .font(.system(size: 72, weight: .thin))
                    .foregroundStyle(.tint)
                Text("OSWI").font(.largeTitle.bold())
                Text("Escanea el QR de un proyecto para verlo en tu mesa.")
                    .multilineTextAlignment(.center)
                    .foregroundStyle(.secondary)
                Spacer()
                Button { scanning = true } label: {
                    Label("Escanear QR", systemImage: "qrcode.viewfinder").frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .disabled(!DataScannerViewController.isSupported)

                Button { components = true } label: {
                    Label("Componentes en 3D", systemImage: "cube").frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered)

                Button { lens = true } label: {
                    Label("Lupa de componentes", systemImage: "sparkle.magnifyingglass").frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered)

                Button("Abrir demo local") { demo = ProjectLoader.demo }
                    .font(.footnote)
            }
            .controlSize(.large)
            .padding(24)
            .sheet(isPresented: $scanning) {
                QRScannerView { url in
                    scanning = false
                    open(url)
                }
                .ignoresSafeArea()
            }
            .fullScreenCover(isPresented: $lens) { LensView() }
            .sheet(isPresented: $components) { ComponentsView() }
            .fullScreenCover(item: $demo) { ARProjectView(project: $0) }
        }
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
