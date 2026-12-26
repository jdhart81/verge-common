package org.vergecommon.app

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue

/**
 * A screen owns what the person has typed and any request waiting to be retried,
 * so turning the phone never loses a retry identity.
 */
abstract class Screen(val title: String) {
    /** True while leaving would interrupt a request. */
    open val busy get() = false
    /** Set to ask before leaving. */
    open val leaveWarning: String? get() = null
    /** Closed whenever the signed-in account changes. */
    open val isPrivate get() = false
}
enum class Tab(val label: String) { Home("Home"), Discover("Discover"), Coops("My co-ops"), Journal("Journal"), Support("Support") }

class Navigator {
    var tab by mutableStateOf(Tab.Discover); private set
    private val stacks = Tab.entries.associateWith { mutableStateListOf<Screen>() }
    var confirmingLeave by mutableStateOf<String?>(null)
    val top: Screen? get() = stacks.getValue(tab).lastOrNull()
    val screens: List<Screen> get() = stacks.values.flatten()
    fun open(screen: Screen) { stacks.getValue(tab).add(screen) }
    fun select(next: Tab) {
        if (top?.busy == true) return
        if (next == tab) while (top != null && top?.leaveWarning == null) close() else tab = next
    }
    /** One screen sending the person to another tab, at its first page. */
    fun go(next: Tab) { if (top?.busy != true) tab = next }
    fun back() {
        val screen = top ?: return
        if (screen.busy) return
        val warning = screen.leaveWarning
        if (warning != null) confirmingLeave = warning else close()
    }
    fun close() { confirmingLeave = null; stacks.getValue(tab).removeLastOrNull() }
    fun close(screen: Screen) { confirmingLeave = null; stacks.values.forEach { it.remove(screen) } }
    fun leavePrivate() { stacks.values.forEach { stack -> stack.removeAll { it.isPrivate } } }
}
