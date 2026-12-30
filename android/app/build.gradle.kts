import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Signing secrets are read from a gitignored keystore.properties (Play best
// practice). Without it, release builds are unsigned — copy the template and fill in.
val keystoreProps = Properties().apply {
    val f = rootProject.file("keystore.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}

// Huawei watch link (Wear Engine) is built in only when android/huawei.properties
// exists (or -PhuaweiWatch); the release workflow has it for Google Play and AppGallery. See huawei/watch/README.md.
val huaweiProps = Properties().apply {
    val f = rootProject.file("huawei.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}
val huaweiWatch = rootProject.file("huawei.properties").exists() || project.hasProperty("huaweiWatch")

android {
    namespace = "com.fxerkan.zikirci"
    compileSdk = 36

    defaultConfig {
        // Store/package identity is dhikrer; code namespace stays zikirci.
        applicationId = "com.fxerkan.dhikrer"
        minSdk = 26
        targetSdk = 36
        // versionName = MAJOR.MINOR.PATCH (see CLAUDE.md "Versioning").
        // versionCode = monotonic build counter, +1 every release (Play Store requirement).
        versionCode = 20
        versionName = "2.0.4"
        resValue("string", "huawei_watch_pkg", huaweiProps.getProperty("watchPackage") ?: "com.fxerkan.dhikrer")
        resValue("string", "huawei_watch_fingerprint", huaweiProps.getProperty("watchFingerprint") ?: "")
        manifestPlaceholders["hmsAppId"] = huaweiProps.getProperty("hmsAppId") ?: ""
    }
    sourceSets {
        getByName("main") { if (huaweiWatch) java.srcDir("src/huawei/java") }
    }

    signingConfigs {
        create("release") {
            // Secrets live only in the gitignored keystore.properties — no fallbacks in VCS.
            storeFile = rootProject.file(keystoreProps.getProperty("storeFile") ?: "zikirci-release.jks")
            storePassword = keystoreProps.getProperty("storePassword") ?: ""
            keyAlias = keystoreProps.getProperty("keyAlias") ?: ""
            keyPassword = keystoreProps.getProperty("keyPassword") ?: ""
        }
    }
    buildTypes {
        // ./gradlew -PdevSuffix :app:installDebug puts a debug build next to the store app
        // (com.fxerkan.dhikrer.dev) so testing on a real phone never wipes its data.
        debug { if (project.hasProperty("devSuffix")) applicationIdSuffix = ".dev" }
        release {
            // R8: Google Play wants >= 25% optimized / obfuscated / shrunk code from February 2027.
            isMinifyEnabled = true
            isShrinkResources = true
            signingConfig = signingConfigs.getByName("release")
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    // assets under app/ (app.html + vendored libs) are large text — no compression needed to avoid issues
    // keep the 26 MB native lib compressed in the APK (~10 MB per ABI)
    packaging { jniLibs { useLegacyPackaging = true } }
    androidResources {
        noCompress += listOf("woff2")
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.webkit:webkit:1.11.0")
    // Wear OS watch sync (Data Layer). Fails quietly on phones without Play services.
    implementation("com.google.android.gms:play-services-wearable:19.0.0")
    // Huawei watches (Wear Engine). Check the newest version on developer.huawei.com.
    if (huaweiWatch) implementation("com.huawei.hms:wearengine:5.0.3.300")
    // new-version reminder: asks Google Play whether a newer version is live (update.js)
    implementation("com.google.android.play:app-update:2.1.0")
    // Google Play's own rating sheet, asked for at a good moment (review.js)
    implementation("com.google.android.play:review:2.0.2")
    // on-device AI for spoken commands the parser does not know (Gemini Nano, no internet): DeviceAi.kt
    implementation("com.google.mlkit:genai-prompt:1.0.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    // offline neural voices (prototype): sherpa-onnx, fetched by tools/tts/fetch-sherpa.sh
    implementation(files("libs/sherpa-onnx-static-link-onnxruntime-2.0.4.aar"))
}
