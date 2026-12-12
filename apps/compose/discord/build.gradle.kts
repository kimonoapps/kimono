/* Discord status on Android, shared by Kimono (Music) and Kimono Watch. */
plugins {
    alias(libs.plugins.android.library)
}

android {
    namespace = "app.kimono.discord"
    compileSdk = 37
    defaultConfig { minSdk = 26 }
    buildFeatures { aidl = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_21
        targetCompatibility = JavaVersion.VERSION_21
    }
}
