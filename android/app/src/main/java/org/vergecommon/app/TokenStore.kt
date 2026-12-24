package org.vergecommon.app

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.io.File
import java.io.IOException
import java.security.GeneralSecurityException
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import org.vergecommon.app.core.DeviceCredential
import org.vergecommon.app.core.DiskFiles
import org.vergecommon.app.core.VergeException

/**
 * The sign-in is encrypted with a key that cannot leave this device's keystore,
 * kept out of backups, and bound to the service it was issued for.
 */
class TokenStore(private val file: File, private val origin: String) {
    private fun key(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").apply {
            init(
                KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .setKeySize(256).build(),
            )
        }.generateKey()
    }
    fun load(): String? = guarded {
        val data = DiskFiles.readBounded(file, 8192) ?: return@guarded null
        if (data.size <= IV_BYTES) throw IOException("short")
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, data, 0, IV_BYTES))
        cipher.updateAAD(origin.encodeToByteArray())
        cipher.doFinal(data, IV_BYTES, data.size - IV_BYTES).decodeToString()
    }
    fun save(token: String) {
        val credential = DeviceCredential.validate(token)
        guarded {
            val cipher = Cipher.getInstance(TRANSFORMATION).apply { init(Cipher.ENCRYPT_MODE, key()); updateAAD(origin.encodeToByteArray()) }
            DiskFiles.atomicWrite(cipher.iv + cipher.doFinal(credential.encodeToByteArray()), file)
        }
    }
    fun remove() { if (file.exists() && !file.delete()) throw unavailable() }
    private fun <T> guarded(work: () -> T): T = try { work() }
    catch (_: GeneralSecurityException) { throw unavailable() }
    catch (_: IOException) { throw unavailable() }
    private fun unavailable() = VergeException("This device’s protected key store is unavailable. Unlock your device and try again, or remove the saved sign-in and sign in again.")
    private companion object {
        const val ALIAS = "org.vergecommon.app.device-token"
        const val TRANSFORMATION = "AES/GCM/NoPadding"
        const val IV_BYTES = 12
    }
}
