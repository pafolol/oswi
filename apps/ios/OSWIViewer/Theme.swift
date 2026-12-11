import SwiftUI

/// The "A1" look: white canvas, felt mascots, purple speech bubbles and toy buttons with hard coloured shadows.
enum Theme {
    static let ink = Color(hex: 0x14142B)
    static let muted = Color(hex: 0x5F6480)
    static let chrome = Color(hex: 0xF2F3F9)
    static let lavender = Color(hex: 0xF4F1FF)
    static let purple = Color(hex: 0x7A5AF8)
    static let purpleShadow = Color(hex: 0x5A3FD6)

    /// Fill + shadow pairs for toy buttons.
    static let yellow = (Color(hex: 0xFFD84D), Color(hex: 0xE3B81A))
    static let lilac = (Color(hex: 0xEFEAFF), Color(hex: 0xD6CCFF))
    static let coral = (Color(hex: 0xFF6B7A), Color(hex: 0xD9485A))
    static let mint = (Color(hex: 0x34CC9D), Color(hex: 0x1FA57C))

    /// Pastel tiles for measurements.
    static let butter = Color(hex: 0xFFF2C2)
    static let blush = Color(hex: 0xFFE1E5)

    static func rounded(_ size: CGFloat, _ weight: Font.Weight = .heavy) -> Font {
        .system(size: size, weight: weight, design: .rounded)
    }
}

extension Color {
    init(hex: UInt32) {
        self.init(red: Double((hex >> 16) & 0xFF) / 255, green: Double((hex >> 8) & 0xFF) / 255, blue: Double(hex & 0xFF) / 255)
    }
}

// MARK: - Mascots

enum PetKind: String, CaseIterable {
    case chief, electronics, mechanical, firmware, quality, economist, woodworking, metalworking, textile, plastic

    /// Eye line in the 0–100 image space (matches the desktop Pet.tsx).
    var face: CGFloat {
        switch self {
        case .chief: 66
        case .electronics: 65
        case .mechanical, .firmware: 63
        case .quality: 64
        case .economist: 62
        case .woodworking: 63
        case .metalworking: 68
        case .textile: 73
        case .plastic: 68
        }
    }

    var image: UIImage? {
        Bundle.main.path(forResource: rawValue, ofType: "webp").flatMap(UIImage.init(contentsOfFile:))
    }
}

/// A felt mascot with drawn eyes; bobs and blinks unless Reduce Motion is on.
struct PetView: View {
    let kind: PetKind
    var happy = false
    var size: CGFloat = 96
    var tilt: Double = 0
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        TimelineView(.animation(paused: reduceMotion)) { context in
            let t = reduceMotion ? 0 : context.date.timeIntervalSinceReferenceDate + Double(kind.face)
            let bob = sin(t * 2 * .pi / 2.6)
            let blink = !happy && t.truncatingRemainder(dividingBy: 4) > 3.8
            ZStack {
                if let image = kind.image {
                    Image(uiImage: image).resizable().scaledToFit()
                }
                Canvas { ctx, canvas in
                    let s = canvas.width / 100
                    for x in [38.0, 60.0] {
                        if happy {
                            var arc = Path()
                            arc.move(to: CGPoint(x: (x - 5.5) * s, y: (kind.face + 2) * s))
                            arc.addQuadCurve(to: CGPoint(x: (x + 5.5) * s, y: (kind.face + 2) * s),
                                             control: CGPoint(x: x * s, y: (kind.face - 6) * s))
                            ctx.stroke(arc, with: .color(Theme.ink), style: StrokeStyle(lineWidth: 3.4 * s, lineCap: .round))
                        } else {
                            let h = blink ? 1.6 : 14
                            ctx.fill(Path(roundedRect: CGRect(x: (x - 4) * s, y: (kind.face - h / 2) * s, width: 8 * s, height: h * s),
                                          cornerRadius: 4 * s), with: .color(Theme.ink))
                            if !blink {
                                ctx.fill(Path(ellipseIn: CGRect(x: (x + 1.2 - 1.5) * s, y: (kind.face - 3.2 - 1.5) * s, width: 3 * s, height: 3 * s)),
                                         with: .color(.white))
                            }
                        }
                    }
                }
            }
            .frame(width: size, height: size)
            .scaleEffect(x: 1 - 0.03 * max(bob, 0), y: 1 + 0.04 * max(bob, 0), anchor: .bottom)
            .offset(y: -size * 0.04 * max(bob, 0))
            .rotationEffect(.degrees(tilt))
        }
        .frame(width: size, height: size)
        .accessibilityHidden(true)
    }
}

// MARK: - Speech bubble

struct Bubble: View {
    let text: String
    var size: CGFloat = 17
    /// Which corner points at the speaker.
    var tail: UnitPoint = .bottomLeading

    var body: some View {
        Text(text)
            .font(Theme.rounded(size))
            .foregroundStyle(.white)
            .padding(.horizontal, 15).padding(.vertical, 11)
            .background(Theme.purple, in: UnevenRoundedRectangle(
                topLeadingRadius: tail == .topLeading ? 6 : 22,
                bottomLeadingRadius: tail == .bottomLeading ? 6 : 22,
                bottomTrailingRadius: tail == .bottomTrailing ? 6 : 22,
                topTrailingRadius: 22))
            .shadow(color: Theme.purple.opacity(0.35), radius: 10, y: 8)
    }
}

// MARK: - Toy button

/// Chunky button that sits on a hard shadow and sinks into it when pressed.
struct ToyButtonStyle: ButtonStyle {
    let fill: Color
    let shadow: Color
    var ink: Color = Theme.ink
    var height: CGFloat = 64
    var radius: CGFloat = 22
    @Environment(\.isEnabled) private var isEnabled

    init(_ colors: (Color, Color), ink: Color = Theme.ink, height: CGFloat = 64, radius: CGFloat = 22) {
        (fill, shadow) = colors
        self.ink = ink
        self.height = height
        self.radius = radius
    }

    func makeBody(configuration: Configuration) -> some View {
        let depth: CGFloat = configuration.isPressed ? 2 : 7
        configuration.label
            .font(Theme.rounded(20))
            .foregroundStyle(ink)
            .frame(maxWidth: .infinity, minHeight: height)
            .background(fill, in: .rect(cornerRadius: radius))
            .background(shadow, in: RoundedRectangle(cornerRadius: radius).offset(y: depth))
            .offset(y: 7 - depth)
            .padding(.bottom, 7)
            .opacity(isEnabled ? 1 : 0.5)
            .animation(.snappy(duration: 0.12), value: configuration.isPressed)
    }
}

/// Round chrome button (back / close) used on top bars.
struct CircleButton: View {
    let systemImage: String
    let label: String
    var background: Color = Theme.chrome
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            Image(systemName: systemImage)
                .font(.system(size: 17, weight: .bold))
                .foregroundStyle(Theme.ink)
                .frame(width: 44, height: 44)
                .background(background, in: .circle)
        }
        .accessibilityLabel(label)
    }
}

// MARK: - Units

enum LengthUnit: String, CaseIterable, Identifiable {
    case cm, inch = "in"
    var id: String { rawValue }

    /// Formats millimetres in this unit, without the unit suffix.
    func value(_ mm: Double) -> String {
        switch self {
        case .cm: (mm / 10).formatted(.number.precision(.fractionLength(1)))
        case .inch: (mm / 25.4).formatted(.number.precision(.fractionLength(2)))
        }
    }

    func label(_ mm: Double) -> String { "\(value(mm)) \(rawValue)" }

    var name: String { self == .cm ? "centímetros" : "pulgadas" }
}

/// cm / in pill toggle; the choice is remembered app-wide.
struct UnitToggle: View {
    @Binding var unit: LengthUnit
    var background: Color = Theme.chrome

    var body: some View {
        HStack(spacing: 0) {
            ForEach(LengthUnit.allCases) { option in
                Button { unit = option } label: {
                    Text(option.rawValue)
                        .font(Theme.rounded(15))
                        .foregroundStyle(unit == option ? .white : Theme.ink)
                        .frame(minWidth: 54, minHeight: 36)
                        .background(unit == option ? Theme.purple : .clear, in: .capsule)
                        .padding(.vertical, 4)
                        .contentShape(.rect)
                }
                .accessibilityLabel(option.name)
                .accessibilityAddTraits(unit == option ? .isSelected : [])
            }
        }
        .padding(.horizontal, 4)
        .background(background, in: .capsule)
        .animation(.snappy(duration: 0.2), value: unit)
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Unidades")
    }
}

// MARK: - Chip

/// Small rounded label (counts, categories).
struct Chip: View {
    let text: String
    var ink: Color = Theme.muted
    var background: Color = Theme.chrome
    var radius: CGFloat = 14

    var body: some View {
        Text(text)
            .font(Theme.rounded(14, .bold))
            .foregroundStyle(ink)
            .padding(.horizontal, 12).padding(.vertical, 7)
            .background(background, in: .rect(cornerRadius: radius))
    }
}
