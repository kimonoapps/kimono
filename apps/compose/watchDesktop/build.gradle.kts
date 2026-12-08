import org.jetbrains.compose.desktop.application.dsl.TargetFormat

plugins {
    alias(libs.plugins.kotlin.jvm)
    alias(libs.plugins.compose.compiler)
    alias(libs.plugins.compose)
    alias(libs.plugins.kotlin.serialization)
}

/*
 * Kimono Watch on a desktop (Linux first, macOS for trying it): the shared
 * app in a window, libmpv drawing the picture, and SDL3 reading controllers.
 * Picking up a controller turns it into the TV app, full screen. Both
 * libraries come from the system (pacman's mpv and sdl3; Homebrew's on a Mac).
 * Packaging: packaging/arch/PKGBUILD wraps createDistributable for Arch and CachyOS.
 */

kotlin { jvmToolchain(21) }

dependencies {
    implementation(project(":watchShared"))
    implementation(compose.desktop.currentOs)
    implementation(libs.ktor.okhttp)
    implementation("net.java.dev.jna:jna:5.19.1")
    /* The sign-in QR code, as on the TV. */
    implementation("com.google.zxing:core:3.5.3")
}

val appVersion = (findProperty("kimonoVersion") as String?) ?: "0.1.0"

compose.desktop {
    application {
        mainClass = "app.kimono.watch.desktop.MainKt"
        jvmArgs += listOf("-Dkimono.version=$appVersion", "-Xmx1g")
        /* ./gradlew :watchDesktop:run -PappArgs=--tv */
        (findProperty("appArgs") as String?)?.let { args += it.split(' ') }
        nativeDistributions {
            targetFormats(TargetFormat.Rpm, TargetFormat.Deb, TargetFormat.Dmg)
            packageName = "kimono-watch"
            packageVersion = appVersion
            description = "Kimono Watch"
            vendor = "Kimono"
            includeAllModules = true
            linux { iconFile.set(project.file("packaging/kimono-watch.png")) }
        }
    }
}

/* Steam's artwork (cover, capsule, hero, logo, icon), drawn by the app's own Compose into packaging/steam/. */
tasks.register<JavaExec>("steamArt") {
    classpath = sourceSets["main"].runtimeClasspath
    mainClass.set("app.kimono.watch.desktop.SteamArtKt")
    args(layout.projectDirectory.dir("packaging/steam").asFile.absolutePath)
    systemProperty("java.awt.headless", "true")
}
