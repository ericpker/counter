package dev.ericpker.counter

import java.io.File
import java.io.InputStream
import java.net.URI
import java.security.DigestInputStream
import java.security.MessageDigest
import java.util.concurrent.CancellationException
import java.util.zip.ZipInputStream
import javax.net.ssl.HttpsURLConnection

/** Only the explicit download command uses the network. All access runs on one worker. */
internal class RecordingModel(parent: File) {
    companion object {
        private const val NAME = "vosk-model-small-en-us-0.15"
        private const val SHA256 = "30f26242c4eb449f948e42cb302dd7a686cb29a3423a8367f99ff41780942498"
        private val REQUIRED = listOf("am/final.mdl", "graph/Gr.fst", "graph/HCLr.fst", "conf/model.conf")
    }

    val directory = File(parent, NAME)
    private val staging = File(parent, "$NAME.pending")

    private fun complete(folder: File) = REQUIRED.all { File(folder, it).length() > 0 }

    fun ready(): Boolean {
        // Also reclaim an unfinished download left by a killed process.
        if (staging.exists()) staging.deleteRecursively()
        return complete(directory)
    }

    fun remove() {
        check(staging.deleteRecursively() && directory.deleteRecursively())
    }

    fun download(active: () -> Boolean) {
        if (ready()) return
        if (!active()) throw CancellationException()
        val connection = URI("https://alphacephei.com/vosk/models/$NAME.zip").toURL()
            .openConnection() as HttpsURLConnection
        try {
            connection.instanceFollowRedirects = false
            connection.useCaches = false
            connection.connectTimeout = 15000
            connection.readTimeout = 15000
            check(connection.responseCode == 200)
            connection.inputStream.use { install(it, SHA256, active) }
        } finally {
            connection.disconnect()
        }
    }

    // Verify the entire ZIP before unpacking. Keep the archive and partial output
    // out of the recognizer's path until the final directory rename succeeds.
    fun install(source: InputStream, sha256: String, active: () -> Boolean) {
        val buffer = ByteArray(64 * 1024)
        fun copy(input: InputStream, destination: File, limit: Int): Int {
            var total = 0
            destination.outputStream().use { out ->
                while (true) {
                    if (!active()) throw CancellationException()
                    val n = input.read(buffer)
                    if (n < 0) break
                    total += n
                    check(total <= limit)
                    out.write(buffer, 0, n)
                }
            }
            return total
        }

        check(staging.deleteRecursively() && staging.mkdir())
        try {
            val file = File(staging, "download.zip")
            val digest = MessageDigest.getInstance("SHA-256")
            copy(DigestInputStream(source, digest), file, 42_000_000)
            check(digest.digest().toHexString() == sha256)
            val model = File(staging, NAME)
            val prefix = model.canonicalPath + File.separator
            var remaining = 71_000_000
            ZipInputStream(file.inputStream().buffered()).use { zip ->
                while (true) {
                    val entry = zip.nextEntry ?: break
                    if (!active()) throw CancellationException()
                    if (entry.isDirectory) continue
                    val output = File(staging, entry.name)
                    require(output.canonicalPath.startsWith(prefix))
                    output.parentFile!!.mkdirs()
                    remaining -= copy(zip, output, remaining)
                }
            }
            check(complete(model))
            if (!active()) throw CancellationException()
            check(directory.deleteRecursively() && model.renameTo(directory))
        } finally {
            staging.deleteRecursively()
        }
    }
}
