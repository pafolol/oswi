// Renders the OSWI "team spells the name" logo set from the real mascot images.
// Usage: swift tools/branding/render.swift   (run from the repo root; writes assets/branding/*.png)
import AppKit

let pets = "apps/desktop/src/assets/pets"
let out = "assets/branding"
let team: [(role: String, letter: String)] = [("chief", "O"), ("electronics", "S"), ("firmware", "W"), ("quality", "I")]
let lavender = NSColor(red: 0xf1 / 255, green: 0xef / 255, blue: 0xfd / 255, alpha: 1)

func load(_ role: String) -> NSImage {
    guard let img = NSImage(contentsOfFile: "\(pets)/\(role).webp") else { fatalError("missing \(role).webp") }
    return img
}

// One mascot in an s×s box with its letter on the belly (same placement as the concept sheet: centre x, baseline at 84%).
func drawPet(_ role: String, _ letter: String, x: CGFloat, y: CGFloat, s: CGFloat) {
    load(role).draw(in: NSRect(x: x, y: y, width: s, height: s))
    let base = NSFont.systemFont(ofSize: s * 0.36, weight: .heavy)
    let font = base.fontDescriptor.withDesign(.rounded).flatMap { NSFont(descriptor: $0, size: s * 0.36) } ?? base
    let text = NSAttributedString(string: letter, attributes: [.font: font, .foregroundColor: NSColor.white])
    let w = text.size().width
    text.draw(at: NSPoint(x: x + s / 2 - w / 2, y: y + s * 0.84 - font.ascender))
}

func save(_ name: String, w: CGFloat, h: CGFloat, opaque: Bool = false, _ draw: @escaping () -> Void) {
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(w), pixelsHigh: Int(h), bitsPerSample: 8,
                               samplesPerPixel: opaque ? 3 : 4, hasAlpha: !opaque, isPlanar: false, colorSpaceName: .deviceRGB,
                               bytesPerRow: 0, bitsPerPixel: 32)!
    let ctx = NSGraphicsContext(bitmapImageRep: rep)!
    NSGraphicsContext.saveGraphicsState()
    // Flip so y grows downward, like the SVG concept.
    let flipped = NSGraphicsContext(cgContext: ctx.cgContext, flipped: true)
    NSGraphicsContext.current = flipped
    ctx.cgContext.translateBy(x: 0, y: h)
    ctx.cgContext.scaleBy(x: 1, y: -1)
    draw()
    NSGraphicsContext.restoreGraphicsState()
    try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: "\(out)/\(name).png"))
    print("wrote \(out)/\(name).png")
}

// 2×2 grid: O S / W I, inside a box of side `box` at (ox, oy).
func grid(ox: CGFloat, oy: CGFloat, box: CGFloat) {
    let s = box * 0.47, gap = box * 0.02, pad = (box - 2 * s - gap) / 2
    for (i, m) in team.enumerated() {
        drawPet(m.role, m.letter, x: ox + pad + CGFloat(i % 2) * (s + gap), y: oy + pad + CGFloat(i / 2) * (s + gap), s: s)
    }
}

// macOS: rounded square with the standard 100px margin, transparent outside.
save("icon-mac-1024", w: 1024, h: 1024) {
    lavender.setFill()
    NSBezierPath(roundedRect: NSRect(x: 100, y: 100, width: 824, height: 824), xRadius: 185, yRadius: 185).fill()
    grid(ox: 100, oy: 100, box: 824)
}

// iOS: full-bleed and opaque (App Store rejects alpha); the system applies the mask.
save("icon-ios-1024", w: 1024, h: 1024, opaque: true) {
    lavender.setFill()
    NSRect(x: 0, y: 0, width: 1024, height: 1024).fill()
    grid(ox: 40, oy: 40, box: 944)
}

// Favicon: the purple Chief with the O.
save("favicon-256", w: 256, h: 256) { drawPet("chief", "O", x: 0, y: 0, s: 256) }

// Wordmark: the four in a row.
save("wordmark", w: 1408, h: 400) {
    for (i, m) in team.enumerated() { drawPet(m.role, m.letter, x: CGFloat(i) * 336, y: 0, s: 400) }
}
