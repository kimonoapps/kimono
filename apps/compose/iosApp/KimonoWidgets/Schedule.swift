import Foundation

/*
 * 礼 Today's prayers for the widgets, worked out on the phone from the timetable
 * the app keeps, so they count on without a connection. A port of the shared
 * app's ScheduleBuilder and Presentation (shared/…/prayer/Schedule.kt): each
 * prayer ends where the next begins, Isha at Islamic midnight (halfway from
 * Maghrib to the next Fajr), and the night is split into its midnight and
 * last third. Keep the two in step.
 */

// MARK: What the app keeps (shared/…/prayer/Prayer.kt)

struct PrayerPlace: Codable { let id: String; let kind: String; let name: String; let detail: String? }

struct PrayerDay: Codable {
    let date: String
    let times: [String]
    let iqama: [String?]?
    let jumua: [String]?
    let iqamaAfter: [Int?]?
}

struct Timetable: Codable { let place: PrayerPlace; let timezone: String; let days: [PrayerDay] }

struct PrayerMine: Codable { let place: PrayerPlace?; let timetable: Timetable? }

// MARK: The day, worked out

struct Prayer {
    let name: String
    /// HH:MM on the place's clock.
    let time: String
    let start: Date
    let isSunrise: Bool
    var end: Date? = nil
    var iqama: String? = nil
    var iqamaAt: Date? = nil
    var iqamaAfter: Int? = nil
    var id: String { "\(name):\(Int(start.timeIntervalSince1970))" }
}

struct NightMilestones {
    let midnight: Date, lastThird: Date, fajr: Date, sunrise: Date
    let active: Bool
    let phase: NightPhase?
    let maghrib: Date, isha: Date
}

enum NightPhase { case midnight, lastThird, sunrise }

struct ScheduleView {
    let today: [Prayer]
    let next: Prayer?
    let current: Prayer?
    let milestones: NightMilestones
    let now: Date
    let timezone: String
    /// Jumu'a on a Friday, else empty.
    let jumua: [String]
}

enum TitleMode { case nextPrayer, timeLeft }

enum Schedule {
    static let names = ["Fajr", "Sunrise", "Dhuhr", "Asr", "Maghrib", "Isha"]

    private static func calendar(_ zone: TimeZone) -> Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = zone
        return c
    }

    private static func key(_ date: Date, _ cal: Calendar) -> String {
        let d = cal.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", d.year ?? 0, d.month ?? 0, d.day ?? 0)
    }

    /// Nil when the timetable doesn't cover yesterday, today and tomorrow, or its zone is unknown.
    static func build(_ timetable: Timetable, now: Date) -> ScheduleView? {
        guard let zone = TimeZone(identifier: timetable.timezone) else { return nil }
        let cal = calendar(zone)
        let today = cal.startOfDay(for: now)
        let dates = [-1, 0, 1].compactMap { cal.date(byAdding: .day, value: $0, to: today) }
        guard dates.count == 3 else { return nil }
        var byDate: [String: PrayerDay] = [:]
        for day in timetable.days { byDate[day.date] = day }
        var schedules: [[Prayer]] = []
        for date in dates {
            guard let day = byDate[key(date, cal)], let prayers = prayers(day, date, cal) else { return nil }
            schedules.append(prayers)
        }
        struct Night { let start: Date, end: Date, midnight: Date, lastThird: Date }
        var nights: [Night] = []
        for index in 0...1 {
            let start = schedules[index][4].start, end = schedules[index + 1][0].start
            let duration = end.timeIntervalSince(start)
            if duration <= 0 { return nil }
            nights.append(Night(start: start, end: end, midnight: start + duration / 2, lastThird: start + duration * 2 / 3))
        }
        for day in 0...1 {
            for index in schedules[day].indices where !schedules[day][index].isSunrise {
                schedules[day][index].end = index == 5 ? nights[day].midnight : schedules[day][index + 1].start
            }
        }
        let todays = schedules[1]
        let next = (todays + schedules[2]).first { !$0.isSunrise && $0.start > now }
        let current = (schedules[0] + schedules[1]).first { !$0.isSunrise && $0.start <= now && now < ($0.end ?? $0.start) }
        let cycle = now < schedules[1][1].start ? 0 : 1
        let night = nights[cycle]
        let sunrise = schedules[cycle + 1][1].start
        let active = now >= schedules[cycle][5].start && now < sunrise
        let phase: NightPhase? = !active ? nil : now < night.midnight ? .midnight : now < night.lastThird ? .lastThird : .sunrise
        let friday = cal.component(.weekday, from: now) == 6
        return ScheduleView(
            today: todays, next: next, current: current,
            milestones: NightMilestones(midnight: night.midnight, lastThird: night.lastThird, fajr: night.end, sunrise: sunrise, active: active, phase: phase, maghrib: night.start, isha: schedules[cycle][5].start),
            now: now, timezone: timetable.timezone,
            jumua: friday ? (byDate[key(today, cal)]?.jumua ?? []) : []
        )
    }

    /// HH:MM on the place's clock.
    static func time(_ instant: Date, _ timezone: String) -> String {
        let cal = calendar(TimeZone(identifier: timezone) ?? .gmt)
        let t = cal.dateComponents([.hour, .minute], from: instant)
        return String(format: "%02d:%02d", t.hour ?? 0, t.minute ?? 0)
    }

    private static func hm(_ text: String) -> (Int, Int)? {
        let parts = text.split(separator: ":")
        guard parts.count == 2, let h = Int(parts[0]), let m = Int(parts[1]), (0...23).contains(h), (0...59).contains(m) else { return nil }
        return (h, m)
    }

    private static func prayers(_ day: PrayerDay, _ date: Date, _ cal: Calendar) -> [Prayer]? {
        guard day.times.count >= 6 else { return nil }
        let d = cal.dateComponents([.year, .month, .day], from: date)
        func at(_ h: Int, _ m: Int) -> Date? { cal.date(from: DateComponents(year: d.year, month: d.month, day: d.day, hour: h, minute: m)) }
        var out: [Prayer] = []
        for (index, name) in names.enumerated() {
            let text = day.times[index]
            guard let (h, m) = hm(text), let start = at(h, m) else { return nil }
            /* The iqama list runs Fajr, Dhuhr, Asr, Maghrib, Isha: no sunrise. */
            let slot = index == 0 ? 0 : index - 1
            let iqama: String? = index == 1 ? nil : day.iqama.flatMap { slot < $0.count ? $0[slot] : nil }
            let after: Int? = iqama == nil ? nil : day.iqamaAfter.flatMap { slot < $0.count ? $0[slot] : nil }
            var iqamaAt: Date? = nil
            if let iqama, let (ih, im) = hm(iqama), let t = at(ih, im) { iqamaAt = t < start ? t + 86_400 : t }
            out.append(Prayer(name: name, time: text.count == 4 ? "0" + text : text, start: start, isSunrise: index == 1, iqama: iqama, iqamaAt: iqamaAt, iqamaAfter: after))
        }
        return out
    }
}

/// How things are said, the same as on the Times screen.
enum Presentation {
    /// Minutes rounded up, at least one: "45min", "1h05min".
    static func remaining(_ until: Date, _ now: Date) -> String {
        let minutes = max(1, Int((until.timeIntervalSince(now) / 60).rounded(.up)))
        return minutes >= 60 ? "\(minutes / 60)h\(String(format: "%02d", minutes % 60))min" : "\(minutes)min"
    }

    /// In time-left mode, the open prayer and how long it has left; otherwise the next event.
    static func panelTitle(_ view: ScheduleView, _ mode: TitleMode) -> String {
        let m = view.milestones, now = view.now
        if mode == .timeLeft, let current = view.current, let end = current.end, now < end { return "\(current.name), \(remaining(end, now)) left" }
        if m.active && now < m.midnight { return "Midnight in \(remaining(m.midnight, now))" }
        if m.active && now < m.lastThird { return "Last third in \(remaining(m.lastThird, now))" }
        if m.active && now < m.fajr { return "Fajr in \(remaining(m.fajr, now))" }
        if m.active { return "Sunrise in \(remaining(m.sunrise, now))" }
        guard let next = view.next else { return "" }
        return "\(next.name) in \(remaining(next.start, now))"
    }

    /// The title in two: what ("Isha") and how long ("in 1h05min" or "1h05min left").
    static func titleParts(_ view: ScheduleView, _ mode: TitleMode) -> (String, String) {
        let title = panelTitle(view, mode)
        if title.hasSuffix(" left"), let comma = title.range(of: ", ") { return (String(title[..<comma.lowerBound]), String(title[comma.upperBound...])) }
        if let at = title.range(of: " in ") { return (String(title[..<at.lowerBound]), String(title[title.index(after: at.lowerBound)...])) }
        return (title, "")
    }

    /// Overnight, the open prayer replaces today's row of the same name instead of adding a row.
    static func displayPrayers(_ view: ScheduleView) -> [Prayer] {
        view.today.filter { !$0.isSunrise }.map { prayer in
            if let current = view.current, current.name == prayer.name, !view.today.contains(where: { $0.id == current.id }) { return current }
            return prayer
        }
    }

    /// HH:MM as the phone shows times: as it is in 24-hour, "5:50 AM" otherwise.
    static func clock(_ hhmm: String, _ h24: Bool) -> String {
        if h24 { return hhmm }
        let parts = hhmm.split(separator: ":")
        let h = Int(parts.first ?? "0") ?? 0
        let m = parts.count > 1 ? String(parts[1]) : "00"
        return "\(h % 12 == 0 ? 12 : h % 12):\(m) \(h < 12 ? "AM" : "PM")"
    }

    /// The clock without AM or PM, where space is short.
    static func short(_ hhmm: String, _ h24: Bool) -> String {
        clock(hhmm, h24).replacingOccurrences(of: " AM", with: "").replacingOccurrences(of: " PM", with: "")
    }

    /// Whether the phone shows 24-hour times.
    static var h24: Bool { !(DateFormatter.dateFormat(fromTemplate: "j", options: 0, locale: .current) ?? "").contains("a") }
}
