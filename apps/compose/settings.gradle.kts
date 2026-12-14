rootProject.name = "kimono-compose"

pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositories {
        google()
        mavenCentral()
    }
}

/* -PdesktopOnly: Kimono Watch's desktop app alone, on a machine with no Android SDK (watchDesktop/packaging/build-arch.sh). */
val desktopOnly = providers.gradleProperty("desktopOnly").isPresent
if (!desktopOnly) include(":shared", ":androidApp")
/* Discord status on Android, for Music and Watch alike: a few kilobytes, so both apps can carry it. */
if (!desktopOnly) include(":discord")
/* Discord's Social SDK, with its Discord sign-in, when it's been fetched (scripts/discord-sdk.sh); both Android apps then use it instead of :discord. */
if (!desktopOnly && file("vendor/discord-social-sdk/android/discord_partner_sdk.jar").exists()) include(":discordSdk")
/* Your Discord status with a Discord sign-in, shared by Kimono and Kimono Watch (the iPhone's SDK is compiled in when fetched). */
include(":discordPresence")
/* Compose helpers both apps use, so they behave alike (the keyboard put away the same ways). */
include(":sharedUi")
/* Kimono Watch: its own app, so the main one gains nothing from the player. */
include(":watchShared", ":watchDesktop")
if (!desktopOnly) include(":watchAndroid")
