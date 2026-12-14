import org.jetbrains.kotlin.gradle.plugin.mpp.apple.XCFramework

plugins {
    alias(libs.plugins.kotlin.multiplatform)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.compose.compiler)
    alias(libs.plugins.compose)
    alias(libs.plugins.android.kmp.library)
}

/*
 * Kimono Watch's shared half, in Compose Multiplatform: the Watch API client,
 * signing in, the view models, the theme and ink, and the phone screens with
 * the player's controls, and the TV's 10-foot screens. The Android app adds
 * ExoPlayer and the device's capabilities; the iPhone and desktop apps add
 * libmpv the same way.
 */
kotlin {
    android {
        namespace = "app.kimono.watch.shared"
        compileSdk = 37
        minSdk = 26
        androidResources { enable = true }
    }
    /*
     * Kimono Watch for iPhone and iPad links this as a framework; watchIos/ builds it from Xcode.
     * It is also packed as WatchShared.xcframework (`:watchShared:assembleWatchSharedReleaseXCFramework`,
     * macOS only) for builds without Xcode, such as a local xtool build on Linux.
     */
    val xcframework = XCFramework("WatchShared")
    /* -PkimonoDeviceXcframework packs the iPhone's half alone: half the linking, for a build that has no simulator. */
    val deviceOnly = providers.gradleProperty("kimonoDeviceXcframework").isPresent
    listOf(iosArm64(), iosSimulatorArm64()).forEach { target ->
        target.binaries.framework {
            baseName = "WatchShared"
            isStatic = true
            if (!deviceOnly || target.name == "iosArm64") xcframework.add(this)
        }
    }

    /* Kimono Watch on a desktop (Linux first): watchDesktop/ adds the window, libmpv and controllers. */
    jvm("desktop")

    sourceSets {
        commonMain.dependencies {
            api(libs.compose.runtime)
            api(libs.compose.foundation)
            api(libs.compose.ui)
            api(libs.compose.resources)
            api(libs.compose.backhandler)
            api(libs.material3)
            api(libs.lifecycle.viewmodel)
            api(libs.lifecycle.runtime)
            api(libs.coil.compose)
            implementation(libs.coil.ktor)
            implementation(libs.ktor.core)
            api(libs.serialization.json)
            api("org.jetbrains.kotlinx:kotlinx-coroutines-core:1.11.0")
            /* "Watching …" on Discord with a Discord sign-in; the iPhone's SDK is compiled in there when it's been fetched. */
            api(project(":discordPresence"))
            /* What the Kimono app uses too: the keyboard put away the same ways. */
            implementation(project(":sharedUi"))
        }
        androidMain.dependencies {
            implementation(libs.ktor.okhttp)
        }
        iosMain.dependencies {
            implementation(libs.ktor.darwin)
        }
        val desktopMain by getting {
            dependencies {
                implementation(libs.ktor.okhttp)
                api("org.jetbrains.kotlinx:kotlinx-coroutines-swing:1.11.0")
            }
        }
    }
}

compose.resources {
    publicResClass = true
    packageOfResClass = "app.kimono.watch.resources"
}
