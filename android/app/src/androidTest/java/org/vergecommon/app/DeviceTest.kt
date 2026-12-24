package org.vergecommon.app

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.media.ExifInterface
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import java.io.ByteArrayInputStream
import java.io.File
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.vergecommon.app.core.EvidenceQueueException
import org.vergecommon.app.core.VergeException

/** Parts that need Android itself: photo rebuilding and the device's key store. */
@RunWith(AndroidJUnit4::class)
class DeviceTest {
    private val folder = InstrumentationRegistry.getInstrumentation().targetContext.cacheDir

    @Test fun aPreparedPhotoIsUprightBoundedAndHasNoMetadata() {
        val source = File(folder, "source.jpg")
        source.outputStream().use { Bitmap.createBitmap(3000, 1500, Bitmap.Config.ARGB_8888).apply { eraseColor(Color.GREEN) }.compress(Bitmap.CompressFormat.JPEG, 90, it) }
        ExifInterface(source.path).apply {
            setAttribute(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_ROTATE_90.toString())
            setAttribute(ExifInterface.TAG_GPS_LATITUDE, "44/1,24/1,0/1"); setAttribute(ExifInterface.TAG_GPS_LATITUDE_REF, "N")
            setAttribute(ExifInterface.TAG_GPS_LONGITUDE, "73/1,12/1,0/1"); setAttribute(ExifInterface.TAG_GPS_LONGITUDE_REF, "W")
            setAttribute(ExifInterface.TAG_ARTIST, "Someone"); saveAttributes()
        }
        assertNotNull(ExifInterface(source.path).getAttribute(ExifInterface.TAG_GPS_LATITUDE))
        val prepared = EvidencePreparation.image(source.readBytes())
        val metadata = ExifInterface(ByteArrayInputStream(prepared.bytes))
        for (tag in listOf(ExifInterface.TAG_GPS_LATITUDE, ExifInterface.TAG_GPS_LONGITUDE, ExifInterface.TAG_ARTIST)) assertNull(metadata.getAttribute(tag))
        assertFalse(prepared.bytes.decodeToString().contains("Exif"))
        val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }.also { BitmapFactory.decodeByteArray(prepared.bytes, 0, prepared.bytes.size, it) }
        assertEquals(1024 to 2048, size.outWidth to size.outHeight)
    }
    @Test fun otherFilesAreRefused() {
        for (work in listOf<() -> Unit>({ EvidencePreparation.image("not an image".encodeToByteArray()) }, { EvidencePreparation.document("<html>".encodeToByteArray(), "text/html") },
            { EvidencePreparation.document("not a pdf".encodeToByteArray(), "application/pdf") }, { EvidencePreparation.document(byteArrayOf(-1, -2), "text/plain") })) {
            try { work(); fail() } catch (_: EvidenceQueueException) { }
        }
    }
    @Test fun theSignInIsEncryptedAndBoundToItsService() {
        val file = File(folder, "token-test").apply { delete() }
        val store = TokenStore(file, "https://vergecommon.com")
        assertNull(store.load())
        store.save("test-device-token-not-a-real-secret")
        assertFalse(file.readBytes().decodeToString().contains("test-device-token"))
        assertEquals("test-device-token-not-a-real-secret", store.load())
        try { TokenStore(file, "https://other.example").load(); fail() } catch (_: VergeException) { }
        store.remove(); assertNull(store.load())
    }
}
