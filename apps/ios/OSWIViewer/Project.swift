import Foundation

/// A project as published by the site: `https://<site>/p/<id>.json`.
struct Project: Codable, Identifiable, Hashable {
    let id: String
    let name: String
    var summary: String?
    /// USDZ file, absolute or relative to the JSON URL. Baked animations (moving, shooting) play in a loop.
    var model: String?
    /// Multiplier on the model's authored size (meters).
    var scale: Float?

    /// Set after loading, used to resolve a relative `model`.
    var sourceURL: URL?

    var modelURL: URL? {
        guard let model else { return nil }
        if let absolute = URL(string: model), absolute.scheme != nil { return absolute }
        if let sourceURL { return URL(string: model, relativeTo: sourceURL)?.absoluteURL }
        return Bundle.main.url(forResource: model, withExtension: nil)
    }
}

enum ProjectLoader {
    /// Accepts what a QR or link can carry:
    /// `oswi://open?url=https://site/p/rover`, `https://site/p/rover` or `https://site/p/rover.json`.
    static func jsonURL(from raw: URL) -> URL? {
        var url = raw
        if raw.scheme == "oswi" {
            guard let inner = URLComponents(url: raw, resolvingAgainstBaseURL: false)?
                .queryItems?.first(where: { $0.name == "url" })?.value,
                  let innerURL = URL(string: inner) else { return nil }
            url = innerURL
        }
        guard url.scheme == "https" || url.scheme == "http" else { return nil }
        if url.pathExtension == "json" { return url }
        // `/p/rover/` must become `/p/rover.json`, not `/p/rover/.json`.
        return url.deletingLastPathComponent().appendingPathComponent(url.lastPathComponent + ".json")
    }

    private static func checked(_ response: URLResponse) throws {
        if let http = response as? HTTPURLResponse, !(200..<300).contains(http.statusCode) {
            throw URLError(.badServerResponse, userInfo: [NSLocalizedDescriptionKey: "El servidor respondió \(http.statusCode)."])
        }
    }

    static func load(_ url: URL) async throws -> Project {
        let (data, response) = try await URLSession.shared.data(from: url)
        try checked(response)
        var project = try JSONDecoder().decode(Project.self, from: data)
        project.sourceURL = url
        return project
    }

    /// RealityKit loads only local files, so remote USDZ goes to Caches first.
    static func localModelFile(_ url: URL) async throws -> URL {
        if url.isFileURL { return url }
        let (temp, response) = try await URLSession.shared.download(from: url)
        try checked(response)
        // ponytail: no cache reuse; re-downloads each open. Key by URL + ETag if models get big.
        let dest = FileManager.default.temporaryDirectory
            .appendingPathComponent(UUID().uuidString)
            .appendingPathExtension(url.pathExtension.isEmpty ? "usdz" : url.pathExtension)
        try FileManager.default.moveItem(at: temp, to: dest)
        return dest
    }

    static let demo = Project(id: "demo", name: "Demo", summary: "Proyecto local para probar sin internet.", model: nil, scale: 1)
}
