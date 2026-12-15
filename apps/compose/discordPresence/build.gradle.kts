plugins {
    alias(libs.plugins.kotlin.multiplatform)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.android.kmp.library)
}

/*
 * Discord, linked to the Kimono account, for Kimono (Music) and Kimono Watch alike: the server sets
 * the status from what plays anywhere, so this only shows the link and changes it.
 */
kotlin {
    android {
        namespace = "app.kimono.presence"
        compileSdk = 37
        minSdk = 26
    }
    iosArm64()
    iosSimulatorArm64()
    jvm("desktop")

    sourceSets {
        commonMain.dependencies {
            implementation(libs.serialization.json)
            api("org.jetbrains.kotlinx:kotlinx-coroutines-core:1.11.0")
        }
    }
}
