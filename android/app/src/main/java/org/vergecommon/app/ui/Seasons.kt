package org.vergecommon.app.ui

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalContext
import java.util.Locale
import org.vergecommon.app.AppStores
import org.vergecommon.app.Screen
import org.vergecommon.app.core.*

class SeasonListScreen(val guide: SeasonGuide, season: Season) : Screen("Things to do") { var season by mutableStateOf(season) }
class ActivityScreen(val activity: SeasonActivity, val season: Season, val permission: String) : Screen(activity.title) {
    /** The note begun here, so the page can say where it went. */
    var begun by mutableStateOf<String?>(null)
}
val AppStores.season get() = seasons.season(Locale.getDefault().country)

/** What a person can do today on their own, however few neighbors are here yet. */
fun LazyListScope.seasonSection(stores: AppStores) {
    val season = stores.season
    val activity = stores.seasons.pick(season)
    section("This ${season.word} on your land") {
        Name(activity.title); Note("About ${activity.minutes} minutes · no account needed"); Body(activity.why)
        Action("See how") { stores.navigator.open(ActivityScreen(activity, season, stores.seasons.permission)) }
        Quiet("More things to do") { stores.navigator.open(SeasonListScreen(stores.seasons, season)) }
    }
}
@Composable fun SeasonList(screen: SeasonListScreen) {
    val stores = LocalStores.current
    Page {
        section {
            Choice("Season where you are", Season.entries, screen.season, { it.name }) { screen.season = it }
            Note(screen.guide.permission)
        }
        screen.guide.during(screen.season).forEach { activity ->
            section(activity.title) {
                Note("About ${activity.minutes} minutes"); Body(activity.why)
                Action("Open ${activity.title}") { stores.navigator.open(ActivityScreen(activity, screen.season, screen.guide.permission)) }
            }
        }
    }
}
@Composable fun ActivityDetail(screen: ActivityScreen) {
    val stores = LocalStores.current
    val context = LocalContext.current
    val activity = screen.activity
    Page {
        section { Body(activity.why); Note("About ${activity.minutes} minutes") }
        section("What to do") { activity.steps.forEachIndexed { index, step -> Body("${index + 1}. $step") } }
        section("Stay safe") { if (activity.safety.isNotEmpty()) Body(activity.safety); Body(screen.permission) }
        section("What to write down") {
            Body(activity.record)
            Primary("Start a note") { val draft = activity.note(); screen.begun = draft.id; stores.navigator.open(DraftScreen(draft)) }
            if (stores.journal.drafts.any { it.id == screen.begun }) Notice("Saved in your Journal.")
            Note("Notes stay on this phone until you choose to send one.")
        }
        section("Better with a neighbor") {
            Action("Invite someone along") { shareText(context, activity.invitation(screen.season)) }
            Note("You choose who gets it. You can change the words before you send them.")
        }
    }
}
/** For places with no co-op near by, which is most places today. */
@Composable fun StartNearYou() {
    val stores = LocalStores.current
    val context = LocalContext.current
    Block("No co-op near you?") {
        Note("Most places do not have one yet. You and one neighbor are enough to start, and it is free.")
        WebLink("Start a co-op", stores.service.page("workspace/"))
        Quiet("Ask a neighbor") { shareText(context, "I’m looking at starting a conservation co-op with our neighbors: we each keep our own land and plan the woods between us together. Find your land on the map and see how it could join its neighbors, free: https://vergecommon.com/landscape/") }
    }
}
fun shareText(context: Context, text: String) {
    try { context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null)) } catch (_: ActivityNotFoundException) { }
}
