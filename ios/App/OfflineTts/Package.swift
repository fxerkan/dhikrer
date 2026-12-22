// swift-tools-version: 5.9
import PackageDescription

// Downloadable natural voices for recitation (Capacitor plugin "ZikirTts").
// SherpaOnnxC.xcframework (sherpa-onnx 2.0.4, Apache-2.0, onnxruntime linked in) is not in git:
// run tools/tts/fetch-sherpa.sh once.
let package = Package(
    name: "OfflineTts",
    platforms: [.iOS(.v15)],
    products: [.library(name: "OfflineTts", targets: ["OfflineTts"])],
    dependencies: [
        .package(url: "https://github.com/ionic-team/capacitor-swift-pm.git", exact: "8.5.0")
    ],
    targets: [
        .binaryTarget(name: "SherpaOnnxC", path: "SherpaOnnxC.xcframework"),
        .target(name: "OfflineTts", dependencies: [
            "SherpaOnnxC",
            .product(name: "Capacitor", package: "capacitor-swift-pm")
        ])
    ]
)
