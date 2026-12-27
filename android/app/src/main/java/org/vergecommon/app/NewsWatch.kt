package org.vergecommon.app

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import java.io.File
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import org.vergecommon.app.core.*

/** What this phone has told, kept out of backups. Only one sign-in at a time (NT1). */
class NewsFile(context: Context) {
    private val file = File(context.noBackupFilesDir, "news")
    var book: NewsBook?
        get() = try { DiskFiles.readBounded(file, 65_536)?.let { vergeJson.decodeFromString<NewsBook>(it.decodeToString()) } }
            catch (_: java.io.IOException) { null } catch (_: kotlinx.serialization.SerializationException) { null }
        set(value) { if (value == null) file.delete() else try { DiskFiles.atomicWrite(vergeJson.encodeToString(value).encodeToByteArray(), file) } catch (_: java.io.IOException) { } }
}

/** "Tell me what's new" (NT1 to NT5 in docs/GROWTH.md). Off until the person turns it on. */
class NewsWatch(private val context: Context, private val account: DeviceAccount) {
    private val file = NewsFile(context)
    private val board get() = context.getSystemService(NotificationManager::class.java)
    var on by mutableStateOf(false); private set
    var message by mutableStateOf<String?>(null)
    init { settle() }
    val allowed get() = Build.VERSION.SDK_INT < 33 || context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
    /** NT1: a sign-out or another person's sign-in turns it off and takes back what is still showing. */
    fun settle() { val book = file.book; if (book != null && book.session != account.bookSession) turnOff(); on = file.book != null }
    fun turnOn() {
        val session = account.bookSession ?: return
        if (!allowed || !board.areNotificationsEnabled()) { message = "This phone does not let VergeCommon show notifications. Allow them in Settings, then try again."; return }
        message = null; file.book = NewsBook(session, System.currentTimeMillis().toDouble()); on = file.book != null
        // NT4: the phone decides when. Never more often than each hour, and only with a connection.
        context.getSystemService(JobScheduler::class.java).schedule(
            JobInfo.Builder(JOB, ComponentName(context, NewsJob::class.java)).setPeriodic(3_600_000).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true).build(),
        )
    }
    fun turnOff() { file.book = null; on = false; context.getSystemService(JobScheduler::class.java).cancel(JOB); board.cancelAll() }
    /** NT3: Home just showed everything up to now. */
    fun looked() { val book = file.book ?: return; file.book = book.looked(System.currentTimeMillis().toDouble()); board.cancelAll() }

    companion object {
        const val JOB = 1
        private const val CHANNEL = "news"
        const val COOP = "coop"; const val POST = "post"; const val NEWS = "org.vergecommon.app.NEWS"
        /** One look, from the background: nothing here needs the app to be open. */
        suspend fun check(context: Context) {
            val service = Service(BuildConfig.ORIGIN); val file = NewsFile(context); val book = file.book ?: return
            val token = try { TokenStore(File(context.noBackupFilesDir, "device-token"), service.origin).load() } catch (_: VergeException) { null } ?: return
            if (FieldBook.digest(token) != book.session) return
            val answer = try { SocialClient(service, token).news(book.since) } catch (_: VergeException) { return }
            // Turned off, or someone else signed in, while the answer was on its way.
            val now = file.book?.takeIf { it.session == book.session } ?: return
            file.book = now.told(answer); val board = context.getSystemService(NotificationManager::class.java)
            board.createNotificationChannel(NotificationChannel(CHANNEL, "What’s new in your co-ops", NotificationManager.IMPORTANCE_DEFAULT))
            for (item in now.fresh(answer).reversed()) {
                val open = Intent(context, MainActivity::class.java).setAction(NEWS).setData(android.net.Uri.fromParts("news", item.key, null)).putExtra(COOP, item.coopId).putExtra(POST, item.postId)
                board.notify(item.key, JOB, android.app.Notification.Builder(context, CHANNEL).setSmallIcon(R.drawable.ic_news).setColor(0xFF17513B.toInt()).setContentTitle(item.title).setContentText(item.line)
                    .setAutoCancel(true).setGroup(item.coopId).setContentIntent(PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)).build())
            }
        }
    }
}

class NewsJob : JobService() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    override fun onStartJob(parameters: JobParameters): Boolean {
        scope.launch { try { NewsWatch.check(applicationContext) } finally { jobFinished(parameters, false) } }
        return true
    }
    override fun onStopJob(parameters: JobParameters) = false
    override fun onDestroy() { scope.cancel(); super.onDestroy() }
}
