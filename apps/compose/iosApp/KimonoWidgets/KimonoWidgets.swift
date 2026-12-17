import AppIntents
import SwiftUI
import WidgetKit

/*
 * 礼 Times on the Home Screen and the Lock Screen: the iPhone's version of the
 * Android widgets (androidApp/…/PrayerWidgetUi.kt). They read the timetable
 * the app keeps and work everything out on the phone, so they count on
 * offline; the app asks for a fresh timeline each time it keeps a new one.
 */

@main
struct KimonoWidgets: WidgetBundle {
    var body: some Widget {
        NextPrayerWidget()
        TodayPrayerWidget()
        StripPrayerWidget()
    }
}

// MARK: Settings, as the Android widget's setup screen has them

enum WidgetCounts: String, AppEnum {
    case next, left
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Counts"
    static let caseDisplayRepresentations: [WidgetCounts: DisplayRepresentation] = [.next: "Next prayer", .left: "Time left"]
}

enum WidgetLook: String, AppEnum {
    case sky, phone, kimono, nothing, mono, paper, sumi, midnight, dune, olive, sakura, ocean, forest, lavender, light, dark
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Look"
    static let caseDisplayRepresentations: [WidgetLook: DisplayRepresentation] = [
        .sky: "Sky", .phone: "Follow phone", .kimono: "Kimono", .nothing: "Nothing", .mono: "Mono", .paper: "Paper", .sumi: "Sumi",
        .midnight: "Midnight", .dune: "Dune", .olive: "Olive", .sakura: "Sakura", .ocean: "Ocean", .forest: "Forest", .lavender: "Lavender",
        .light: "Light", .dark: "Dark",
    ]
}

enum WidgetText: String, AppEnum {
    case small, medium, large
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Text"
    static let caseDisplayRepresentations: [WidgetText: DisplayRepresentation] = [.small: "Small", .medium: "Medium", .large: "Large"]
    var scale: Double { switch self { case .small: 0.86; case .medium: 1; case .large: 1.18 } }
}

struct TimesWidgetSettings: WidgetConfigurationIntent {
    static let title: LocalizedStringResource = "Times widget"
    static let description = IntentDescription("What it counts and how it looks.")

    @Parameter(title: "Counts", default: .next) var counts: WidgetCounts
    @Parameter(title: "Look", default: .sky) var look: WidgetLook
    @Parameter(title: "Iqama", default: true) var iqama: Bool
    @Parameter(title: "Night & sunrise", default: true) var night: Bool
    @Parameter(title: "Text", default: .medium) var text: WidgetText

    init() {}
}

// MARK: The timeline: a page a minute, since the countdown's words change each minute

struct TimesEntry: TimelineEntry {
    let date: Date
    let mine: PrayerMine?
    let view: ScheduleView?
    let settings: TimesWidgetSettings

    var mode: TitleMode { settings.counts == .left ? .timeLeft : .nextPrayer }
    var scale: Double { settings.text.scale }
}

struct TimesProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> TimesEntry { entry(Date(), TimesWidgetSettings()) }

    func snapshot(for configuration: TimesWidgetSettings, in context: Context) async -> TimesEntry { entry(Date(), configuration) }

    func timeline(for configuration: TimesWidgetSettings, in context: Context) async -> Timeline<TimesEntry> {
        let now = Date()
        let minute = Date(timeIntervalSince1970: (now.timeIntervalSince1970 / 60).rounded(.down) * 60)
        let mine = Kept.mine()
        /* Two hours of minutes; then WidgetKit asks again, reading what the app kept since. */
        let entries = (0..<120).map { i -> TimesEntry in
            let at = i == 0 ? now : minute + Double(i) * 60
            return TimesEntry(date: at, mine: mine, view: mine?.timetable.flatMap { Schedule.build($0, now: at) }, settings: configuration)
        }
        return Timeline(entries: entries, policy: .atEnd)
    }

    private func entry(_ at: Date, _ settings: TimesWidgetSettings) -> TimesEntry {
        let mine = Kept.mine()
        return TimesEntry(date: at, mine: mine, view: mine?.timetable.flatMap { Schedule.build($0, now: at) }, settings: settings)
    }
}

private let timesLink = URL(string: "https://www.kimonolabs.dev/times")!

// MARK: The three widgets

struct NextPrayerWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "app.kimono.prayer.next", intent: TimesWidgetSettings.self, provider: TimesProvider()) { entry in
            NextPrayerView(entry: entry)
        }
        .configurationDisplayName("Next prayer")
        .description("The countdown to the next prayer, in the sky as it is now.")
        .supportedFamilies([.systemSmall])
        .contentMarginsDisabled()
    }
}

struct TodayPrayerWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "app.kimono.prayer.today", intent: TimesWidgetSettings.self, provider: TimesProvider()) { entry in
            TodayPrayerView(entry: entry)
        }
        .configurationDisplayName("Today's prayers")
        .description("The countdown, the day's arc and the five prayers.")
        .supportedFamilies([.systemMedium, .systemLarge])
        .contentMarginsDisabled()
    }
}

struct StripPrayerWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "app.kimono.prayer.strip", intent: TimesWidgetSettings.self, provider: TimesProvider()) { entry in
            StripPrayerView(entry: entry)
        }
        .configurationDisplayName("Prayer line")
        .description("The countdown on the Lock Screen, and what comes after it.")
        .supportedFamilies([.accessoryRectangular, .accessoryInline])
    }
}

// MARK: Shared pieces

/// The painted ground, opening Times when pressed, with what's written on it in front.
private struct Painted<Content: View>: View {
    let entry: TimesEntry
    let palette: Palette
    let horizon: (CGSize) -> Double
    var arc: ((CGSize) -> Arc?)? = nil
    var mosque: ((CGSize) -> Double?)? = nil
    @ViewBuilder let content: (CGSize) -> Content

    var body: some View {
        GeometryReader { geo in
            content(geo.size).frame(width: geo.size.width, height: geo.size.height, alignment: .topLeading)
        }
        .containerBackground(for: .widget) {
            GeometryReader { geo in
                SceneView(palette: palette, view: entry.view, horizon: horizon(geo.size), arc: arc?(geo.size), mosqueAt: mosque?(geo.size))
            }
        }
        .widgetURL(timesLink)
    }
}

/// The palette the entry's look and the phone's light or dark give.
private struct Looking<Content: View>: View {
    let entry: TimesEntry
    @ViewBuilder let content: (Palette) -> Content
    @Environment(\.colorScheme) private var scheme
    var body: some View { content(palette(entry.settings.look, entry.view, night: scheme == .dark)) }
}

private func face(_ size: Double, _ p: Palette, _ weight: Font.Weight = .medium) -> Font {
    .system(size: size, weight: weight, design: p.mono ? .monospaced : .default)
}

/// The countdown: the prayer's name large, how long beneath it in the accent.
private struct Countdown: View {
    let entry: TimesEntry, view: ScheduleView, p: Palette, big: Double, small: Double
    var body: some View {
        let (what, howLong) = Presentation.titleParts(view, entry.mode)
        VStack(alignment: .leading, spacing: 0) {
            Text(what).font(face(big * entry.scale, p)).foregroundStyle(p.ink).lineLimit(1)
            if !howLong.isEmpty { Text(howLong).font(face(small * entry.scale, p)).foregroundStyle(p.accent).lineLimit(1) }
        }
    }
}

private struct PlaceName: View {
    let entry: TimesEntry, p: Palette
    var body: some View {
        Text(entry.mine?.place?.name ?? "").font(.system(size: 11.5 * entry.scale, weight: .medium)).foregroundStyle(p.muted).lineLimit(1)
    }
}

private struct Empty: View {
    let entry: TimesEntry, p: Palette
    var body: some View {
        HStack(spacing: 8) {
            Image(systemName: "moon.fill").font(.system(size: 15)).foregroundStyle(p.accent)
            Text(entry.mine?.place == nil ? "Choose your place in Times" : "Open Times to refresh")
                .font(.system(size: 13 * entry.scale)).foregroundStyle(p.muted).lineLimit(2)
        }
        .padding(.horizontal, 14).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }
}

private func iqamaWord(_ prayer: Prayer, _ h24: Bool) -> String? {
    prayer.iqamaAfter.map { "+\($0)" } ?? prayer.iqama.map { Presentation.short($0, h24) }
}

// MARK: Small: the countdown in the sky, the prayer it counts to written on the land

struct NextPrayerView: View {
    let entry: TimesEntry
    private let band = 30.0

    var body: some View {
        Looking(entry: entry) { p in
            if let view = entry.view {
                Painted(entry: entry, palette: p, horizon: { $0.height - band }, arc: { s in Arc(x0: 14, x1: s.width - 14, peak: max(86, (s.height - band) * 0.4)) }, mosque: { $0.width * 0.5 }) { size in
                    VStack(alignment: .leading, spacing: 0) {
                        VStack(alignment: .leading, spacing: 0) {
                            PlaceName(entry: entry, p: p)
                            Countdown(entry: entry, view: view, p: p, big: 24, small: 14)
                        }
                        .padding(.horizontal, 14).padding(.top, 12)
                        Spacer(minLength: 0)
                        named(view, p, wide: size.width >= 150).frame(height: band).padding(.horizontal, 14)
                    }
                }
            } else {
                Painted(entry: entry, palette: p, horizon: { $0.height }) { _ in Empty(entry: entry, p: p) }
            }
        }
    }

    /// The one the countdown names: Sunrise, say, though it's not a prayer.
    @ViewBuilder private func named(_ view: ScheduleView, _ p: Palette, wide: Bool) -> some View {
        let h24 = Presentation.h24
        let name = Presentation.titleParts(view, entry.mode).0
        let prayer = ([view.current, view.next].compactMap { $0 } + view.today).first { $0.name == name }
        HStack(spacing: 0) {
            if let prayer {
                Text("\(prayer.name) \(Presentation.clock(prayer.time, h24))").font(face(12.5 * entry.scale, p)).foregroundStyle(p.onLand).lineLimit(1)
                if entry.settings.iqama, wide, let iqama = iqamaWord(prayer, h24) {
                    Spacer(minLength: 4)
                    Text("Iqama \(iqama)").font(face(11.5 * entry.scale, p, .regular)).foregroundStyle(p.onLandMuted).lineLimit(1)
                }
            }
            Spacer(minLength: 0)
        }
    }
}

// MARK: Medium and large: the countdown in the sky, the day's arc beside it, the five prayers along the land

struct TodayPrayerView: View {
    let entry: TimesEntry

    var body: some View {
        Looking(entry: entry) { p in
            if let view = entry.view {
                let iqama = entry.settings.iqama && view.today.contains { $0.iqama != nil }
                let footer = footer(view)
                let band = { (s: CGSize) -> Double in
                    (iqama ? 58 : 46) * min(entry.scale, 1.1) + (s.height >= 210 && footer != nil ? 30 : 0) + 8
                }
                Painted(entry: entry, palette: p, horizon: { $0.height - band($0) },
                        arc: { s in Arc(x0: s.width * 0.44, x1: s.width - 14, peak: max(14, (s.height - band(s)) * 0.2)) },
                        mosque: { $0.width * 0.63 }) { size in
                    VStack(alignment: .leading, spacing: 0) {
                        VStack(alignment: .leading, spacing: 0) {
                            PlaceName(entry: entry, p: p)
                            Countdown(entry: entry, view: view, p: p, big: 26, small: 15)
                        }
                        .padding(.horizontal, 16).padding(.top, 14)
                        Spacer(minLength: 0)
                        VStack(spacing: 6) {
                            strip(view, p, iqama: iqama)
                            if size.height >= 210, let footer {
                                Text(footer).font(face(11 * entry.scale, p, .regular)).foregroundStyle(p.onLandMuted).lineLimit(1).frame(maxWidth: .infinity)
                            }
                        }
                        .frame(height: band(size) - 14).padding(.horizontal, 8).padding(.top, 8).padding(.bottom, 6)
                    }
                }
            } else {
                Painted(entry: entry, palette: p, horizon: { $0.height }) { _ in Empty(entry: entry, p: p) }
            }
        }
    }

    private func footer(_ view: ScheduleView) -> String? {
        let h24 = Presentation.h24, m = view.milestones
        let clock = { (at: Date) in Presentation.short(Schedule.time(at, view.timezone), h24) }
        var bits: [String] = []
        if !view.jumua.isEmpty { bits.append("Jumu'a " + view.jumua.map { Presentation.short($0, h24) }.joined(separator: " · ")) }
        if entry.settings.night { bits.append("Midnight \(clock(m.midnight))"); bits.append("Last third \(clock(m.lastThird))") }
        return bits.isEmpty ? nil : bits.joined(separator: "   ·   ")
    }

    /// The five side by side on the land: name, adhan, iqama. The open one sits on a plate; the past ones fade.
    private func strip(_ view: ScheduleView, _ p: Palette, iqama: Bool) -> some View {
        let h24 = Presentation.h24
        let prayers = Presentation.displayPrayers(view)
        let lit = prayers.first { $0.id == view.current?.id } ?? prayers.first { $0.id == view.next?.id }
        return HStack(spacing: 0) {
            ForEach(prayers, id: \.id) { prayer in
                let on = prayer.id == lit?.id
                let past = !on && (prayer.end.map { $0 <= view.now } ?? false)
                let ink = on ? p.onPlate : past ? p.onLand.opacity(0.45) : p.onLand
                let soft = on ? p.onPlate.opacity(0.72) : past ? p.onLand.opacity(0.4) : p.onLandMuted
                VStack(spacing: 0) {
                    Text(prayer.name).font(.system(size: 10.5 * entry.scale, weight: .medium)).foregroundStyle(soft)
                    Text(Presentation.short(prayer.time, h24)).font(face(16 * entry.scale, p, on ? .bold : .medium)).foregroundStyle(ink)
                    if iqama { Text(iqamaWord(prayer, h24) ?? " ").font(face(10.5 * entry.scale, p, .regular)).foregroundStyle(soft) }
                }
                .lineLimit(1).minimumScaleFactor(0.8)
                .padding(.vertical, 4).frame(maxWidth: .infinity)
                .background(on ? p.plate : .clear, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
            }
        }
    }
}

// MARK: Lock Screen: the countdown, then what comes after it

struct StripPrayerView: View {
    let entry: TimesEntry
    @Environment(\.widgetFamily) private var family

    var body: some View {
        Group {
            if let view = entry.view {
                let (what, howLong) = Presentation.titleParts(view, entry.mode)
                if family == .accessoryInline {
                    Text(howLong.isEmpty ? what : "\(what) \(howLong)")
                } else {
                    let h24 = Presentation.h24
                    let ahead = Presentation.displayPrayers(view).filter { $0.start > view.now && $0.name != what }.prefix(2)
                    VStack(alignment: .leading, spacing: 1) {
                        Text(what).font(.headline).widgetAccentable().lineLimit(1)
                        if !howLong.isEmpty { Text(howLong).font(.subheadline).lineLimit(1) }
                        if !ahead.isEmpty {
                            Text(ahead.map { "\($0.name) \(Presentation.short($0.time, h24))" }.joined(separator: " · ")).font(.caption).foregroundStyle(.secondary).lineLimit(1)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
            } else {
                Text(entry.mine?.place == nil ? "Choose your place in Times" : "Open Times to refresh").font(.caption)
            }
        }
        .containerBackground(for: .widget) { Color.clear }
        .widgetURL(timesLink)
    }
}
