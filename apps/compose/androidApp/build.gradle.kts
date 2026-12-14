import java.io.File

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.compose.compiler)
}

/* The Kimono signing key, kept outside the repo (see apps/compose/README.md). */
val kimonoKey = File(System.getProperty("user.home"), ".config/kimono/android-release.jks")
val kimonoKeyPassword = File(kimonoKey.parentFile, "android-release.password").takeIf { it.exists() }?.readText()?.trim()
/* -PkimonoLocalTest lets a test build reach a Portal on this machine over http. */
val localTest = providers.gradleProperty("kimonoLocalTest").isPresent
/* Discord's Social SDK when it's been fetched (scripts/discord-sdk.sh): Discord sign-in for your status; else only through the Discord app (:discord). */
val discordSdk = rootProject.findProject(":discordSdk") != null

android {
    namespace = "app.kimono.android"
    compileSdk = 37
    defaultConfig {
        applicationId = "app.kimono.compose"
        minSdk = 26
        targetSdk = 36
        /* Each published build needs a higher number: pass -PkimonoBuild=N and -PkimonoVersion=x.y.z when building one. */
        versionCode = (findProperty("kimonoBuild") as String?)?.toInt() ?: 1
        versionName = (findProperty("kimonoVersion") as String?) ?: "0.1.0"
        manifestPlaceholders["cleartext"] = localTest.toString()
        /* Discord's sign-in comes back to Discord's default; Watch has its own (WATCH_DISCORD_SCHEME). */
        manifestPlaceholders["discordScheme"] = "discord-1580036008488214531"
    }
    signingConfigs {
        create("kimono") {
            if (kimonoKeyPassword != null) {
                storeFile = kimonoKey
                storePassword = kimonoKeyPassword
                keyAlias = "kimono"
                keyPassword = kimonoKeyPassword
            }
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = if (kimonoKeyPassword != null) signingConfigs.getByName("kimono") else signingConfigs.getByName("debug")
        }
    }
    buildFeatures { compose = true }
    sourceSets.getByName("main").kotlin.directories.add(if (discordSdk) "src/discordSdk/kotlin" else "src/discordApp/kotlin")
}

dependencies {
    implementation(project(":shared"))
    implementation(project(if (discordSdk) ":discordSdk" else ":discord"))
    implementation(libs.activity.compose)
    implementation(libs.browser)
    implementation(libs.work)
    implementation(libs.glance.appwidget)
    implementation(libs.kotlinx.datetime)
    implementation(libs.ktor.okhttp)
    implementation(libs.compose.ui)
    implementation(libs.material3)
    /* Videos from chats and Drive play here, streamed, instead of in another app. */
    implementation(libs.media3.exoplayer)
    implementation(libs.media3.ui)
}
