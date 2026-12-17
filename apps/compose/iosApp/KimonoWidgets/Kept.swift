import Foundation
import Security

/*
 * The place and timetable the app keeps (Prayers.KEY in the shared app), read
 * from the Keychain group the app, the Files extension and these widgets
 * share. The app keeps it there each time it fetches; Host.keep tells WidgetKit.
 */
enum Kept {
    static let key = "kimono.prayer"

    static func mine() -> PrayerMine? {
        guard let text = read(key), let data = text.data(using: .utf8) else { return nil }
        return try? JSONDecoder().decode(PrayerMine.self, from: data)
    }

    /// With no group named, the Keychain looks through every group the extension may read: the shared one in a signed build.
    private static func read(_ key: String) -> String? {
        let q: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "app.kimono", kSecAttrAccount as String: key,
            kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne,
        ]
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let data = out as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }
}
