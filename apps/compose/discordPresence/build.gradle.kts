plugins {
    alias(libs.plugins.kotlin.multiplatform)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.android.kmp.library)
}

/*
 * Your Discord status through Discord's Social SDK, for Kimono (Music) and Kimono Watch alike: the
 * Discord sign-in, its tokens and what's sent. Each app adds the SDK itself: on Android the
 * :discordSdk module, on the iPhone the C layer compiled in here when the SDK has been fetched
 * (scripts/discord-sdk.sh). Without it this is a few classes and no status.
 */
kotlin {
    android {
        namespace = "app.kimono.presence"
        compileSdk = 37
        minSdk = 26
    }
    val discordSdk = rootProject.file("vendor/discord-social-sdk/include/cdiscord.h").exists()
    listOf(iosArm64(), iosSimulatorArm64()).forEach { target ->
        if (discordSdk) target.compilations.getByName("main").cinterops.create("discord") {
            definitionFile.set(project.file("src/nativeInterop/cinterop/discord.def"))
            includeDirs(rootProject.file("discordSdk/src/main/cpp"), rootProject.file("vendor/discord-social-sdk/include"))
        }
    }
    /* Kimono Watch's desktop app has its own route to Discord (watchDesktop); this only has to compile there. */
    jvm("desktop")

    sourceSets {
        commonMain.dependencies {
            implementation(libs.serialization.json)
            api("org.jetbrains.kotlinx:kotlinx-coroutines-core:1.11.0")
        }
        iosMain.get().kotlin.srcDir(if (discordSdk) "src/iosSdk/kotlin" else "src/iosNone/kotlin")
    }
}
