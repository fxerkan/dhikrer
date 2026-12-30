import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}

// Same gitignored keystore.properties as the phone app: the Wear OS Data Layer only
// connects a watch app and a phone app that share the applicationId AND the signing key.
val keystoreProps = Properties().apply {
    val f = rootProject.file("keystore.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}

android {
    namespace = "com.fxerkan.zikirci.wear"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.fxerkan.dhikrer"
        minSdk = 30 // Wear OS 3+
        targetSdk = 36
        // versionName follows the phone app (CLAUDE.md "Versioning").
        // versionCode = 100000 + phone versionCode: Play needs a distinct code per form factor.
        versionCode = 100020
        versionName = "2.0.4"
    }

    signingConfigs {
        create("release") {
            storeFile = rootProject.file(keystoreProps.getProperty("storeFile") ?: "zikirci-release.jks")
            storePassword = keystoreProps.getProperty("storePassword") ?: ""
            keyAlias = keystoreProps.getProperty("keyAlias") ?: ""
            keyPassword = keystoreProps.getProperty("keyPassword") ?: ""
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = true // R8, see app/build.gradle.kts
            isShrinkResources = true
            signingConfig = signingConfigs.getByName("release")
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"))
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    buildFeatures { compose = true }
}

dependencies {
    implementation(platform("androidx.compose:compose-bom:2024.12.01"))
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.wear.compose:compose-material:1.4.1")
    implementation("androidx.wear.compose:compose-foundation:1.4.1")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.core:core-splashscreen:1.2.0")
    implementation("androidx.wear:wear-input:1.1.0")
    implementation("com.google.android.gms:play-services-wearable:19.0.0")
    // play-services pulls an old Fragment; lint stops the release build below 1.3.0
    constraints { implementation("androidx.fragment:fragment:1.8.5") }
    testImplementation("junit:junit:4.13.2")
}
