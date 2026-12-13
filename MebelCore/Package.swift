// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "MebelCore",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [
        .library(name: "MebelCore", targets: ["MebelCore"])
    ],
    targets: [
        .target(name: "MebelCore"),
        .testTarget(name: "MebelCoreTests", dependencies: ["MebelCore"])
    ]
)
