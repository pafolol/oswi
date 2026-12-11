import SwiftUI

@main
struct OSWIViewerApp: App {
    @State private var opened: Project?
    @State private var error: String?

    var body: some Scene {
        WindowGroup {
            HomeView(open: open)
                .fullScreenCover(item: $opened) { ARProjectView(project: $0) }
                .alert("No se pudo abrir", isPresented: .constant(error != nil)) {
                    Button("OK") { error = nil }
                } message: { Text(error ?? "") }
                .onOpenURL(perform: open)
        }
    }

    private func open(_ url: URL) {
        guard let json = ProjectLoader.jsonURL(from: url) else {
            error = "El código no es un proyecto de OSWI."
            return
        }
        Task {
            do { opened = try await ProjectLoader.load(json) }
            catch { self.error = error.localizedDescription }
        }
    }
}
