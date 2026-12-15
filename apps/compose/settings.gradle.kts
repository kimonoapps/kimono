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
/* Discord linked to the Kimono account, shared by Kimono and Kimono Watch (the server sets the status). */
include(":discordPresence")
/* Compose helpers both apps use, so they behave alike (the keyboard put away the same ways). */
include(":sharedUi")
/* Kimono Watch: its own app, so the main one gains nothing from the player. */
include(":watchShared", ":watchDesktop")
if (!desktopOnly) include(":watchAndroid")
