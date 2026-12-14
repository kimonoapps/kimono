plugins {
    alias(libs.plugins.kotlin.multiplatform)
    alias(libs.plugins.compose.compiler)
    alias(libs.plugins.compose)
    alias(libs.plugins.android.kmp.library)
}

/*
 * Compose helpers Kimono and Kimono Watch both use, so the two apps behave alike: for now the
 * keyboard, put away the ways people expect (Keyboard.kt). Its package is app.kimono.ui, as
 * when it lived in the Kimono app, so callers there didn't change.
 */
kotlin {
    android {
        namespace = "app.kimono.sharedui"
        compileSdk = 37
        minSdk = 26
    }
    iosArm64()
    iosSimulatorArm64()
    /* Kimono Watch's desktop app uses Watch's screens, so this compiles there too. */
    jvm("desktop")

    sourceSets {
        commonMain.dependencies {
            implementation(libs.compose.runtime)
            implementation(libs.compose.foundation)
            implementation(libs.compose.ui)
        }
    }
}
