package org.vergecommon.app.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Person
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import org.vergecommon.app.AppStores
import org.vergecommon.app.Screen
import org.vergecommon.app.Tab

@OptIn(ExperimentalMaterial3Api::class)
@Composable fun VergeApp(stores: AppStores) = CompositionLocalProvider(LocalStores provides stores) {
    VergeTheme {
        val navigator = stores.navigator
        val screen = navigator.top
        val positions = rememberSaveableStateHolder()
        BackHandler(screen != null) { navigator.back() }
        Scaffold(
            topBar = {
                // The valley is the first thing a person sees, so nothing stands above it (FD1).
                if (screen != null || navigator.tab != Tab.Valley) TopAppBar(
                    { Text(screen?.title ?: navigator.tab.label, Modifier.semantics { heading() }, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                    navigationIcon = {
                        if (screen != null) IconButton({ navigator.back() }, enabled = !screen.busy) { Icon(Icons.AutoMirrored.Filled.ArrowBack, "Back") }
                    },
                    // In the bar, so the keyboard never covers it.
                    actions = {
                        if (screen is ComposeScreen) TextButton({ stores.launch { screen.send(stores) } }, enabled = screen.ready) { Text(if (screen.attempt == null) "Post" else "Try again") }
                        if (screen == null) IconButton({ navigator.open(SupportScreen()) }) { Icon(Icons.Default.Info, "Support") }
                    },
                )
            },
            bottomBar = {
                // The valley needs the whole screen; Back is in the bar above it.
                if (screen !is ValleyScreen) NavigationBar {
                    Tab.entries.forEach { tab ->
                        val icon = when (tab) { Tab.Valley -> Glyph.Hills; Tab.Home -> Icons.Default.Home; Tab.Coops -> Icons.Default.Person }
                        NavigationBarItem(navigator.tab == tab, { navigator.select(tab) }, { Icon(icon, null) }, label = { Text(tab.label, maxLines = 1) })
                    }
                }
            },
        ) { padding ->
            Box(Modifier.padding(padding).consumeWindowInsets(padding)) {
                // Kept while another tab is open, so coming back is at once. It is made anew when the person signs in or out.
                key(stores.account.session) { ValleyWeb(DOOR, screen == null && navigator.tab == Tab.Valley) }
                positions.SaveableStateProvider(screen?.let { "${navigator.tab}-${System.identityHashCode(it)}" } ?: navigator.tab.name) {
                    if (screen != null) Show(screen) else when (navigator.tab) {
                        Tab.Valley -> Unit; Tab.Home -> HomeTab(); Tab.Coops -> CoopsTab()
                    }
                }
            }
            navigator.confirmingLeave?.let { warning -> Confirm("Close this form?", warning, "Close form", { navigator.confirmingLeave = null }) { navigator.close() } }
            stores.journal.message?.let { message ->
                AlertDialog({ stores.journal.message = null }, { TextButton({ stores.journal.message = null }) { Text("OK") } }, title = { Text("Journal") }, text = { Text(message) })
            }
        }
    }
}

private val DOOR = ValleyScreen(null, "Landscape")
@Composable private fun Show(screen: Screen) = when (screen) {
    is ComposeScreen -> ComposeForm(screen)
    is ValleyScreen -> ValleyWeb(screen)
    is InviteScreen -> InviteForm(screen)
    is ProgressScreen -> Progress(screen)
    is LinkedCoopScreen -> LinkedCoop(screen)
    is HomeSafetyScreen -> HomeSafetyForm(screen)
    is SupportScreen -> SupportPage()
    is LandFormScreen -> LandForm(screen)
    is LandListScreen -> LandList()
    is MarkFormScreen -> MarkForm(screen)
    is CoopScreen -> CoopDetail(screen)
    is DiscoverScreen -> DiscoverTab()
    is LandMapScreen -> LandMapTab()
    is JournalScreen -> JournalTab()
    is HiddenScreen -> HiddenCoops()
    is SeasonListScreen -> SeasonList(screen)
    is ActivityScreen -> ActivityDetail(screen)
    is ReportScreen -> ReportForm(screen)
    is ReceiptsScreen -> Receipts()
    is DraftScreen -> DraftEditor(screen)
    is WorkspaceScreen -> WorkspaceDetail(screen)
    is PostScreen -> PostForm(screen)
    is SubmissionScreen -> SubmissionForm(screen)
    is MemberSafetyScreen -> MemberSafetyForm(screen)
    is DiscussionScreen -> Discussion(screen)
    is RepliesScreen -> Replies()
    is EvidenceFormScreen -> EvidenceForm(screen)
    is EvidenceListScreen -> EvidenceList()
    is EvidenceDetailScreen -> EvidenceDetail(screen)
    is DeleteAccountScreen -> DeleteAccount(screen)
    else -> error("unknown screen")
}
