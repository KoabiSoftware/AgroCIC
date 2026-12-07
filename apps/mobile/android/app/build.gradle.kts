import java.util.Base64

plugins {
    id("com.android.application")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

// Explicit opt-in for a release-mode build installed on the owner's local device.
// Normal release builds remain unsigned and HTTPS-only until publication is configured.
val localDeviceRelease = providers.gradleProperty("dart-defines").orNull
    ?.split(",")?.any {
        runCatching {
            String(Base64.getDecoder().decode(it), Charsets.UTF_8) == "AGROCIC_LOCAL_RELEASE=true"
        }.getOrDefault(false)
    } == true
val localReleaseResources = rootProject.file("../../../.local/android-release/res")

android {
    namespace = "io.agrocic.app"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        isCoreLibraryDesugaringEnabled = true
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        // Stable app identifier; also used by Supabase auth deep links.
        applicationId = "io.agrocic.app"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        // Uses the version code from pubspec.yaml. When using split APKs, 1000 * ABI_VERSION
        // is added automatically by Flutter. (https://developer.android.com/studio/build/configure-apk-splits#configure-APK-versions)
        // You can force using the value of versionCode by specifying the `-P force-version-code-ignoring-abi=true`
        // flag during build.
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    buildTypes {
        release {
            if (localDeviceRelease) {
                // Keep the installed development app's identity, session and local records.
                signingConfig = signingConfigs.getByName("debug")
            }
        }
    }

    if (localDeviceRelease) {
        check(localReleaseResources.resolve("xml/agrocic_network_security.xml").isFile) {
            "Generate the scoped local network policy with npm run build:mobile:local-release."
        }
        sourceSets.getByName("release").res.srcDir(localReleaseResources)
    }
}

dependencies {
    coreLibraryDesugaring("com.android.tools:desugar_jdk_libs:2.1.4")
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

flutter {
    source = "../.."
}
