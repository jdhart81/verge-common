package org.vergecommon.app.core

import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json

/** Every message shown to a person is written here, never taken from an exception's internals. */
open class VergeException(message: String) : Exception(message)

val vergeJson = Json { ignoreUnknownKeys = true; encodeDefaults = true; explicitNulls = false }

fun String.isWithin(maximum: Int, required: Boolean = true) = length <= maximum && (!required || isNotBlank())

private val uuidShape = Regex("^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$")
fun isUuid(value: String) = uuidShape.matches(value)

/** One deployment serves both the app's requests and its browser links. */
class Service(val origin: String) {
    fun page(path: String, query: List<Pair<String, String>> = emptyList(), fragment: String? = null): String {
        val text = StringBuilder(origin).append('/').append(path)
        query.forEachIndexed { index, (name, value) ->
            text.append(if (index == 0) '?' else '&').append(encode(name)).append('=').append(encode(value))
        }
        if (fragment != null) text.append('#').append(encode(fragment))
        return text.toString()
    }
    /** Browser pages select a co-op with `coop`; API requests use `id`. */
    fun coopPage(path: String, id: String) = page(path, listOf("coop" to id))
    private fun encode(value: String) = URLEncoder.encode(value, "UTF-8").replace("+", "%20")
}

class HttpRequest(
    val url: String,
    val method: String = "GET",
    val headers: Map<String, String> = emptyMap(),
    val body: ByteArray? = null,
)
class HttpResult(val status: Int, val contentType: String?, val body: ByteArray, val location: String? = null) {
    val isJson get() = contentType == "application/json"
}
class OversizedResponse : IOException()

/**
 * No redirects, cookies or caches, and a bounded response, so a credential
 * only ever reaches the address it was built for.
 */
object Http {
    suspend fun send(request: HttpRequest, maximumBytes: Int, timeoutMillis: Int = 20_000): HttpResult =
        withContext(Dispatchers.IO) {
            val deadline = System.nanoTime() + timeoutMillis * 1_500_000L
            val connection = URL(request.url).openConnection() as HttpURLConnection
            try {
                connection.instanceFollowRedirects = false
                connection.useCaches = false
                connection.connectTimeout = timeoutMillis
                connection.readTimeout = timeoutMillis
                connection.requestMethod = request.method
                connection.setRequestProperty("Accept", "application/json")
                request.headers.forEach { (name, value) -> connection.setRequestProperty(name, value) }
                request.body?.let { body ->
                    connection.doOutput = true
                    // A streamed body is never silently resent by the platform.
                    connection.setFixedLengthStreamingMode(body.size)
                    connection.outputStream.use { it.write(body) }
                }
                val status = connection.responseCode
                val stream = if (status >= 400) connection.errorStream else connection.inputStream
                val bytes = ByteArrayOutputStream()
                stream?.use {
                    val buffer = ByteArray(16_384)
                    while (true) {
                        val count = it.read(buffer)
                        if (count < 0) break
                        if (bytes.size() + count > maximumBytes) throw OversizedResponse()
                        if (System.nanoTime() > deadline) throw IOException("deadline")
                        bytes.write(buffer, 0, count)
                    }
                }
                val type = connection.contentType?.substringBefore(';')?.trim()?.lowercase()
                HttpResult(status, type, bytes.toByteArray(), connection.getHeaderField("Location"))
            } finally {
                connection.disconnect()
            }
        }
}

typealias FileWriter = (ByteArray, File) -> Unit

object DiskFiles {
    /** Write beside the target, flush to disk, then replace it in one step. */
    val atomicWrite: FileWriter = { data, file ->
        val temporary = File(file.parentFile, ".${file.name}.tmp")
        FileOutputStream(temporary).use { it.write(data); it.flush(); it.fd.sync() }
        Files.move(temporary.toPath(), file.toPath(), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING)
    }
    /** Null when there is no file yet; throws when the file is larger than the limit. */
    fun readBounded(file: File, maximumBytes: Int): ByteArray? {
        if (!file.exists()) return null
        return FileInputStream(file).use { readBounded(it, maximumBytes) } ?: throw IOException("oversized")
    }
    fun readBounded(stream: java.io.InputStream, maximumBytes: Int): ByteArray? {
        val bytes = ByteArrayOutputStream()
        val buffer = ByteArray(16_384)
        while (true) {
            val count = stream.read(buffer)
            if (count < 0) return bytes.toByteArray()
            if (bytes.size() + count > maximumBytes) return null
            bytes.write(buffer, 0, count)
        }
    }
}
