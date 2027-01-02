// swift-tools-version: 5.7
import PackageDescription

let package = Package(
  name: "OfflineBandGuardTiming",
  targets: [
    .target(
      name: "OfflineBandGuardTiming",
      path: "ios",
      exclude: ["OfflineBandGuard.podspec", "OfflineBandGuardModule.swift"]
    ),
    .testTarget(
      name: "OfflineBandGuardTimingTests",
      dependencies: ["OfflineBandGuardTiming"]
    ),
  ]
)
