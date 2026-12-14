import SwiftUI
import KotobaCore

enum Theme {
    static let paper = Color(red: 0.992, green: 0.980, blue: 0.945)
    static let paperEdge = Color(red: 0.90, green: 0.87, blue: 0.80)
    static let rule = Color(red: 0.62, green: 0.74, blue: 0.86).opacity(0.35)
    static let ink = Color(red: 0.17, green: 0.15, blue: 0.13)
    static let inkSoft = Color(red: 0.40, green: 0.36, blue: 0.32)
    static let red = Color(red: 0.87, green: 0.15, blue: 0.15)
    static let blue = Color(red: 0.12, green: 0.40, blue: 0.88)
    static let green = Color(red: 0.16, green: 0.58, blue: 0.32)
    static let woodLight = Color(red: 0.62, green: 0.42, blue: 0.27)
    static let woodDark = Color(red: 0.42, green: 0.26, blue: 0.15)
    static let strip = Color.white.opacity(0.92)

    static let hanziFont = Font.system(size: 34, weight: .medium, design: .serif)
    static let pinyinFont = Font.system(size: 16, weight: .regular, design: .rounded)
    static let jaFont = Font.system(size: 22, weight: .medium, design: .serif)
}

/// Warm wood desk: vertical planks with soft grain lines.
struct WoodBackground: View {
    var body: some View {
        Canvas { ctx, size in
            let plank: CGFloat = 92
            var x: CGFloat = 0
            var i = 0
            while x < size.width {
                let rect = CGRect(x: x, y: 0, width: plank, height: size.height)
                let shade = 0.88 + 0.12 * Double((i * 37) % 5) / 4
                ctx.fill(Path(rect), with: .linearGradient(
                    Gradient(colors: [Theme.woodLight.opacity(shade), Theme.woodDark.opacity(shade)]),
                    startPoint: CGPoint(x: x, y: 0), endPoint: CGPoint(x: x + plank, y: size.height)))
                for g in 0..<7 {
                    var p = Path()
                    let gx = x + CGFloat(8 + g * 12)
                    p.move(to: CGPoint(x: gx, y: 0))
                    var y: CGFloat = 0
                    while y < size.height {
                        y += 24
                        let wobble = sin(Double(y) / 60 + Double(g * 3 + i)) * 3
                        p.addLine(to: CGPoint(x: gx + wobble, y: y))
                    }
                    ctx.stroke(p, with: .color(Theme.woodDark.opacity(0.18)), lineWidth: 1)
                }
                ctx.fill(Path(CGRect(x: x + plank - 1.5, y: 0, width: 1.5, height: size.height)),
                         with: .color(.black.opacity(0.25)))
                x += plank
                i += 1
            }
        }
        .ignoresSafeArea()
    }
}

/// Which edge carries the punched hole and ring.
enum HoleEdge { case leading, trailing, none }

/// A hand-made flash card: off-white paper, faint rules, punched hole with a ring.
struct PaperCard<Content: View>: View {
    var hole: HoleEdge = .leading
    var highlight: Color? = nil
    var minHeight: CGFloat = 96
    @ViewBuilder var content: Content

    var body: some View {
        content
            .frame(maxWidth: .infinity, minHeight: minHeight)
            .padding(.vertical, 10)
            .padding(.leading, hole == .leading ? 36 : 12)
            .padding(.trailing, hole == .trailing ? 36 : 12)
            .background(paper)
            .overlay(alignment: hole == .trailing ? .trailing : .leading) { ring }
            .overlay(
                RoundedRectangle(cornerRadius: 4)
                    .stroke(highlight ?? .clear, lineWidth: 4)
            )
    }

    private var paper: some View {
        RoundedRectangle(cornerRadius: 4)
            .fill(Theme.paper)
            .overlay {
                // Faint ruled lines. Canvas has no intrinsic size, so it never stretches the card.
                Canvas { ctx, size in
                    var y: CGFloat = 26
                    while y < size.height - 4 {
                        ctx.fill(Path(CGRect(x: 0, y: y, width: size.width, height: 1)), with: .color(Theme.rule))
                        y += 23
                    }
                }
            }
            .clipShape(RoundedRectangle(cornerRadius: 4))
            .shadow(color: .black.opacity(0.35), radius: 3, x: 1, y: 3)
    }

    @ViewBuilder private var ring: some View {
        if hole != .none {
            ZStack {
                Circle().fill(Theme.woodDark.opacity(0.85)).frame(width: 11, height: 11)
                Circle()
                    .trim(from: 0.1, to: 0.9)
                    .stroke(LinearGradient(colors: [.white, .gray, Color(white: 0.55)],
                                           startPoint: .top, endPoint: .bottom), lineWidth: 2.5)
                    .frame(width: 24, height: 24)
                    .rotationEffect(.degrees(hole == .leading ? 180 : 0))
                    .offset(x: hole == .leading ? -8 : 8)
            }
            .padding(hole == .leading ? .leading : .trailing, 10)
            .accessibilityHidden(true)
        }
    }
}

/// Red → over blue ←, on a white strip, like the paper-card method.
struct ArrowStrip: View {
    var emphasize: SkillType? = nil
    var compact = false

    var body: some View {
        VStack(spacing: compact ? 8 : 14) {
            arrow("arrow.right", Theme.red, dim: emphasize == .jaToZh)
            arrow("arrow.left", Theme.blue, dim: emphasize == .zhToJa)
        }
        .frame(width: compact ? 30 : 40)
        .padding(.vertical, 10)
        .background(Theme.strip, in: Capsule())
        .accessibilityHidden(true)
    }

    private func arrow(_ name: String, _ color: Color, dim: Bool) -> some View {
        Image(systemName: name)
            .font(.system(size: compact ? 18 : 24, weight: .black))
            .foregroundStyle(color.opacity(dim ? 0.2 : 1))
    }
}

/// Small label telling which way the test goes.
struct DirectionBadge: View {
    let skill: SkillType

    var body: some View {
        HStack(spacing: 6) {
            Image(systemName: skill == .zhToJa ? "arrow.right" : "arrow.left")
                .font(.system(size: 14, weight: .black))
            Text(skill == .zhToJa ? "中国語 → 日本語" : "日本語 → 中国語")
                .font(.footnote.weight(.bold))
        }
        .foregroundStyle(.white)
        .padding(.horizontal, 12)
        .padding(.vertical, 6)
        .background(skill == .zhToJa ? Theme.red : Theme.blue, in: Capsule())
    }
}

/// Primary button on the wood background.
struct PaperButtonStyle: ButtonStyle {
    var tint: Color = Theme.red

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.headline)
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity, minHeight: 52)
            .background(tint.opacity(configuration.isPressed ? 0.75 : 1), in: RoundedRectangle(cornerRadius: 12))
            .shadow(color: .black.opacity(0.3), radius: 2, y: 2)
    }
}

/// Horizontal shake for a wrong pair.
struct Shake: GeometryEffect {
    var travel: CGFloat = 8
    var animatableData: CGFloat

    func effectValue(size: CGSize) -> ProjectionTransform {
        ProjectionTransform(CGAffineTransform(translationX: travel * sin(animatableData * .pi * 6), y: 0))
    }
}
