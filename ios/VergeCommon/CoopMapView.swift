import SwiftUI

/// The co-op map with its key and the same facts in words. Drawn on this device; no map provider
/// is asked. Fixed light paper, like the website, so the colors mean the same in dark mode.
struct CoopMapView: View {
    let map: CoopMap
    let coopID: String
    private static let paper = Color(red: 0.957, green: 0.945, blue: 0.918), ink = Color(red: 0.078, green: 0.176, blue: 0.141)
    private static let mine = Color(red: 0.09, green: 0.32, blue: 0.23), shown = Color(red: 0.17, green: 0.40, blue: 0.47)
    private static let record = Color(red: 0.42, green: 0.29, blue: 0.20), corridor = Color(red: 0.62, green: 0.75, blue: 0.65)
    private func color(_ who: CoopMap.Owner) -> Color { switch who { case .mine: return Self.mine; case .shown: return Self.shown; case .record: return Self.record } }
    private func has(_ who: CoopMap.Owner) -> Bool { map.pieces.contains { $0.who == who } }

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            Canvas { context, size in
                let k = size.width / CoopMap.width
                func at(_ p: CoopMap.Point) -> CGPoint { CGPoint(x: p.x * k, y: p.y * k) }
                func path(_ points: [CoopMap.Point]) -> Path { Path { $0.addLines(points.map(at)); $0.closeSubpath() } }
                for ring in map.network { context.fill(path(ring), with: .color(Self.corridor)) }
                for piece in map.pieces {
                    let shape = path(piece.points)
                    context.fill(shape, with: .color(color(piece.who).opacity(0.24)))
                    context.stroke(shape, with: .color(color(piece.who)), style: StrokeStyle(lineWidth: 2, lineJoin: .round, dash: piece.who == .record ? [5, 4] : []))
                }
                for point in map.meets {
                    let circle = Path(ellipseIn: CGRect(x: point.x * k - 6, y: point.y * k - 6, width: 12, height: 12))
                    context.fill(circle, with: .color(.white)); context.stroke(circle, with: .color(Self.ink), lineWidth: 2.5)
                }
                for (index, piece) in map.pieces.enumerated() where !piece.name.isEmpty {
                    let name = piece.name.count > 18 ? "\(piece.name.prefix(17))…" : piece.name
                    let xs = piece.points.map(\.x), ys = piece.points.map(\.y)
                    let text = context.resolve(Text(name).font(.system(size: 12, weight: .bold)).foregroundColor(Self.ink))
                    let box = text.measure(in: size)
                    // above and below in turn, kept inside the page
                    let x = min(max((xs.min()! + xs.max()!) / 2 * k, box.width / 2 + 4), size.width - box.width / 2 - 4)
                    let y = index.isMultiple(of: 2) ? ys.min()! * k - box.height / 2 - 3 : ys.max()! * k + box.height / 2 + 3
                    let around = CGRect(x: x - box.width / 2 - 2, y: y - box.height / 2, width: box.width + 4, height: box.height)
                    context.fill(Path(roundedRect: around, cornerRadius: 3), with: .color(Self.paper.opacity(0.75)))
                    context.draw(text, at: CGPoint(x: x, y: y))
                }
                context.draw(Text("N ↑").font(.system(size: 11, weight: .bold)).foregroundColor(Self.ink), at: CGPoint(x: 8, y: 12), anchor: .leading)
                let base = size.height - 8, end = 8 + map.scale.px * k
                context.stroke(Path { $0.move(to: CGPoint(x: 8, y: base - 4)); $0.addLine(to: CGPoint(x: 8, y: base)); $0.addLine(to: CGPoint(x: end, y: base)); $0.addLine(to: CGPoint(x: end, y: base - 4)) }, with: .color(Self.ink), lineWidth: 1.5)
                context.draw(Text(map.scale.words).font(.system(size: 11, weight: .bold)).foregroundColor(Self.ink), at: CGPoint(x: end + 5, y: base - 3), anchor: .leading)
            }
            .aspectRatio(CoopMap.width / CoopMap.height, contentMode: .fit)
            .background(Self.paper).clipShape(RoundedRectangle(cornerRadius: 12))
            .accessibilityElement().accessibilityLabel(map.label).accessibilityAddTraits(.isImage)
            ForEach(map.lines, id: \.self) { Text($0).font(.subheadline.weight(.semibold)) }
            VStack(alignment: .leading, spacing: 4) {
                if has(.mine) { key(Self.mine, "Your land") }
                if has(.shown) { key(Self.shown, "Land a neighbor chose to show") }
                if has(.record) { key(Self.record, "Members’ land you review as a steward") }
                if !map.network.isEmpty { key(Self.corridor, "The co-op’s reviewed corridor", solid: true) }
                if !map.meets.isEmpty { HStack { Circle().stroke(Color.primary, lineWidth: 2.5).frame(width: 12, height: 12); Text("Where two pieces sit side by side") } }
            }.font(.caption)
            Text("A drawing of recorded outlines, not a survey. It says nothing about wildlife movement. Drawn on this device.").font(.caption).foregroundStyle(.secondary)
            if has(.mine) { Link("Choose what neighbors see, on the website", destination: CommunityService.coopPage("workspace/", id: coopID)).font(.subheadline) }
        }
    }
    private func key(_ color: Color, _ words: String, solid: Bool = false) -> some View {
        HStack { RoundedRectangle(cornerRadius: 3).fill(color.opacity(solid ? 1 : 0.35)).overlay(RoundedRectangle(cornerRadius: 3).stroke(color, lineWidth: 1.5)).frame(width: 13, height: 13); Text(words) }
    }
}
