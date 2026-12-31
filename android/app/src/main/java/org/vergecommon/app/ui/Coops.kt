package org.vergecommon.app.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.os.PersistableBundle
import android.view.WindowManager
import androidx.activity.compose.LocalActivity
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import org.vergecommon.app.Screen
import org.vergecommon.app.core.*

class DeleteAccountScreen : Screen("Delete account") {
    var working by mutableStateOf(false)
    override val busy get() = working
    override val isPrivate get() = true
}
/** Screenshots and the recent-apps preview are blocked while a secret is on screen. */
@Composable private fun ScreenSecret() {
    val window = LocalActivity.current?.window
    DisposableEffect(window) {
        window?.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        onDispose { window?.clearFlags(WindowManager.LayoutParams.FLAG_SECURE) }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable fun CoopsTab() {
    val stores = LocalStores.current
    val account = stores.account
    LaunchedEffect(account.session) { if (account.workspaces.isEmpty()) account.refresh() }
    val pending = account.pendingRecovery
    PullToRefreshBox(false, { stores.launch { account.refresh() } }) {
        // Signing in, saving the code and signing out each start at the top of the page.
        key(pending != null, account.connected) { Page {
            if (pending != null) item { RecoveryNotice(pending) }
            else if (account.connected) {
                section("Your co-ops") {
                    if (account.workspaces.isEmpty() && account.listed && !account.loading) Note("No co-ops to show. Start one or accept an invitation on the website, then refresh.")
                    account.workspaces.forEach { workspace ->
                        CoopTitle(workspace.name, workspace.region)
                        Action("Open ${workspace.name}") { stores.navigator.open(WorkspaceScreen(workspace.id, workspace.name)) }
                    }
                    WebLink("Start or join a co-op", stores.service.page("workspace/"))
                    Quiet("Refresh", !account.loading) { stores.launch { account.refresh() } }
                }
                if (account.workspaces.isEmpty() && account.listed) seasonSection(stores)
            } else {
                if (account.deleted) section("Account deleted") {
                    Body("Your online account has been deleted. Your local field journal is still on this device; delete its drafts in Support, at the top of Me, if you want to remove them too. Prepared evidence and saved replies are also kept privately, but the deleted account can no longer resume them. Erase them from their own pages below.")
                }
                item { BrandLogo() }
                item { SignInForm() }
            }
            section("Out on your land") {
                Action("Map of my land") { stores.navigator.open(LandMapScreen()) }
                Action("Field journal") { stores.navigator.open(JournalScreen()) }
                Note("The journal works with no signal and no account.")
            }
            if (account.loading && account.connected) item { Working("Working…") }
            if (account.connected || pending != null) account.message?.let { message -> section { Problem(message) } }
            section("Saved on this device") {
                Quiet("Evidence queue") { stores.navigator.open(EvidenceListScreen()) }
                Quiet("Saved replies and receipts") { stores.navigator.open(RepliesScreen()) }
                Note("Files and replies stay here until you choose Send. Nothing uploads in the background.")
            }
            if (account.connected) section("Your account") {
                Body(account.displayName?.let { "Signed in as $it." } ?: "You’re signed in on this device.")
                Action("Sign out", !account.loading) { stores.launch { account.signOut() } }
                Note("Signing out revokes this device’s access. Your field journal, prepared evidence, saved replies and receipts stay on this device.")
                Fold("Device access") {
                    Danger("Remove saved sign-in") { account.disconnect() }
                    Note("Use this if you are offline. It does not revoke copies of the sign-in; revoke those from your website account.")
                    WebLink("Manage device access", stores.service.page("account"))
                }
                Danger("Delete account", !account.loading) { account.message = null; stores.navigator.open(DeleteAccountScreen()) }
                Note("Account deletion is permanent. It is separate from deleting your local field journal and exported copies.")
            }
        } }
    }
}
private const val NO_BROWSER = "This phone has no browser to sign in with. Use a username and password."
@Composable private fun SignInForm() {
    val stores = LocalStores.current
    val account = stores.account
    val modes = listOf(AccountAction.Login to "Sign in", AccountAction.Register to "Create account", AccountAction.Recover to "Recover account")
    var mode by remember { mutableStateOf(AccountAction.Login) }
    var username by remember { mutableStateOf("") }
    var displayName by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var recoveryCode by remember { mutableStateOf("") }
    var pastedToken by remember { mutableStateOf("") }
    val free = !account.loading
    val context = LocalContext.current
    Block("Join your conservation community") {
        Body("Sign in or make an account to join your neighbors. Looking around needs no account.")
        if (mode != AccountAction.Recover) {
            SocialProvider.entries.forEach { provider -> SocialButton(provider, free) {
                if (!openWeb(context, account.startSocial(provider))) account.message = NO_BROWSER
            } }
            Note("Opens the VergeCommon website’s sign-in. Use the same choice you use there, or make a new account. The app never sees your Google or Apple password.")
            Name("Or use a username and password")
        }
        // Two choices side by side; the third is for somebody who is stuck, so it stands lower down
        fun change(next: AccountAction) { mode = next; password = ""; recoveryCode = ""; account.message = null }
        if (mode == AccountAction.Recover) Quiet("Back to sign in", free) { change(AccountAction.Login) }
        else SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
            listOf(AccountAction.Register to "I’m new here", AccountAction.Login to "I have an account").forEachIndexed { i, (action, words) ->
                SegmentedButton(mode == action, { change(action) }, SegmentedButtonDefaults.itemShape(i, 2), enabled = free) { Text(words) }
            }
        }
        Field(username, { username = it }, "Username", free, capitals = KeyboardCapitalization.None)
        if (mode == AccountAction.Register) {
            Note("Choose 3–40 letters, numbers, underscores or hyphens. Start with a letter or number.")
            Field(displayName, { displayName = it }, "Display name", free, capitals = KeyboardCapitalization.Words)
            Note("Your co-op members see your display name. Use a name you are comfortable sharing.")
        }
        if (mode == AccountAction.Recover) {
            // Visible, so a long code can be checked while it is typed; the password keyboard learns nothing from it.
            ScreenSecret()
            Field(recoveryCode, { recoveryCode = it }, "Saved recovery code", free, keyboard = KeyboardType.Password, capitals = KeyboardCapitalization.None)
            Note("Recovery replaces your password and recovery code and signs out existing sessions and devices.")
        }
        Field(password, { password = it }, if (mode == AccountAction.Recover) "New password" else "Password", free, secret = true)
        if (mode != AccountAction.Login) Note("Use 12–128 characters. Save your password and the recovery code shown next in a password manager. There is no email password reset.")
        if (mode == AccountAction.Register) {
            Note("Creating an account means you agree to the Terms of Use and have read the Privacy policy.")
            WebLink("Read the Terms of Use", stores.service.page("terms/"))
            WebLink("Read the Privacy policy", stores.service.page("privacy/"))
        }
        val ready = username.isNotEmpty() && password.isNotEmpty() && (mode != AccountAction.Register || displayName.isNotBlank()) && (mode != AccountAction.Recover || recoveryCode.isNotEmpty())
        // Beside the button, so the reason is seen without scrolling.
        if (account.loading) Working("Working…")
        account.message?.let { Problem(it) }
        Primary(if (mode == AccountAction.Register) "Agree and create account" else modes.first { it.first == mode }.second, free && ready) {
            val secret = password; val code = recoveryCode; val action = mode
            password = ""; recoveryCode = ""
            stores.launch { account.authenticate(action, username, displayName, secret, code) }
        }
        if (mode == AccountAction.Login) Quiet("I forgot my password", free) { change(AccountAction.Recover) }
        Note("Your password is sent securely to VergeCommon for this request and is not saved by this app.")
        Fold("Advanced: use a device token") {
            Note("If you already created an app token in your website account, you can connect it here.")
            Field(pastedToken, { pastedToken = it }, "Personal device token", free, secret = true)
            Action("Connect device token", free && pastedToken.isNotEmpty()) { val input = pastedToken; pastedToken = ""; stores.launch { account.connect(input) } }
        }
        if (!account.connected && account.message != null) Danger("Remove saved sign-in", free) { account.disconnect() }
    }
}
@Composable private fun RecoveryNotice(session: AccountSession) {
    val stores = LocalStores.current
    val context = LocalContext.current
    var saved by remember { mutableStateOf(false) }
    var copied by remember { mutableStateOf(false) }
    ScreenSecret()
    Block("Save your recovery code") {
        Body("Your account is ready, ${session.user.displayName}. Before continuing, save this code somewhere private, such as a password manager.")
        SelectionContainer { Text(session.readableRecoveryCode, fontFamily = FontFamily.Monospace) }
        Action(if (copied) "Code copied" else "Copy code") {
            context.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText("Recovery code", session.recoveryCode.orEmpty()).apply {
                // Keeps the code out of the clipboard preview.
                description.extras = PersistableBundle().apply { putBoolean("android.content.extra.IS_SENSITIVE", true) }
            })
            copied = true
        }
        Note("If you write it down, capital and small letters matter. The spaces are only there to make it easier to read.")
        Note("This code is shown only now. It lets you replace a forgotten password. If you recovered your account, it replaces your previous code. Keep it secret.")
        Check("I have saved my recovery code", saved) { saved = it }
        Primary("Continue to my co-ops", saved && !stores.account.loading) { stores.launch { stores.account.confirmRecoverySaved() } }
    }
}
@Composable fun DeleteAccount(screen: DeleteAccountScreen) {
    val stores = LocalStores.current
    val account = stores.account
    val context = LocalContext.current
    var password by remember { mutableStateOf("") }
    var confirmation by remember { mutableStateOf("") }
    Page {
        section("Permanently delete your account") {
            Body("This deletes your account and your authored personal content, revokes all sign-ins and removes your co-op memberships. Shared governance and numeric records may remain with your identity fields removed. Other members’ own content is separate.")
            Body("If you are the founder of a co-op with other active members, first hand over stewardship to another active member on the website.")
            WebLink("Review your co-ops", stores.service.page("workspace/"))
            WebLink("Privacy and deletion policy", stores.service.page("privacy/"))
        }
        section("Your local journal is separate") { Body("Journal drafts, prepared evidence, saved replies and exported copies stay on this device. You can erase each of them from its own page, before or after deleting your account.") }
        section("Confirm deletion") {
            Field(confirmation, { confirmation = it }, "Type DELETE", !account.loading, capitals = KeyboardCapitalization.Characters)
            account.message?.let { Problem(it) }
            account.providers.forEach { provider ->
                Danger("Verify with ${provider.name} and delete account", !account.loading && confirmation == "DELETE") {
                    if (!openWeb(context, account.startSocial(provider, deleting = true))) account.message = NO_BROWSER
                }
            }
            if (account.hasPassword != false) Field(password, { password = it }, "Current password", !account.loading, secret = true)
            if (account.hasPassword != false) Danger("Permanently delete account", !account.loading && password.isNotEmpty() && confirmation == "DELETE") {
                val secret = password; password = ""
                stores.launch { screen.working = true; try { account.delete(secret, confirmation) } finally { screen.working = false } }
            }
            if (account.loading) Working("Deleting account…")
        }
    }
}
