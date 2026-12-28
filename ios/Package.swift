// swift-tools-version: 5.9
import PackageDescription
let package = Package(name: "VergeFieldCore", platforms: [.macOS(.v12), .iOS(.v17)], products: [.library(name: "VergeFieldCore", targets: ["VergeFieldCore"])], targets: [
    .target(name: "VergeFieldCore", path: "VergeCommon", exclude: ["Look.swift", "VergeCommonApp.swift", "WorkspaceViews.swift", "NativeAccountViews.swift", "PublicSafetyViews.swift", "EvidenceViews.swift", "DiscussionViews.swift", "LandMap.swift", "SeasonViews.swift", "CoopMapView.swift", "HomeViews.swift", "LandMapViews.swift", "FieldKitViews.swift", "NeighborLoopViews.swift", "Info.plist", "VergeCommon.entitlements", "Assets.xcassets", "PrivacyInfo.xcprivacy", "Debug-Info.plist"], sources: ["NeighborLoop.swift", "FieldBook.swift", "LandMapCore.swift", "SocialAPI.swift", "CoopMap.swift", "SeasonGuide.swift", "FieldDraft.swift", "CommunityAPI.swift", "WorkspaceAPI.swift", "NativeAccountAPI.swift", "PublicSafety.swift", "EvidenceQueue.swift", "EvidencePreparation.swift", "DiscussionQueue.swift"]),
    .testTarget(name: "VergeFieldCoreTests", dependencies: ["VergeFieldCore"], path: "CoreTests", resources: [.copy("Fixtures")])
])
