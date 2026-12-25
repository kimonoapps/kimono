import SwiftUI

/*
 * The widgets' ground, as the Android widgets paint it (androidApp/…/PrayerWidgetUi.kt,
 * scene()): the sky from its top to the horizon, stars or a cloud or two, far
 * hills, the day's arc with the sun or the moon where we are, then the near
 * land with the mosque standing on it. Keep the two in step.
 */

extension Color {
    /// 0xAARRGGBB, as the Android widgets write their colours.
    init(argb: UInt32) {
        self.init(.sRGB, red: Double((argb >> 16) & 0xFF) / 255, green: Double((argb >> 8) & 0xFF) / 255, blue: Double(argb & 0xFF) / 255, opacity: Double((argb >> 24) & 0xFF) / 255)
    }
}

/// Everything a widget is painted and written in, for one minute.
struct Palette {
    var top: Color, low: Color
    var glow: Color? = nil
    var glowLeft = false
    var ink: Color, muted: Color, accent: Color
    var far: Color, land: Color, onLand: Color, onLandMuted: Color
    var plate: Color, onPlate: Color
    /// A flat sun in this colour; nil paints the warm one.
    var sun: Color? = nil
    var trail: Color
    /// How bright the stars are; 0 by day.
    var stars: Double = 0
    var clouds = false
    var lamps = false
    /// Nothing's monospace numerals.
    var mono = false
}

private let sand = Color(argb: 0xFFF1E3B9)

enum Phase { case night, dawn, day, gold, dusk }

func phaseOf(_ view: ScheduleView?) -> Phase {
    guard let view else { return .day }
    let t = view.today, now = view.now
    if now < t[0].start { return .night }
    if now < t[1].start { return .dawn }
    if now < t[3].start { return .day }
    if now < t[4].start { return .gold }
    if now < t[5].start { return .dusk }
    return .night
}

/// The sky is the sky: pale blue by day, honey towards Maghrib, plum at dusk and dawn, deep at night.
func skyPalette(_ phase: Phase) -> Palette {
    switch phase {
    case .day:
        return Palette(top: Color(argb: 0xFF86B6D6), low: Color(argb: 0xFFDCEBE8), ink: Color(argb: 0xFF13262C), muted: Color(argb: 0xB313262C), accent: Color(argb: 0xFF1E5A73),
                       far: Color(argb: 0xFFA9C7C6), land: Color(argb: 0xFF2C4747), onLand: Color(argb: 0xFFF4F0E4), onLandMuted: Color(argb: 0xB3F4F0E4),
                       plate: Color(argb: 0xFFF4F0E4), onPlate: Color(argb: 0xFF13262C), trail: Color(argb: 0xFFE3A13A), clouds: true)
    case .gold:
        return Palette(top: Color(argb: 0xFFE2BC86), low: Color(argb: 0xFFF8E9CB), glow: Color(argb: 0x99F2A65E), ink: Color(argb: 0xFF2F2414), muted: Color(argb: 0xB32F2414), accent: Color(argb: 0xFF8A4518),
                       far: Color(argb: 0xFFD2B282), land: Color(argb: 0xFF4D3A22), onLand: Color(argb: 0xFFFFF3DC), onLandMuted: Color(argb: 0xB3FFF3DC),
                       plate: Color(argb: 0xFFFFF3DC), onPlate: Color(argb: 0xFF2F2414), trail: Color(argb: 0xFFE3A13A), clouds: true)
    case .dusk:
        return Palette(top: Color(argb: 0xFF1E1633), low: Color(argb: 0xFF9A4A62), glow: Color(argb: 0xB3F2A65E), glowLeft: true, ink: Color(argb: 0xFFF6E9D6), muted: Color(argb: 0xB3F6E9D6), accent: Color(argb: 0xFFF6C98E),
                       far: Color(argb: 0xFF3A2440), land: Color(argb: 0xFF0F0A14), onLand: Color(argb: 0xFFF6E9D6), onLandMuted: Color(argb: 0xA6F6E9D6),
                       plate: Color(argb: 0xFFF6D7A8), onPlate: Color(argb: 0xFF1E1633), trail: sand, stars: 0.45, lamps: true)
    case .dawn:
        return Palette(top: Color(argb: 0xFF1C1A36), low: Color(argb: 0xFF7C5070), glow: Color(argb: 0x99F2A65E), ink: Color(argb: 0xFFF6E9D6), muted: Color(argb: 0xB3F6E9D6), accent: Color(argb: 0xFFF6C98E),
                       far: Color(argb: 0xFF30263F), land: Color(argb: 0xFF0D0A16), onLand: Color(argb: 0xFFF6E9D6), onLandMuted: Color(argb: 0xA6F6E9D6),
                       plate: Color(argb: 0xFFF6D7A8), onPlate: Color(argb: 0xFF1C1A36), trail: sand, stars: 0.45, lamps: true)
    case .night:
        return Palette(top: Color(argb: 0xFF08121C), low: Color(argb: 0xFF1A3142), ink: Color(argb: 0xFFF3EAD2), muted: Color(argb: 0xA6F3EAD2), accent: sand,
                       far: Color(argb: 0xFF12222E), land: Color(argb: 0xFF050B10), onLand: Color(argb: 0xFFF3EAD2), onLandMuted: Color(argb: 0xA6F3EAD2),
                       plate: sand, onPlate: Color(argb: 0xFF08121C), trail: sand, stars: 1, lamps: true)
    }
}

/// One side of a look (shared/…/prayer/Looks.kt): the paper, the ink on it, and the accent with the plate it stamps countdowns on.
struct Tone { let ground: UInt32, ink: UInt32, muted: UInt32, accent: UInt32, chip: UInt32, onChip: UInt32 }

private func tone(_ g: UInt32, _ i: UInt32, _ m: UInt32, _ a: UInt32, _ c: UInt32, _ o: UInt32) -> Tone { Tone(ground: g, ink: i, muted: m, accent: a, chip: c, onChip: o) }

/// The looks the Android widgets offer, less the phone's Material You ones and Clear (an iPhone widget has no see-through ground).
enum Looks {
    static let plainDay = tone(0xFFFDFBFA, 0xFF1B1B1D, 0xFF47464B, 0xFF2F5D62, 0xFFD9E7E8, 0xFF1C3D40)
    static let plainNight = tone(0xFF1B1B1D, 0xFFE6E1E5, 0xFFC9C5CA, 0xFF9CC9CD, 0xFF2E4A4D, 0xFFD3ECEE)
    static let kimonoDay = tone(0xFFFFF8F4, 0xFF4E2B37, 0xFF7A5E68, 0xFF2F5D62, 0xFFDCE7E5, 0xFF1C3D40)
    static let kimonoNight = tone(0xFF231A1D, 0xFFF2E1CA, 0xFFBFA9A4, 0xFF9CC9CD, 0xFF2E4A4D, 0xFFD3ECEE)

    /// Day and night tones, and whether the open prayer gets Nothing's monospace numerals.
    static func tones(_ look: WidgetLook) -> (Tone, Tone, Bool) {
        switch look {
        case .sky, .phone: return (plainDay, plainNight, false)
        case .kimono: return (kimonoDay, kimonoNight, false)
        case .nothing: return (tone(0xFFFFFFFF, 0xFF000000, 0xFF5C5C5C, 0xFFD71921, 0xFFF0F0F0, 0xFF000000), tone(0xFF000000, 0xFFFFFFFF, 0xFFA6A6A6, 0xFFD71921, 0xFF1F1F1F, 0xFFFFFFFF), true)
        case .mono: let t = tone(0xFF1C1B1F, 0xFFFFFFFF, 0x99FFFFFF, 0xFFFFFFFF, 0xFF313033, 0xFFFFFFFF); return (t, t, false)
        case .paper: let t = tone(0xFFFBF5EA, 0xFF2E2620, 0xFF6F6257, 0xFF9A4B32, 0xFFF0DCCB, 0xFF4A2214); return (t, t, false)
        case .sumi: let t = tone(0xFF1C1A18, 0xFFEDE6DA, 0xFFB3AA9C, 0xFFE0B26A, 0xFF3A3328, 0xFFF6E7C8); return (t, t, false)
        case .midnight: let t = tone(0xFF0E1726, 0xFFE4EAF4, 0xFF9AA8BE, 0xFF8FB4FF, 0xFF1F3152, 0xFFDCE6FF); return (t, t, false)
        case .dune: return (tone(0xFFF4E7CF, 0xFF3B2A17, 0xFF7A6448, 0xFFB5652B, 0xFFE8CFA7, 0xFF4B2A10), tone(0xFF2A2117, 0xFFF1E3CA, 0xFFC2AE90, 0xFFE59A5C, 0xFF4A3622, 0xFFF8E2C6), false)
        case .olive: return (tone(0xFFF2F2E6, 0xFF26291C, 0xFF5E634C, 0xFF5B6B3F, 0xFFDDE3C6, 0xFF263012), tone(0xFF1C1F16, 0xFFE6E8D8, 0xFFB4B99E, 0xFFB5C78E, 0xFF364026, 0xFFE4EECB), false)
        case .sakura: return (tone(0xFFFCF1F2, 0xFF33222A, 0xFF7A5E68, 0xFFB8506B, 0xFFF4D6DE, 0xFF4E1A2B), tone(0xFF261A1F, 0xFFF4E3E8, 0xFFC5A7B1, 0xFFF0A3B8, 0xFF4A2B36, 0xFFFBE0E8), false)
        case .ocean: return (tone(0xFFEEF5F7, 0xFF16272D, 0xFF4E6870, 0xFF1F6F86, 0xFFCDE5EC, 0xFF0D3542), tone(0xFF0F1D22, 0xFFDDEDF2, 0xFF97B4BD, 0xFF7CC7DD, 0xFF1C3A44, 0xFFD3F0F8), false)
        case .forest: return (tone(0xFFEFF4EE, 0xFF1A2A1E, 0xFF4F6553, 0xFF2E6B45, 0xFFCFE4D3, 0xFF0F3A1F), tone(0xFF111B14, 0xFFDDEBE0, 0xFF9BB4A1, 0xFF85C99B, 0xFF203A28, 0xFFD5F2DE), false)
        case .lavender: return (tone(0xFFF4F1FA, 0xFF261F33, 0xFF645A78, 0xFF6A55A6, 0xFFE2DBF4, 0xFF2C1F55), tone(0xFF1A1724, 0xFFE9E3F5, 0xFFADA4C2, 0xFFBBA8F0, 0xFF332A4D, 0xFFEDE5FF), false)
        case .light: return (plainDay, plainDay, false)
        case .dark: return (plainNight, plainNight, false)
        }
    }
}

/// What the widget wears now: the sky at this hour, or a look's own paper by the phone's light or dark.
func palette(_ look: WidgetLook, _ view: ScheduleView?, night: Bool) -> Palette {
    if look == .sky { return skyPalette(phaseOf(view)) }
    let (day, dark, mono) = Looks.tones(look)
    let t = night ? dark : day
    let ground = Color(argb: t.ground), chip = Color(argb: t.chip), accent = Color(argb: t.accent), onChip = Color(argb: t.onChip)
    return Palette(
        top: ground, low: ground, ink: Color(argb: t.ink), muted: Color(argb: t.muted), accent: accent,
        far: mix(t.ground, t.chip, 0.45), land: chip, onLand: onChip, onLandMuted: onChip.opacity(0.68),
        plate: accent, onPlate: ground, sun: accent, trail: accent, mono: mono
    )
}

private func mix(_ a: UInt32, _ b: UInt32, _ f: Double) -> Color {
    func c(_ v: UInt32, _ s: UInt32) -> Double { Double((v >> s) & 0xFF) / 255 }
    func l(_ s: UInt32) -> Double { c(a, s) + (c(b, s) - c(a, s)) * f }
    return Color(.sRGB, red: l(16), green: l(8), blue: l(0), opacity: 1)
}

/// Where the day's arc is drawn, in points: from x0 to x1 along the horizon, rising to peak from the top.
struct Arc { let x0: Double, x1: Double, peak: Double }

/// The same seeded scatter each minute, so the stars and clouds don't jump.
private struct Seeded {
    var state: UInt64
    mutating func next() -> Double { state = state &* 6364136223846793005 &+ 1442695040888963407; return Double(state >> 11) / Double(1 << 53) }
    mutating func between(_ a: Double, _ b: Double) -> Double { a + next() * (b - a) }
}

private let mosque = "M-52 3V-24H-34V-30H-27C-36-52-12-60 0-76C12-60 36-52 27-30H34V-24H46V-57H43V-62H46V-96L51-110L56-96V-62H59V-57H56V3Z"
private let mosqueLamps = "M-5 3V-9C-5-17 5-17 5-9V3ZM-21-6v-6c0-5 6-5 6 0v6ZM15-6v-6c0-5 6-5 6 0v6ZM49-70v-5c0-3 4-3 4 0v5Z"

/// The few SVG path commands the mosque uses: M, L, H, V, C and Z, absolute or relative.
func svgPath(_ d: String) -> Path {
    var path = Path()
    var tokens: [String] = []
    var number = ""
    func flush() { if !number.isEmpty { tokens.append(number); number = "" } }
    for ch in d {
        if ch.isLetter { flush(); tokens.append(String(ch)) }
        else if ch == "-" { flush(); number = "-" }
        else if ch == " " || ch == "," { flush() }
        else { number.append(ch) }
    }
    flush()
    var i = 0, command = "M"
    var at = CGPoint.zero, start = CGPoint.zero
    func num() -> CGFloat { defer { i += 1 }; return CGFloat(Double(tokens[i]) ?? 0) }
    while i < tokens.count {
        if tokens[i].first?.isLetter == true { command = tokens[i]; i += 1; if command.uppercased() == "Z" { path.closeSubpath(); at = start; continue } }
        let rel = command == command.lowercased()
        let o = rel ? at : .zero
        switch command.uppercased() {
        case "M": at = CGPoint(x: o.x + num(), y: o.y + num()); path.move(to: at); start = at; command = rel ? "l" : "L"
        case "L": at = CGPoint(x: o.x + num(), y: o.y + num()); path.addLine(to: at)
        case "H": at = CGPoint(x: (rel ? at.x : 0) + num(), y: at.y); path.addLine(to: at)
        case "V": at = CGPoint(x: at.x, y: (rel ? at.y : 0) + num()); path.addLine(to: at)
        case "C":
            let c1 = CGPoint(x: o.x + num(), y: o.y + num()), c2 = CGPoint(x: o.x + num(), y: o.y + num())
            at = CGPoint(x: o.x + num(), y: o.y + num())
            path.addCurve(to: at, control1: c1, control2: c2)
        default: i += 1
        }
    }
    return path
}

/// The painted ground behind a widget's words. Sizes in points.
struct SceneView: View {
    let palette: Palette
    let view: ScheduleView?
    let horizon: Double
    let arc: Arc?
    let mosqueAt: Double?

    var body: some View {
        Canvas { ctx, size in draw(&ctx, size) }
    }

    private func draw(_ ctx: inout GraphicsContext, _ size: CGSize) {
        let p = palette
        let w = size.width, h = size.height, base = min(horizon, h)
        var random = Seeded(state: 97)

        /* The sky. */
        ctx.fill(Path(CGRect(origin: .zero, size: size)), with: .linearGradient(Gradient(colors: [p.top, p.low]), startPoint: .zero, endPoint: CGPoint(x: 0, y: base)))
        if let glow = p.glow {
            let gx = p.glowLeft ? w * 0.12 : w * 0.88
            ctx.fill(Path(CGRect(x: 0, y: 0, width: w, height: base)), with: .radialGradient(Gradient(colors: [glow, glow.opacity(0)]), center: CGPoint(x: gx, y: base), startRadius: 0, endRadius: w * 0.5))
        }
        if p.stars > 0 {
            for _ in 0..<Int(w * base / 520) {
                let a = random.between(0.2, 0.85) * p.stars
                let x = random.between(0, w), y = random.between(4, max(5, base - 10)), r = random.between(0.5, 1.3)
                ctx.fill(Path(ellipseIn: CGRect(x: x - r, y: y - r, width: r * 2, height: r * 2)), with: .color(p.ink.opacity(a)))
            }
        }
        if p.clouds {
            for i in 0..<3 {
                let cx = w * (0.18 + Double(i) * 0.32 + random.between(-0.05, 0.05)), cy = random.between(10, max(14, base * 0.4))
                let cw = random.between(28, 46)
                let white = GraphicsContext.Shading.color(.white.opacity(0.32))
                ctx.fill(Path(ellipseIn: CGRect(x: cx - cw, y: cy - cw * 0.18, width: cw * 2, height: cw * 0.36)), with: white)
                ctx.fill(Path(ellipseIn: CGRect(x: cx - cw * 0.5, y: cy - cw * 0.3, width: cw * 0.85, height: cw * 0.4)), with: white)
            }
        }

        func land(_ points: [CGPoint]) -> Path {
            var path = Path()
            path.move(to: points[0])
            for i in 1..<points.count {
                let a = points[i - 1], b = points[i]
                path.addQuadCurve(to: CGPoint(x: (a.x + b.x) / 2, y: (a.y + b.y) / 2), control: a)
            }
            path.addLine(to: points[points.count - 1])
            path.addLine(to: CGPoint(x: w + 20, y: h + 20)); path.addLine(to: CGPoint(x: -20, y: h + 20)); path.closeSubpath()
            return path
        }

        /* The far hills. */
        if base < h {
            let n = max(4, Int(w / 70))
            ctx.fill(land((0...n).map { CGPoint(x: -20 + (w + 40) * Double($0) / Double(n), y: base - random.between(4, 13)) }), with: .color(p.far))
        }

        /* The day's arc: dotted all the way, brushed as far as now, the sun or the moon on it. */
        if let arc, let view {
            let sunrise = view.today[1].start, maghrib = view.today[4].start
            let daytime = view.now >= sunrise && view.now < maghrib
            let (from, to) = daytime ? (sunrise, maghrib) : (view.milestones.maghrib, view.milestones.sunrise)
            let f = min(1, max(0, view.now.timeIntervalSince(from) / max(1, to.timeIntervalSince(from))))
            let lift = min(base - arc.peak, (arc.x1 - arc.x0) * 0.5)
            func at(_ x: Double) -> CGPoint { CGPoint(x: arc.x0 + x * (arc.x1 - arc.x0), y: base - sin(x * .pi) * lift) }
            var dotted = Path()
            for i in 0...90 { let q = at(Double(i) / 90); if i == 0 { dotted.move(to: q) } else { dotted.addLine(to: q) } }
            ctx.stroke(dotted, with: .color(p.ink.opacity(0.38)), style: StrokeStyle(lineWidth: 1.6, lineCap: .round, dash: [0.1, 5.5]))
            let steps = max(2, Int(f * 90))
            for i in 1...steps {
                var piece = Path()
                piece.move(to: at(f * Double(i - 1) / Double(steps))); piece.addLine(to: at(f * Double(i) / Double(steps)))
                ctx.stroke(piece, with: .color(p.trail.opacity(0.9)), style: StrokeStyle(lineWidth: 1.1 + 1.3 * sin(Double(i) / Double(steps) * .pi), lineCap: .round))
            }
            let body = at(f), r = 7.0
            func disc(_ radius: Double, _ c: CGPoint = body) -> Path { Path(ellipseIn: CGRect(x: c.x - radius, y: c.y - radius, width: radius * 2, height: radius * 2)) }
            if daytime {
                if let sun = p.sun {
                    ctx.fill(disc(r * 2), with: .color(sun.opacity(0.22)))
                    ctx.fill(disc(r), with: .color(sun))
                } else {
                    ctx.fill(disc(r * 2.2), with: .color(Color(argb: 0x55EEB04A)))
                    ctx.fill(disc(r), with: .radialGradient(Gradient(colors: [Color(argb: 0xFFFBE6A2), Color(argb: 0xFFEEB04A), Color(argb: 0xFFD98328)]), center: CGPoint(x: body.x - r * 0.3, y: body.y - r * 0.3), startRadius: 0, endRadius: r * 1.4))
                }
            } else {
                let moon = p.sun ?? sand
                ctx.fill(disc(r * 2.2), with: .color(moon.opacity(0.14)))
                ctx.drawLayer { layer in
                    layer.fill(disc(r), with: .color(moon))
                    layer.blendMode = .destinationOut
                    layer.fill(disc(r * 0.88, CGPoint(x: body.x + r * 0.55, y: body.y - r * 0.35)), with: .color(.black))
                }
            }
        }

        /* The near land, and the mosque on it. */
        if base < h {
            let n = max(5, Int(w / 60))
            ctx.fill(land((0...n).map { CGPoint(x: -20 + (w + 40) * Double($0) / Double(n), y: base + random.between(-2.5, 2.5)) }), with: .color(p.land))
            if let mosqueAt {
                let s = min(44, horizon * 0.42) / 113
                let place = CGAffineTransform(translationX: mosqueAt, y: base + 3).scaledBy(x: s, y: s)
                ctx.fill(svgPath(mosque).applying(place), with: .color(p.land))
                if p.lamps { ctx.fill(svgPath(mosqueLamps).applying(place), with: .color(Color(argb: 0xFFF0B95C))) }
            }
        }
    }
}
