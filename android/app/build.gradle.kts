import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// google-services.json 이 있을 때만 Firebase 설정을 넣어요. 없어도 앱은 만들어지고 알림만 꺼져요.
if (file("google-services.json").exists()) {
    apply(plugin = "com.google.gms.google-services")
}

// 배포용(release) 서명 정보는 환경 변수로만 받아요. 없으면 release 는 만들지 않아요.
val releaseStore: String? = System.getenv("MATEUNJARI_KEYSTORE_PATH")?.takeIf { it.isNotBlank() }
val releaseStorePassword: String? = System.getenv("MATEUNJARI_KEYSTORE_PASSWORD")?.takeIf { it.isNotBlank() }
val releaseKeyAlias: String? = System.getenv("MATEUNJARI_KEY_ALIAS")?.takeIf { it.isNotBlank() }
val releaseKeyPassword: String? = System.getenv("MATEUNJARI_KEY_PASSWORD")?.takeIf { it.isNotBlank() }
val hasReleaseKey = releaseStore != null && releaseStorePassword != null &&
    releaseKeyAlias != null && releaseKeyPassword != null

android {
    namespace = "com.zihozium.mateunjari"
    compileSdk = 36

    defaultConfig {
        applicationId = "com.zihozium.mateunjari"
        minSdk = 24
        targetSdk = 36
        versionCode = 11
        versionName = "1.3.6"
    }

    signingConfigs {
        // 시험용 키: 저장소에 올려 둔 android/test.keystore (시험 앱에만 써요)
        getByName("debug") {
            storeFile = rootProject.file("test.keystore")
            storePassword = "mateunjari-test"
            keyAlias = "test"
            keyPassword = "mateunjari-test"
        }
        if (hasReleaseKey) {
            create("release") {
                storeFile = file(releaseStore!!)
                storePassword = releaseStorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
            }
        }
    }

    buildTypes {
        debug {
            applicationIdSuffix = ".test"
            signingConfig = signingConfigs.getByName("debug")
        }
        release {
            isMinifyEnabled = false
            if (hasReleaseKey) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    lint {
        abortOnError = true
        checkReleaseBuilds = false
    }
}

kotlin {
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

gradle.taskGraph.whenReady {
    val wantsRelease = allTasks.any { it.name == "assembleRelease" || it.name == "bundleRelease" }
    if (wantsRelease && !hasReleaseKey) {
        throw GradleException(
            "release 서명 키가 없어요. MATEUNJARI_KEYSTORE_PATH, MATEUNJARI_KEYSTORE_PASSWORD, " +
                "MATEUNJARI_KEY_ALIAS, MATEUNJARI_KEY_PASSWORD 를 설정한 뒤 다시 실행해 주세요."
        )
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.16.0")
    implementation("androidx.core:core-splashscreen:1.0.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.activity:activity-ktx:1.10.1")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")
    implementation("androidx.webkit:webkit:1.13.0")
    implementation("androidx.biometric:biometric:1.1.0")
    implementation("androidx.credentials:credentials:1.5.0")
    implementation("androidx.credentials:credentials-play-services-auth:1.5.0")
    implementation("com.google.android.libraries.identity.googleid:googleid:1.1.1")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    implementation(platform("com.google.firebase:firebase-bom:33.16.0"))
    implementation("com.google.firebase:firebase-messaging")

    testImplementation("junit:junit:4.13.2")
    testImplementation("org.json:json:20240303")
}
