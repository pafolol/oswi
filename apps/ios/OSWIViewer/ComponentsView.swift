import SwiftUI

/// One bundled component model, from `components.json` written by scripts/export_usdz.py.
struct Component: Codable, Identifiable, Hashable {
    let id: String
    let name: String
    let category: String
    let batch: String
    let description: String

    static let all: [Component] = Bundle.main.url(forResource: "components", withExtension: "json")
        .flatMap { try? Data(contentsOf: $0) }
        .flatMap { try? JSONDecoder().decode([Component].self, from: $0) } ?? []

    var project: Project {
        Project(id: id, name: name, summary: description, model: "\(id).usdz", scale: 1)
    }

    var thumbnail: UIImage? {
        Bundle.main.path(forResource: id, ofType: "jpg").flatMap(UIImage.init(contentsOfFile:))
    }
}

/// Browse every component model and open one in AR at real size.
struct ComponentsView: View {
    @Environment(\.dismiss) private var dismiss
    @State private var search = ""
    @State private var opened: Project?

    private var groups: [(String, [Component])] {
        let matches = Component.all.filter {
            search.isEmpty || $0.name.localizedCaseInsensitiveContains(search) || $0.id.contains(search.lowercased())
        }
        return Dictionary(grouping: matches, by: \.batch).sorted { $0.key < $1.key }
    }

    var body: some View {
        NavigationStack {
            List(groups, id: \.0) { batch, items in
                Section(batch.replacingOccurrences(of: "-", with: " ").capitalized) {
                    ForEach(items) { item in
                        Button { opened = item.project } label: { row(item) }
                            .buttonStyle(.plain)
                    }
                }
            }
            .overlay {
                if groups.isEmpty { ContentUnavailableView.search(text: search) }
            }
            .searchable(text: $search, prompt: "Buscar componente")
            .navigationTitle("Componentes")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cerrar") { dismiss() } }
            }
            .fullScreenCover(item: $opened) { ARProjectView(project: $0) }
        }
    }

    private func row(_ item: Component) -> some View {
        HStack(spacing: 12) {
            Group {
                if let image = item.thumbnail {
                    Image(uiImage: image).resizable().scaledToFill()
                } else {
                    Image(systemName: "cpu").foregroundStyle(.secondary)
                }
            }
            .frame(width: 56, height: 56)
            .background(.quaternary)
            .clipShape(.rect(cornerRadius: 10))
            VStack(alignment: .leading, spacing: 2) {
                Text(item.name).font(.body.weight(.medium))
                Text(item.description).font(.caption).foregroundStyle(.secondary).lineLimit(2)
            }
        }
        .contentShape(.rect)
    }
}
