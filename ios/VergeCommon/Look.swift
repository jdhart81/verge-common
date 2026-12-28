import SwiftUI

/// The look the app shares with Android and the website (docs/LOOK.md): one valley, warm paper, and a color for each neighbor.
struct Landscape: Decodable {
    struct Palette: Decodable { let sky: [String]; let sun, far, mid, near, front, stream, conifer, broad, trunk, ink: String }
    let size: [Double], step: Double, sun: [Double]
    let far, mid, near, front: [Double]
    let stream: [[Double]]
    /// x, foot, height, kind (0 conifer, 1 broadleaf), order: 0 already stands, the others grow in turn between the two woods.
    let trees: [[Double]]
    let seasons: [String: Palette]
    let people: [String]
    static let bundled = Bundle.main.url(forResource: "landscape", withExtension: "json").flatMap { try? JSONDecoder().decode(Landscape.self, from: Data(contentsOf: $0)) }
    var last: Double { trees.map { $0[4] }.max() ?? 1 }
    /// LK4: the same neighbor has the same color on every phone and on the website.
    static func person(_ name: String) -> Color {
        guard let people = bundled?.people, !people.isEmpty else { return .verge }
        return Color(hex: people[Person.color(name, of: people.count)])
    }
}
extension Color {
    init(hex: String) {
        let value = UInt32(hex.dropFirst(), radix: 16) ?? 0
        self.init(red: Double(value >> 16 & 255) / 255, green: Double(value >> 8 & 255) / 255, blue: Double(value & 255) / 255)
    }
    private static func pair(_ light: String, _ dark: String) -> Color { Color(UIColor { UIColor(Color(hex: $0.userInterfaceStyle == .dark ? dark : light)) }) }
    static let paper = pair("#F4F1EA", "#10150F")
    static let moss = pair("#DDEBD9", "#1F3D2E")
    static let berry = pair("#B0334F", "#FF9DB0")
    /// On a filled button in either appearance.
    static let onVerge = pair("#FFFFFF", "#07301F")
}
extension View {
    /// LK2: lists and forms stand on warm paper, not on grey.
    func onPaper() -> some View { listSectionSpacing(16).scrollContentBackground(.hidden).background(Color.paper.ignoresSafeArea()) }
}

/// The valley. Its two woods grow together once, when it first shows (LK3: never while Reduce Motion is on).
struct Valley: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.accessibilityReduceMotion) private var still
    var grows = false
    @State private var grown = 0.0
    @MainActor private static var hasGrown = false
    static var season: String { SeasonGuide.bundled?.season(region: Locale.current.region?.identifier).rawValue ?? Season.now(southern: false).rawValue }
    static func palette(_ scheme: ColorScheme) -> Landscape.Palette? { Landscape.bundled?.seasons[scheme == .dark ? "night" : season] }
    var body: some View {
        Group {
            if let art = Landscape.bundled, let colors = Self.palette(scheme) { ValleyDrawing(art: art, colors: colors, grown: grows ? grown : 1) } else { Color.moss }
        }
        .accessibilityHidden(true)
        .onAppear {
            guard grows, grown == 0 else { return }
            if still || Self.hasGrown { grown = 1 } else { Self.hasGrown = true; withAnimation(.easeOut(duration: 2.4).delay(0.25)) { grown = 1 } }
        }
    }
}
private struct ValleyDrawing: View, Animatable {
    let art: Landscape, colors: Landscape.Palette
    var grown: Double
    var animatableData: Double { get { grown } set { grown = newValue } }
    var body: some View {
        Canvas { context, size in
            // All of it, with its foot at the bottom. A tall space gets more sky; a wide one continues with the mirror image on both sides.
            let scale = max(min(size.width / art.size[0], size.height * 1.05 / art.size[1]), size.height / (art.size[1] * 1.6))
            let left = (size.width - art.size[0] * scale) / 2, top = size.height - art.size[1] * scale
            var tile = 0
            func at(_ x: Double, _ y: Double) -> CGPoint { CGPoint(x: left + (Double(tile) * art.size[0] + (tile % 2 == 0 ? x : art.size[0] - x)) * scale, y: top + y * scale) }
            // A box is named by its middle, so it mirrors like everything else.
            func box(_ x: Double, _ y: Double, _ w: Double, _ h: Double) -> CGRect { let c = at(x, y); return CGRect(x: c.x - w * scale / 2, y: c.y, width: w * scale, height: h * scale) }
            let sides = max(0, Int((left / (art.size[0] * scale)).rounded(.up)))
            func color(_ hex: String) -> GraphicsContext.Shading { .color(Color(hex: hex)) }
            context.fill(Path(CGRect(origin: .zero, size: size)), with: .linearGradient(Gradient(colors: colors.sky.map { Color(hex: $0) }), startPoint: .zero, endPoint: at(0, 300).applying(.init(translationX: -left, y: 0))))
            let sun = at(art.sun[0], art.sun[1]), r = art.sun[2] * scale
            func disc(_ r: Double) -> Path { Path(ellipseIn: CGRect(x: sun.x - r, y: sun.y - r, width: r * 2, height: r * 2)) }
            context.fill(disc(r * 1.7), with: .color(Color(hex: colors.sun).opacity(0.35))); context.fill(disc(r), with: color(colors.sun))
            for side in -sides...sides { tile = side
            for (heights, hex) in [(art.far, colors.far), (art.mid, colors.mid), (art.near, colors.near), (art.front, colors.front)] {
                var hill = Path(); hill.move(to: at(-2, art.size[1] + 2)); hill.addLine(to: at(-2, heights[0]))
                for (i, y) in heights.enumerated() { hill.addLine(to: at(Double(i) * art.step, y)) }
                hill.addLine(to: at(art.size[0] + 2, heights[heights.count - 1])); hill.addLine(to: at(art.size[0] + 2, art.size[1] + 2)); hill.closeSubpath(); context.fill(hill, with: color(hex))
            }
            var stream = Path(); stream.addLines(art.stream.map { at($0[0], $0[1]) }); stream.closeSubpath(); context.fill(stream, with: color(colors.stream))
            for tree in art.trees {
                let turn = tree[4] == 0 ? 1 : min(1, max(0, (grown * (art.last + 5) - tree[4]) / 5))
                if turn <= 0 { continue }
                let x = tree[0], foot = tree[1], h = tree[2] * turn
                context.fill(Path(box(x, foot - h * 0.22, h * 0.1, h * 0.22)), with: color(colors.trunk))
                if tree[3] == 0 {
                    var crown = Path()
                    for (tip, base, half) in [(1.0, 0.55, 0.19), (0.78, 0.32, 0.26), (0.55, 0.12, 0.33)] { crown.addLines([at(x, foot - h * tip), at(x + h * half, foot - h * base), at(x - h * half, foot - h * base)]); crown.closeSubpath() }
                    context.fill(crown, with: color(colors.conifer))
                } else { context.fill(Path(ellipseIn: box(x, foot - h * 0.94, h * 0.6, h * 0.76)), with: color(colors.broad)) }
            }
            }
        }
    }
}
/// The valley with words in its sky, across the top of a page.
struct ValleyHeader: View {
    @Environment(\.colorScheme) private var scheme
    let title: String
    var line = ""
    var grows = false
    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(title).font(.title2.bold()).accessibilityAddTraits(.isHeader)
            if !line.isEmpty { Text(line).font(.subheadline.weight(.medium)) }
        }
        .foregroundStyle(Valley.palette(scheme).map { Color(hex: $0.ink) } ?? .primary)
        .fixedSize(horizontal: false, vertical: true)
        .padding(.horizontal, 18).padding(.top, 16).padding(.bottom, 132)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(alignment: .bottom) { Valley(grows: grows) }
        .listRowInsets(EdgeInsets()).listRowBackground(Color.clear).listRowSeparator(.hidden)
    }
}
/// A neighbor's first letters on their own color. The name is always written beside it, so it says nothing aloud.
struct Face: View {
    let name: String
    var size: CGFloat = 40
    private var letters: String { Person.letters(name) }
    var body: some View {
        Circle().fill(Landscape.person(name)).frame(width: size, height: size)
            .overlay { if letters.isEmpty { Image(systemName: "leaf.fill").font(.system(size: size * 0.42)) } else { Text(letters).font(.system(size: size * 0.4, weight: .semibold, design: .rounded)) } }
            .foregroundStyle(.white).accessibilityHidden(true)
    }
}
/// A co-op's own tile in a list.
struct CoopTile: View {
    let name: String
    var body: some View {
        RoundedRectangle(cornerRadius: 12).fill(Landscape.person(name).gradient).frame(width: 46, height: 46)
            .overlay { Image(systemName: "tree.fill").font(.system(size: 21)).foregroundStyle(.white) }.accessibilityHidden(true)
    }
}
/// The day of a walk, like a leaf of a calendar. The row beside it says the date in words.
struct DateTile: View {
    let date: Date
    var zone = TimeZone.current
    private func part(_ format: String) -> String { let f = DateFormatter(); f.setLocalizedDateFormatFromTemplate(format); f.timeZone = zone; return f.string(from: date) }
    var body: some View {
        VStack(spacing: 0) {
            Text(part("MMM").uppercased()).font(.system(size: 11, weight: .bold)).foregroundStyle(Color.onVerge).frame(maxWidth: .infinity).padding(.vertical, 3).background(Color.verge)
            Text(part("d")).font(.system(size: 21, weight: .bold, design: .rounded)).foregroundStyle(Color.verge).frame(maxWidth: .infinity, maxHeight: .infinity)
        }.frame(width: 48, height: 50).background(Color.moss).clipShape(RoundedRectangle(cornerRadius: 10)).accessibilityHidden(true)
    }
}
/// One of several equal choices, as a picture above its name.
struct ToolTile: View {
    let name: String, symbol: String
    var body: some View {
        VStack(spacing: 5) { Image(systemName: symbol).font(.title3); Text(name).font(.caption.weight(.medium)).multilineTextAlignment(.center).lineLimit(2).minimumScaleFactor(0.85) }
            .frame(maxWidth: .infinity, minHeight: 62).padding(.horizontal, 4).padding(.vertical, 5)
            .foregroundStyle(Color.verge).background(Color.moss, in: RoundedRectangle(cornerRadius: 14)).contentShape(RoundedRectangle(cornerRadius: 14))
    }
}
