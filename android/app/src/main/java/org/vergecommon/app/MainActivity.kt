package org.vergecommon.app

import android.app.Application
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import org.vergecommon.app.core.AppLink
import org.vergecommon.app.core.PublicSafety
import org.vergecommon.app.core.SocialSignIn
import org.vergecommon.app.ui.DiscussionScreen
import org.vergecommon.app.ui.LinkedCoopScreen
import org.vergecommon.app.ui.VergeApp

class AppModel(application: Application) : AndroidViewModel(application) {
    val stores = AppStores(application, viewModelScope)
}

class MainActivity : ComponentActivity() {
    private val model: AppModel by viewModels()
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val account = model.stores.account
        if (account.social == null) account.social = SocialSignIn.restore(savedInstanceState?.getString(SOCIAL))
        setContent { VergeApp(model.stores) }
        // A turned phone or a return from Recent apps brings the same intent again.
        if (savedInstanceState == null && intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY == 0) returned(intent)
        else if (intent.data?.scheme == "org.vergecommon.app") returned(intent)
    }
    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); returned(intent) }
    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        model.stores.account.social?.let { outState.putString(SOCIAL, it.saved()) }
    }
    private fun returned(intent: Intent) {
        val stores = model.stores; val navigator = stores.navigator
        val address = intent.dataString ?: return
        if (intent.action == NewsWatch.NEWS) {
            navigator.go(Tab.Home)
            val coop = intent.getStringExtra(NewsWatch.COOP); val post = intent.getStringExtra(NewsWatch.POST)
            if (stores.news.on && navigator.tab == Tab.Home && coop != null && post != null && PublicSafety.validIdentifier(coop) && PublicSafety.validIdentifier(post)) navigator.open(DiscussionScreen(coop, post))
        } else if (intent.action != Intent.ACTION_VIEW) return
        // The website opens the app again after Google or Apple sign-in.
        else if (intent.data?.scheme == "org.vergecommon.app") stores.launch { stores.account.finishSocial(address) }
        else { navigator.go(Tab.Discover); AppLink.read(address, stores.service)?.let { if (navigator.tab == Tab.Discover) navigator.open(LinkedCoopScreen(it)) } }
    }
    private companion object { const val SOCIAL = "social" }
}
