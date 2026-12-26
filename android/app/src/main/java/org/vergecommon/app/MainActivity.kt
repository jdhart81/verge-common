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
import org.vergecommon.app.core.SocialSignIn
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
        returned(intent)
    }
    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); returned(intent) }
    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        model.stores.account.social?.let { outState.putString(SOCIAL, it.saved()) }
    }
    /** The website opens the app again after Google or Apple sign-in. */
    private fun returned(intent: Intent) {
        val address = intent.dataString ?: return
        if (intent.action == Intent.ACTION_VIEW) model.stores.launch { model.stores.account.finishSocial(address) }
    }
    private companion object { const val SOCIAL = "social" }
}
