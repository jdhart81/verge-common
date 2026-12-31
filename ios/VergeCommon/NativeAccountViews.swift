import AuthenticationServices
import SwiftUI
import UIKit
import UniformTypeIdentifiers

private enum AccountFormMode: String, CaseIterable, Identifiable {
    case login = "Sign in", register = "Create account", recover = "Recover account"
    var id: String { rawValue }
    var action: NativeAccountAction {
        switch self { case .login: return .login; case .register: return .register; case .recover: return .recover }
    }
}

/// The same size and weight for both, as Apple asks.
struct SocialButton: View {
    let provider: SocialSignIn.Provider
    let title: String
    let action: () -> Void
    @Environment(\.colorScheme) private var colorScheme
    var body: some View {
        let dark = provider == .apple && colorScheme == .light
        Button(action: action) {
            HStack(spacing: 8) {
                if provider == .apple { Image(systemName: "apple.logo") } else { Image("GoogleMark").resizable().scaledToFit().frame(width: 18, height: 18) }
                Text(title).fontWeight(.medium)
            }
            .accessibilityElement(children: .ignore).accessibilityLabel(title)
            .frame(maxWidth: .infinity, minHeight: 48)
            .foregroundStyle(dark ? Color.white : Color.black)
            .background(dark ? Color.black : Color.white, in: RoundedRectangle(cornerRadius: 10))
            .overlay(RoundedRectangle(cornerRadius: 10).stroke(Color.gray.opacity(dark ? 0 : 0.6)))
        }.buttonStyle(.plain)
    }
}

struct NativeSignInForm: View {
    @Environment(\.webAuthenticationSession) private var browser
    @EnvironmentObject var account: DeviceAccount
    @State private var mode = AccountFormMode.login
    @State private var username = ""
    @State private var displayName = ""
    @State private var password = ""
    @State private var recoveryCode = ""
    @State private var pastedToken = ""
    private var ready: Bool {
        !account.loading && !username.isEmpty && !password.isEmpty
            && (mode != .register || !displayName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            && (mode != .recover || !recoveryCode.isEmpty)
    }
    private func submit() {
        let action = mode.action, secret = password, code = recoveryCode
        password = ""; recoveryCode = ""
        Task { await account.authenticate(action, username: username, displayName: displayName, password: secret, recoveryCode: code) }
    }
    var body: some View {
        Section("Join your conservation community") {
            BrandLogo()
            Text("Sign in or make an account to join your neighbors. Looking around needs no account.")
            if mode != .recover {
                ForEach(SocialSignIn.Provider.allCases) { provider in
                    SocialButton(provider: provider, title: "Continue with \(provider.name)") {
                        Task { await account.authenticate(with: provider) { try await browser.authenticate(using: $0, callbackURLScheme: SocialSignIn.scheme) } }
                    }.disabled(account.loading).listRowSeparator(.hidden)
                }
                Text("Opens the VergeCommon website’s sign-in. Use the same choice you use there, or make a new account. The app never sees your Google or Apple password.").font(.caption).foregroundStyle(.secondary)
                Text("Or use a username and password").font(.subheadline.weight(.semibold))
            }
            // Two choices side by side; the third is for somebody who is stuck, so it stands lower down
            if mode == .recover { Button("Back to sign in") { mode = .login }.disabled(account.loading) }
            else {
                Picker("Account action", selection: $mode) {
                    Text("I’m new here").tag(AccountFormMode.register); Text("I have an account").tag(AccountFormMode.login)
                }.pickerStyle(.segmented).disabled(account.loading)
            }
            TextField("Username", text: $username)
                .textContentType(.username).textInputAutocapitalization(.never).autocorrectionDisabled()
                .disabled(account.loading)
            if mode == .register {
                Text("Choose 3–40 letters, numbers, underscores or hyphens. Start with a letter or number.").font(.caption).foregroundStyle(.secondary)
                TextField("Display name", text: $displayName).textContentType(.nickname).disabled(account.loading)
                Text("Your co-op members see your display name. Use a name you are comfortable sharing.").font(.caption).foregroundStyle(.secondary)
                Text("Creating an account means you agree to the Terms of Use and have read the Privacy policy.").font(.caption)
                Link("Read the Terms of Use", destination: CommunityService.page("terms"))
                Link("Read the Privacy policy", destination: CommunityService.page("privacy"))
            }
            if mode == .recover {
                // Not a SecureField: with a second one on the page iOS offers to fill a new password in it and does not take what is typed.
                // The code works once and is long, so it also has to be visible to be checked.
                TextField("Saved recovery code", text: $recoveryCode).font(.system(.body, design: .monospaced)).textContentType(.oneTimeCode).keyboardType(.asciiCapable).privacySensitive().textInputAutocapitalization(.never).autocorrectionDisabled().disabled(account.loading)
                Text("Recovery replaces your password and recovery code and signs out existing sessions and devices. You’ll need to save the new recovery code.").font(.caption).foregroundStyle(.secondary)
            }
            SecureField(mode == .recover ? "New password" : "Password", text: $password)
                .textContentType(mode == .login ? .password : .newPassword)
                .textInputAutocapitalization(.never).autocorrectionDisabled().disabled(account.loading)
                // Creating an account stays an explicit press of its "Agree" button.
                .submitLabel(mode == .register ? .done : .go)
                .onSubmit { if mode != .register && ready { submit() } }
            if mode != .login {
                Text("Use 12–128 characters. Save your password and the recovery code shown next in a password manager. There is no email password reset.").font(.caption).foregroundStyle(.secondary)
            }
            // Beside the button, so the reason is seen without scrolling.
            if account.loading { ProgressView("Working…") }
            if let message = account.message { Text(message).foregroundStyle(.red) }
            Button(mode == .register ? "Agree and create account" : mode.rawValue) {
                submit()
            }.disabled(!ready)
            if mode == .login { Button("I forgot my password") { mode = .recover }.disabled(account.loading) }
            Text("Your password is sent securely to VergeCommon for this request and is not saved by this app. Device access is kept in this device’s protected Keychain.").font(.caption).foregroundStyle(.secondary)
        }
        Section {
            DisclosureGroup("Advanced: use a device token") {
                Text("If you already created an app:read or app:write token in your website account, you can connect it here.").font(.caption)
                SecureField("Personal device token", text: $pastedToken).textContentType(.oneTimeCode).textInputAutocapitalization(.never).autocorrectionDisabled().disabled(account.loading)
                Button("Connect device token") {
                    let input = pastedToken; pastedToken = ""
                    Task { await account.connect(input) }
                }.disabled(pastedToken.isEmpty || account.loading)
                Link("Manage website account", destination: CommunityService.page("account"))
            }
        }
        .onChange(of: mode) { _, _ in password = ""; recoveryCode = ""; account.message = nil }
        .onDisappear { password = ""; recoveryCode = ""; pastedToken = "" }
    }
}

struct RecoveryCodeNotice: View {
    @EnvironmentObject var account: DeviceAccount
    @Environment(\.scenePhase) private var scenePhase
    let session: NativeAccountSession
    @State private var saved = false
    @State private var copied = false
    var body: some View {
        Section("Save your recovery code") {
            Text("Your account is ready, \(session.user.displayName). Before continuing, save this code somewhere private, such as a password manager.")
            if scenePhase == .active {
                Text(session.readableRecoveryCode).font(.system(.body, design: .monospaced))
                    .textSelection(.enabled).privacySensitive().accessibilityLabel("Recovery code: \(session.readableRecoveryCode)")
                // Stays on this device and leaves the clipboard after ten minutes.
                Button(copied ? "Code copied" : "Copy code") {
                    UIPasteboard.general.setItems([[UTType.utf8PlainText.identifier: session.recoveryCode ?? ""]], options: [.localOnly: true, .expirationDate: Date().addingTimeInterval(600)])
                    copied = true
                }
                Text("If you write it down, capital and small letters matter. The spaces are only there to make it easier to read.").font(.caption).foregroundStyle(.secondary)
            } else { Text("Recovery code hidden while the app is inactive.") }
            Text("This code is shown only now. It lets you replace a forgotten password. If you recovered your account, it replaces your previous code. Keep it secret.").font(.caption).foregroundStyle(.secondary)
            Toggle("I have saved my recovery code", isOn: $saved)
            Button("Continue to my co-ops") { account.confirmRecoverySaved() }.disabled(!saved || account.loading)
        }
    }
}

struct DeleteAccountForm: View {
    @Environment(\.webAuthenticationSession) private var browser
    @EnvironmentObject var account: DeviceAccount
    @Environment(\.dismiss) private var dismiss
    @State private var password = ""
    @State private var confirmation = ""
    var body: some View {
        NavigationStack {
            Form {
                Section("Permanently delete your account") {
                    Text("This deletes your account and your authored personal content, revokes all sign-ins and removes your co-op memberships. Shared governance and numeric records may remain with your identity fields removed. Other members’ own content is separate. Review the privacy page for the deletion and backup policy.")
                    Text("If you are the founder of a co-op with other active members, first hand over stewardship to another active member on the website.")
                    Link("Review your co-ops", destination: CommunityService.page("workspace/"))
                    Link("Privacy and deletion policy", destination: CommunityService.page("privacy/"))
                }
                Section("Your local journal is separate") {
                    Text("Your journal drafts and exported copies are kept. Prepared evidence is tied to this account and cannot be resumed by a different one. You can erase all local prepared copies from Evidence queue even after account deletion. After deleting your account, you can remove local journal drafts in Journal tools. Exports and device backups must be managed separately.")
                }
                Section("Confirm deletion") {
                    TextField("Type DELETE", text: $confirmation).textInputAutocapitalization(.characters).autocorrectionDisabled().disabled(account.loading)
                    if let message = account.message { Text(message).foregroundStyle(.red) }
                    ForEach(account.providers) { provider in
                        Button("Verify with \(provider.name) and delete account", role: .destructive) {
                            let typed = confirmation
                            Task { if await account.deleteAccount(with: provider, confirmation: typed, open: { try await browser.authenticate(using: $0, callbackURLScheme: SocialSignIn.scheme) }) { dismiss() } }
                        }.disabled(account.loading || confirmation != "DELETE")
                    }
                    if account.hasPassword != false {
                    SecureField("Current password", text: $password).textContentType(.password).textInputAutocapitalization(.never).autocorrectionDisabled().disabled(account.loading)
                    Button("Permanently delete account", role: .destructive) {
                        let secret = password, typed = confirmation; password = ""
                        Task { if await account.deleteAccount(password: secret, confirmation: typed) { dismiss() } }
                    }.disabled(account.loading || password.isEmpty || confirmation != "DELETE")
                    }
                    if account.loading { ProgressView("Deleting account…") }
                }
            }.onPaper().navigationTitle("Delete account")
                .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() }.disabled(account.loading) } }
                .interactiveDismissDisabled(account.loading)
                .onDisappear { password = ""; confirmation = "" }
        }
    }
}
