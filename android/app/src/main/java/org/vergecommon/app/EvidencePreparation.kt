package org.vergecommon.app

import android.content.ContentResolver
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.net.Uri
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.charset.CharacterCodingException
import org.vergecommon.app.core.DiskFiles
import org.vergecommon.app.core.EvidenceItem
import org.vergecommon.app.core.EvidenceQueueException
import org.vergecommon.app.core.PreparedFile
import org.vergecommon.app.core.SocialClient

/** Rebuilds a photo from its pixels, so location and other metadata never leave with it. */
object EvidencePreparation {
    private const val MAXIMUM_SOURCE_BYTES = 20 * 1024 * 1024
    private const val MAXIMUM_EDGE = 2048

    fun read(resolver: ContentResolver, uri: Uri): PreparedFile {
        val type = resolver.getType(uri).orEmpty().lowercase()
        val data = try {
            resolver.openInputStream(uri)?.use { DiskFiles.readBounded(it, MAXIMUM_SOURCE_BYTES) ?: throw capacity() } ?: throw invalid()
        } catch (_: IOException) { throw invalid() } catch (_: SecurityException) { throw invalid() }
        return if (type.startsWith("image/")) image(data) else document(data, type)
    }
    /** A photo for a post: smaller, and redrawn the same way. */
    fun postPhoto(resolver: ContentResolver, uri: Uri): PreparedFile {
        val data = try {
            resolver.openInputStream(uri)?.use { DiskFiles.readBounded(it, MAXIMUM_SOURCE_BYTES) ?: throw capacity() } ?: throw invalid()
        } catch (_: IOException) { throw invalid() } catch (_: SecurityException) { throw invalid() }
        return postPhoto(data)
    }
    fun postPhoto(data: ByteArray) = redraw(data, 1600, SocialClient.MAXIMUM_PHOTO_BYTES, "photo.jpg")
    fun image(data: ByteArray) = redraw(data, MAXIMUM_EDGE, EvidenceItem.MAXIMUM_BYTES, "field-evidence.jpg")
    private fun redraw(data: ByteArray, edge: Int, limit: Int, name: String): PreparedFile {
        val bitmap = try {
            ImageDecoder.decodeBitmap(ImageDecoder.createSource(ByteBuffer.wrap(data))) { decoder, info, _ ->
                if (info.isAnimated) throw invalid()
                decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                val longest = maxOf(info.size.width, info.size.height)
                if (longest > edge) decoder.setTargetSize(
                    (info.size.width.toLong() * edge / longest).toInt().coerceAtLeast(1),
                    (info.size.height.toLong() * edge / longest).toInt().coerceAtLeast(1),
                )
            }
        } catch (_: IOException) { throw invalid() }
        try {
            for (quality in listOf(85, 65, 45)) {
                val output = ByteArrayOutputStream()
                if (!bitmap.compress(Bitmap.CompressFormat.JPEG, quality, output)) throw invalid()
                if (output.size() <= limit) return PreparedFile(output.toByteArray(), name, "image/jpeg")
            }
        } finally { bitmap.recycle() }
        throw capacity()
    }
    fun document(data: ByteArray, type: String): PreparedFile {
        if (data.isEmpty() || data.size > EvidenceItem.MAXIMUM_BYTES) throw capacity()
        if (type == "application/pdf" && data.size > 5 && data.decodeToString(0, 5) == "%PDF-") return PreparedFile(data, "field-evidence.pdf", "application/pdf")
        if (type == "text/plain") {
            try { data.decodeToString(throwOnInvalidSequence = true) } catch (_: CharacterCodingException) { throw invalid() }
            return PreparedFile(data, "field-evidence.txt", "text/plain")
        }
        throw invalid()
    }
    private fun invalid() = EvidenceQueueException(EvidenceQueueException.Kind.Invalid)
    private fun capacity() = EvidenceQueueException(EvidenceQueueException.Kind.Capacity)
}
