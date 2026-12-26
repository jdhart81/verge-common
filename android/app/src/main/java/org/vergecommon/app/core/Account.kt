package org.vergecommon.app.core

import java.io.IOException
import java.net.URI
import java.net.URISyntaxException
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64
import kotlinx.serialization.SerializationException
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.JsonPrimitive

enum class AccountAction(val path: String) { Login("login"), Register("register"), Recover("recover"), Social("social"), Logout("logout"), Delete("delete") }

@Serializable data class AccountUser(
    val id: String, val username: String, val displayName: String,
    /** Sent only when this device's own identity is read. */
    val hasPassword: Boolean? = null, val providers: List<String>? = null,
)
enum class SocialProvider(val path: String) { Google("google"), Apple("apple") }
/**
 * Google and Apple sign-in, done on the website in the person's own browser. The app keeps a secret and sends
 * only its digest; the website returns a one-time code that works only with that secret. The app never sees a
 * Google or Apple password, code or token.
 */
class SocialSignIn(val provider: SocialProvider, val deleting: Boolean = false, val verifier: String = secret(), val state: String = secret()) {
    fun page(service: Service) = service.page("auth/social/app/${provider.path}", listOfNotNull(
        "challenge" to challenge(verifier), "state" to state, if (deleting) "purpose" to "delete" else null,
    ))
    fun answers(address: String) = value(address, "state") == state
    /** The one-time code in the address the website opened, or null if the person stopped there. */
    fun code(address: String): String? {
        if (!answers(address)) throw AccountException.invalid()
        if (value(address, "error") == "cancelled") return null
        return value(address, "code")?.takeIf(shape::matches) ?: throw AccountException.invalid()
    }
    private fun value(address: String, name: String): String? {
        val uri = try { URI(address) } catch (_: URISyntaxException) { return null }
        if (uri.scheme != SCHEME) return null
        return uri.rawQuery.orEmpty().split('&').filter { it.startsWith("$name=") }.singleOrNull()?.substringAfter('=')
    }
    /** Kept with the screen, so a phone that closes the app behind the browser can still finish. */
    fun saved() = listOf(provider.name, deleting.toString(), verifier, state).joinToString(" ")
    companion object {
        const val SCHEME = "org.vergecommon.app"
        private val shape = Regex("^[A-Za-z0-9_-]{43}$")
        private fun text(bytes: ByteArray) = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)
        private fun secret() = text(ByteArray(32).also { SecureRandom().nextBytes(it) })
        fun challenge(verifier: String) = text(MessageDigest.getInstance("SHA-256").digest(verifier.encodeToByteArray()))
        fun restore(saved: String?): SocialSignIn? {
            val parts = saved?.split(' ')?.takeIf { it.size == 4 } ?: return null
            return SocialSignIn(SocialProvider.entries.find { it.name == parts[0] } ?: return null, parts[1].toBoolean(), parts[2], parts[3])
        }
    }
}
@Serializable class AccountSession(val user: AccountUser, val token: String, val expiresAt: Double, val recoveryCode: String? = null) {
    /** The code in groups of four, so it can be written down correctly. The spaces are ignored when it is entered. */
    val readableRecoveryCode get() = recoveryCode.orEmpty().chunked(4).joinToString(" ")
}
@Serializable class AccountCompletion(val ok: Boolean, val deleted: Boolean? = null)
@Serializable class AccountIdentity(val user: AccountUser)

class AccountException(message: String) : VergeException(message) {
    companion object {
        fun invalid() = AccountException("The account service returned an unsupported response. Please try again or use the website.")
        fun unavailable() = AccountException("Couldn’t reach your account. If you were creating an account, try signing in before registering again. If password recovery lost its connection, try signing in with your new password.")
    }
}

object DeviceCredential {
    fun validate(input: String): String {
        val token = input.trim()
        if (token.length !in 20..2048 || !token.all { it.code in 33..126 }) {
            throw AccountException("Paste a personal device token from your VergeCommon account.")
        }
        return token
    }
}

/** The error text a service sends is shown as plain text and cut to a readable length. */
internal fun serviceMessage(result: HttpResult, maximum: Int): String? = try {
    (vergeJson.parseToJsonElement(result.body.decodeToString()).jsonObject["error"] as? JsonPrimitive)
        ?.takeIf { it.isString }?.contentOrNull?.take(maximum)
} catch (_: IllegalArgumentException) { null }

/** Passwords and recovery codes go only to the service's own address and are never stored. */
class AccountClient(private val service: Service) {
    fun request(
        action: AccountAction, username: String = "", displayName: String = "", password: String = "",
        recoveryCode: String = "", token: String? = null, confirmation: String = "", code: String? = null, verifier: String = "",
    ): HttpRequest {
        val payload = linkedMapOf<String, String>()
        if (action == AccountAction.Login || action == AccountAction.Register || action == AccountAction.Recover) {
            val name = username.trim().lowercase()
            if (!usernameShape.matches(name)) throw AccountException("Use a username of 3–40 letters, numbers, underscores or hyphens, starting with a letter or number.")
            payload["username"] = name
        }
        if (code != null && (action == AccountAction.Social || action == AccountAction.Delete)) {
            payload["code"] = code; payload["verifier"] = verifier
        } else if (action != AccountAction.Logout) {
            if (action == AccountAction.Social) throw AccountException.invalid()
            if (password.length !in 12..128) throw AccountException("Use a password of 12 to 128 characters.")
            payload["password"] = password
        }
        if (action == AccountAction.Register) {
            val display = displayName.trim()
            if (!display.isWithin(80)) throw AccountException("Enter a display name of 1 to 80 characters.")
            payload["displayName"] = display
            // The button reads "Agree and create account" beside the Terms of Use link.
            payload["acceptTerms"] = "yes"
        }
        if (action == AccountAction.Recover) {
            val code = recoveryCode.trim().replace(" ", "")
            if (code.length !in 20..256 || !code.all { it.code in 33..126 }) throw AccountException("Enter the recovery code you saved when creating or recovering your account.")
            payload["recoveryCode"] = code
        }
        if (action == AccountAction.Delete) {
            if (confirmation != "DELETE") throw AccountException("Type DELETE to confirm permanent account deletion.")
            payload["confirmation"] = confirmation
        }
        val headers = linkedMapOf("Origin" to service.origin, "Content-Type" to "application/json")
        if (action == AccountAction.Logout || action == AccountAction.Delete) {
            headers["Authorization"] = "Bearer ${DeviceCredential.validate(token ?: throw WorkspaceException.unauthorized())}"
        }
        return HttpRequest(service.page("auth/native/${action.path}"), "POST", headers, vergeJson.encodeToString(payload).encodeToByteArray())
    }
    private suspend inline fun <reified T> send(request: HttpRequest): T {
        val result = try { Http.send(request, MAXIMUM_BYTES) }
        catch (_: OversizedResponse) { throw AccountException.invalid() }
        catch (_: IOException) { throw AccountException.unavailable() }
        return decode(result)
    }
    suspend fun authenticate(
        action: AccountAction, username: String, displayName: String = "", password: String, recoveryCode: String = "",
    ): AccountSession {
        if (action == AccountAction.Logout || action == AccountAction.Delete || action == AccountAction.Social) throw AccountException.invalid()
        val result = session(request(action, username, displayName, password, recoveryCode))
        if (action != AccountAction.Login && result.recoveryCode == null) throw AccountException.invalid()
        return result
    }
    /** A new account comes with its recovery code; a returning person has none to save. */
    suspend fun authenticate(code: String, verifier: String) = session(request(AccountAction.Social, code = code, verifier = verifier))
    private suspend fun session(request: HttpRequest): AccountSession {
        val result: AccountSession = send(request)
        DeviceCredential.validate(result.token)
        if (result.user.id.isEmpty() || result.user.username.isEmpty() || result.user.displayName.isEmpty() ||
            !result.expiresAt.isFinite() || result.expiresAt <= System.currentTimeMillis()
        ) throw AccountException.invalid()
        if (result.recoveryCode != null && result.recoveryCode.length !in 1..256) throw AccountException.invalid()
        return result
    }
    suspend fun logout(token: String) {
        if (!send<AccountCompletion>(request(AccountAction.Logout, token = token)).ok) throw AccountException.invalid()
    }
    suspend fun delete(token: String, password: String = "", confirmation: String, code: String? = null, verifier: String = "") {
        val result: AccountCompletion = send(request(AccountAction.Delete, password = password, token = token, confirmation = confirmation, code = code, verifier = verifier))
        if (!result.ok || result.deleted != true) throw AccountException.invalid()
    }
    companion object {
        const val MAXIMUM_BYTES = 65_536
        private val usernameShape = Regex("^[a-z0-9][a-z0-9_-]{2,39}$")
        inline fun <reified T> decode(result: HttpResult): T {
            if (!result.isJson || result.status in 300..399) throw AccountException.invalid()
            if (result.status in 400..499 || result.status == 503) throw AccountException(rejection(result))
            if (result.status != 200 && result.status != 201) throw AccountException.unavailable()
            return try { vergeJson.decodeFromString<T>(result.body.decodeToString()) }
            catch (_: SerializationException) { throw AccountException.invalid() }
        }
        @PublishedApi internal fun rejection(result: HttpResult) =
            serviceMessage(result, 1000) ?: "The account service declined this request. Check your details and try again."
    }
}
