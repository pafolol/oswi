import CryptoKit
import Foundation
import simd

/// A project as published by the site: `https://<site>/p/<id>.json`.
struct Project: Codable, Identifiable, Hashable {
    let id: String
    let name: String
    var summary: String?
    /// USDZ file, absolute or relative to the JSON URL. Baked animations (moving, shooting) play in a loop.
    var model: String?
    /// Multiplier on the model's authored size (meters).
    var scale: Float?

    /// A shared design (`format: "oswi.design"`): the whole assembly instead of a single `model`.
    var parts: [Part]?

    /// Optional assembly steps of a shared design, in order. Nil or empty: no "Armar" mode.
    var guide: [GuideStep]?

    /// One part of a shared design, in the desktop's units: millimetres, degrees, Y up, origin at the base.
    struct Part: Codable, Hashable {
        struct Custom: Codable, Hashable {
            let shape: String  // "box" or "cylinder"
            let size: SIMD3<Float>
            let color: String  // "#rrggbb"
        }
        let name: String
        let catalogID: String?
        let custom: Custom?
        let position: SIMD3<Float>
        let rotation: SIMD3<Float>
        /// The graph id that `GuideStep.parts` refers to.
        var id: String? = nil

        enum CodingKeys: String, CodingKey {
            case id, name, custom, position, rotation
            case catalogID = "catalog_id"
        }

        /// Metres and a quaternion. The desktop (three.js) rotates by Euler XYZ degrees, i.e. Rx * Ry * Rz.
        var placement: (position: SIMD3<Float>, orientation: simd_quatf) {
            func turn(_ degrees: Float, _ axis: SIMD3<Float>) -> simd_quatf {
                simd_quatf(angle: degrees * .pi / 180, axis: axis)
            }
            return (position * 0.001, turn(rotation.x, [1, 0, 0]) * turn(rotation.y, [0, 1, 0]) * turn(rotation.z, [0, 0, 1]))
        }
    }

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
        return try decode(data, from: url)
    }

    /// Reads either a shared design (`format: "oswi.design"`) or a plain `Project`.
    static func decode(_ data: Data, from url: URL) throws -> Project {
        struct Header: Decodable { let format: String?; let version: Int? }
        struct Shared: Decodable {
            struct Graph: Decodable { let parts: [Project.Part] }
            let name: String?
            let graph: Graph?
            let guide: [GuideStep]?

            enum CodingKeys: String, CodingKey { case name, graph, guide }
            init(from decoder: Decoder) throws {
                let c = try decoder.container(keyedBy: CodingKeys.self)
                name = try c.decodeIfPresent(String.self, forKey: .name)
                graph = try c.decodeIfPresent(Graph.self, forKey: .graph)
                // A broken `guide` must not cost the user the whole design: it just means no Armar mode.
                guide = try? c.decodeIfPresent([GuideStep].self, forKey: .guide)
            }
        }
        let decoder = JSONDecoder()
        let header = try? decoder.decode(Header.self, from: data)
        guard let format = header?.format else {
            var project = try decoder.decode(Project.self, from: data)
            project.sourceURL = url
            return project
        }
        guard format == "oswi.design" else { throw failure("El código no es un proyecto de OSWI.") }
        guard (header?.version ?? 1) <= 1 else { throw failure("Este diseño es de una versión más nueva de OSWI. Actualiza la app.") }
        guard let shared = try? decoder.decode(Shared.self, from: data) else { throw failure("El diseño está incompleto o dañado.") }
        guard let name = shared.name, let graph = shared.graph else { throw failure("El diseño está incompleto o dañado.") }
        return Project(id: url.deletingPathExtension().lastPathComponent, name: name, parts: graph.parts, guide: shared.guide, sourceURL: url)
    }

    private static func failure(_ message: String) -> Error {
        URLError(.cannotDecodeContentData, userInfo: [NSLocalizedDescriptionKey: message])
    }

    /// RealityKit loads only local files, so remote USDZ goes to Caches first. A model already there is
    /// revalidated with its ETag, so reopening a project does not download an unchanged model again.
    static func localModelFile(_ url: URL, session: URLSession = .shared) async throws -> URL {
        if url.isFileURL { return url }
        let folder = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("models")
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let name = SHA256.hash(data: Data(url.absoluteString.utf8)).map { String(format: "%02x", $0) }.joined()
        let file = folder.appendingPathComponent(name).appendingPathExtension(url.pathExtension.isEmpty ? "usdz" : url.pathExtension)
        let tag = file.appendingPathExtension("etag")
        var request = URLRequest(url: url)
        if FileManager.default.fileExists(atPath: file.path), let etag = try? String(contentsOf: tag, encoding: .utf8) {
            request.setValue(etag, forHTTPHeaderField: "If-None-Match")
        }
        let (temp, response) = try await session.download(for: request)
        defer { try? FileManager.default.removeItem(at: temp) }
        if (response as? HTTPURLResponse)?.statusCode == 304 { return file }
        try checked(response)
        _ = try? FileManager.default.removeItem(at: file)
        do {
            try FileManager.default.moveItem(at: temp, to: file)
        } catch CocoaError.fileWriteFileExists {
            // Another open of the same model finished first; its copy is just as good.
        }
        if let etag = (response as? HTTPURLResponse)?.value(forHTTPHeaderField: "ETag") {
            try? etag.write(to: tag, atomically: true, encoding: .utf8)
        } else {
            try? FileManager.default.removeItem(at: tag)
        }
        return file
    }

    /// A USDZ file on this device. It is copied into Caches first: a file handed over by Files or AirDrop is only
    /// readable while its security scope is open, and RealityKit loads it later.
    static func local(usdz url: URL) async throws -> Project {
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        let folder = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("local")
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let copy = folder.appendingPathComponent(UUID().uuidString).appendingPathExtension("usdz")
        try FileManager.default.copyItem(at: url, to: copy)
        let name = url.deletingPathExtension().lastPathComponent
        return Project(id: copy.lastPathComponent, name: name, summary: "Modelo del producto completo, a tamaño real.", model: copy.absoluteString, scale: 1)
    }

    static let demo = Project(id: "demo", name: "Demo", summary: "Proyecto local para probar sin internet.", model: nil, scale: 1)
}
