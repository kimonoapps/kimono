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
/* Kimono Watch: its own app, so the main one gains nothing from the player. */
include(":watchShared", ":watchDesktop")
if (!desktopOnly) include(":watchAndroid")
