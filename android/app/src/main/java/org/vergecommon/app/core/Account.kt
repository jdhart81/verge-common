package org.vergecommon.app.core

import java.io.IOException
import kotlinx.serialization.SerializationException
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.JsonPrimitive

enum class AccountAction(val path: String) { Login("login"), Register("register"), Recover("recover"), Logout("logout"), Delete("delete") }

@Serializable data class AccountUser(val id: String, val username: String, val displayName: String)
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
        recoveryCode: String = "", token: String? = null, confirmation: String = "",
    ): HttpRequest {
        val payload = linkedMapOf<String, String>()
        if (action == AccountAction.Login || action == AccountAction.Register || action == AccountAction.Recover) {
            val name = username.trim().lowercase()
            if (!usernameShape.matches(name)) throw AccountException("Use a username of 3–40 letters, numbers, underscores or hyphens, starting with a letter or number.")
            payload["username"] = name
        }
        if (action != AccountAction.Logout) {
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
        if (action == AccountAction.Logout || action == AccountAction.Delete) throw AccountException.invalid()
        val result: AccountSession = send(request(action, username, displayName, password, recoveryCode))
        DeviceCredential.validate(result.token)
        if (result.user.id.isEmpty() || result.user.username.isEmpty() || result.user.displayName.isEmpty() ||
            !result.expiresAt.isFinite() || result.expiresAt <= System.currentTimeMillis()
        ) throw AccountException.invalid()
        if (action != AccountAction.Login && (result.recoveryCode.isNullOrEmpty() || result.recoveryCode.length > 256)) throw AccountException.invalid()
        return result
    }
    suspend fun logout(token: String) {
        if (!send<AccountCompletion>(request(AccountAction.Logout, token = token)).ok) throw AccountException.invalid()
    }
    suspend fun delete(token: String, password: String, confirmation: String) {
        val result: AccountCompletion = send(request(AccountAction.Delete, password = password, token = token, confirmation = confirmation))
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
