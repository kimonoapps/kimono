import WidgetKit

/// Times' widgets (KimonoWidgets), told to read the kept timetable again. Its own file: in Host.swift, importing WidgetKit hides PhotosUI's picker types from xtool's SDK.
enum TimesWidgets {
    static func reload() { WidgetCenter.shared.reloadAllTimelines() }
}
