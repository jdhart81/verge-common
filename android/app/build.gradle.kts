import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("org.jetbrains.kotlin.plugin.serialization")
}

// The upload key and its passwords stay outside the repository. Point
// VERGE_KEYSTORE_PROPERTIES at a private file, or a release build is unsigned.
val signing = Properties().apply {
    System.getenv("VERGE_KEYSTORE_PROPERTIES")?.let { path -> file(path).inputStream().use { load(it) } }
}

android {
    namespace = "org.vergecommon.app"
    compileSdk = 36

    defaultConfig {
        applicationId = "org.vergecommon.app"
        minSdk = 28
        targetSdk = 36
        versionCode = 1
        versionName = "1.0.0"
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        // Self-hosters change this one address, as on iOS (CommunityService.origin).
        buildConfigField("String", "ORIGIN", "\"https://vergecommon.com\"")
    }
    signingConfigs {
        if (signing.containsKey("storeFile")) create("upload") {
            storeFile = file(signing.getProperty("storeFile"))
            storePassword = signing.getProperty("storePassword")
            keyAlias = signing.getProperty("keyAlias")
            keyPassword = signing.getProperty("keyPassword")
        }
    }
    buildTypes {
        debug {
            applicationIdSuffix = ".debug"
            // Debug builds can use a loopback test server; release builds cannot.
            (project.findProperty("vergeOrigin") as String?)?.let { origin ->
                require(Regex("^http://127\\.0\\.0\\.1:\\d{2,5}$").matches(origin)) { "vergeOrigin must be a loopback address" }
                buildConfigField("String", "ORIGIN", "\"$origin\"")
            }
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            signingConfig = signingConfigs.findByName("upload")
        }
    }
    // Content both phone apps share.
    sourceSets["main"].assets.srcDir("../../content")
    buildFeatures { compose = true; buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    // No dependency list encrypted for Google is embedded in the bundle.
    dependenciesInfo { includeInApk = false; includeInBundle = false }
    testOptions.unitTests.all { it.jvmArgs("-Dsun.net.http.allowRestrictedHeaders=true") }
    lint { warningsAsErrors = false; abortOnError = true; disable += listOf("GradleDependency", "AndroidGradlePluginVersion", "OldTargetApi") }
}
kotlin { compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17); allWarningsAsErrors.set(true) } }

dependencies {
    implementation(platform("androidx.compose:compose-bom:2025.09.01"))
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-core")
    implementation("androidx.activity:activity-compose:1.11.0")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.9.4")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.9.4")
    implementation("androidx.browser:browser:1.9.0")
    // The website's map library, for phones. OpenGL runs on every phone this app supports.
    implementation("org.maplibre.gl:android-sdk-opengl:13.8.1")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.9.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2")
    testImplementation("junit:junit:4.13.2")
    testImplementation("org.jetbrains.kotlinx:kotlinx-coroutines-test:1.10.2")
    androidTestImplementation(platform("androidx.compose:compose-bom:2025.09.01"))
    androidTestImplementation("androidx.compose.ui:ui-test-junit4")
    androidTestImplementation("androidx.test.ext:junit:1.3.0")
    androidTestImplementation("androidx.test:runner:1.7.0")
    androidTestImplementation("androidx.test.uiautomator:uiautomator:2.3.0")
    debugImplementation("androidx.compose.ui:ui-test-manifest")
}
