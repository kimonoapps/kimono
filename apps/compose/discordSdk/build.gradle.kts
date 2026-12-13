/*
 * Discord's Social SDK for the Android apps (Kimono and Kimono Watch): your status with a Discord sign-in, or through the
 * Discord app when it's on the phone. The SDK itself comes from vendor/discord-social-sdk
 * (scripts/discord-sdk.sh), 64-bit phones only; settings.gradle.kts includes this module only then.
 * The same C (src/main/cpp) is what the iPhone app calls.
 */
plugins {
    alias(libs.plugins.android.library)
}

val sdk = rootProject.file("vendor/discord-social-sdk")

android {
    namespace = "app.kimono.discordsdk"
    compileSdk = 37
    ndkVersion = "28.2.13676358"
    defaultConfig {
        minSdk = 26
        externalNativeBuild { cmake { arguments += "-DDISCORD_SDK=${sdk.absolutePath}"; abiFilters += "arm64-v8a" } }
    }
    externalNativeBuild { cmake { path = file("src/main/cpp/CMakeLists.txt") } }
    /* Kimono Watch shrinks its release build: the SDK and this module are called from C, by name. */
    defaultConfig { consumerProguardFiles("consumer-rules.pro") }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_21
        targetCompatibility = JavaVersion.VERSION_21
    }
}

dependencies {
    api(project(":discordPresence"))
    api(files(sdk.resolve("android/discord_partner_sdk.jar"), sdk.resolve("android/libwebrtc.jar")))
    /* Discord's sign-in opens in a Custom Tab when the Discord app isn't there. */
    implementation(libs.browser)
}
