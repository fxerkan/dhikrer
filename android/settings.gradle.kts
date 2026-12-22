pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
        // Huawei Wear Engine, only for Huawei watch builds (huawei/watch/README.md).
        if (file("huawei.properties").exists() || providers.gradleProperty("huaweiWatch").isPresent) {
            maven("https://developer.huawei.com/repo/")
        }
    }
}
rootProject.name = "Zikirci"
include(":app")
// Wear OS watch app (docs/watch.md). Same applicationId and signing key as the phone app.
include(":wear")
