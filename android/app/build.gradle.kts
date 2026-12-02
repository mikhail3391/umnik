plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Номер версии и ID рекламных блоков приходят из сборки (GitHub Actions).
// Без них собирается тестовая версия с демо-блоками Яндекса.
val vCode = (System.getenv("VERSION_CODE") ?: "1").toInt()
val vName = System.getenv("VERSION_NAME") ?: "1.0.$vCode"
val interstitialId = System.getenv("YA_INTERSTITIAL_ID")?.takeIf { it.isNotBlank() } ?: "demo-interstitial-yandex"
val rewardedId = System.getenv("YA_REWARDED_ID")?.takeIf { it.isNotBlank() } ?: "demo-rewarded-yandex"

android {
    namespace = "ru.umnik.game"
    compileSdk = 35

    defaultConfig {
        applicationId = "ru.umnik.game"
        minSdk = 24
        targetSdk = 35
        versionCode = vCode
        versionName = vName
        buildConfigField("String", "INTERSTITIAL_ID", "\"$interstitialId\"")
        buildConfigField("String", "REWARDED_ID", "\"$rewardedId\"")
    }

    signingConfigs {
        create("release") {
            val ks = System.getenv("KEYSTORE_FILE")
            if (ks != null) {
                storeFile = file(ks)
                storePassword = System.getenv("KEYSTORE_PASSWORD")
                keyAlias = System.getenv("KEY_ALIAS") ?: "umnik"
                keyPassword = System.getenv("KEYSTORE_PASSWORD")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            if (System.getenv("KEYSTORE_FILE") != null) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
    }

    buildFeatures { buildConfig = true }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }

    // Звуки и музыка игры уже сжаты — не пережимать.
    androidResources { noCompress += listOf("mp3", "ogg", "m4a", "webm", "woff2") }
}

dependencies {
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("com.yandex.android:mobileads:7.18.0")
}
