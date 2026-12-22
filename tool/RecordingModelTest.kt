package dev.ericpker.counter

import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.ByteArrayOutputStream
import java.security.MessageDigest
import java.util.concurrent.CancellationException
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

class RecordingModelTest {
    @get:Rule val folder = TemporaryFolder()
    private val source = "vosk-model-small-en-us-0.15/"

    private fun archive(extra: String? = null): ByteArray {
        val data = ByteArrayOutputStream()
        ZipOutputStream(data).use { zip ->
            val files = listOf("am/final.mdl", "graph/Gr.fst", "graph/HCLr.fst", "conf/model.conf")
            for (name in files + listOfNotNull(extra)) {
                zip.putNextEntry(ZipEntry(source + name))
                zip.write(byteArrayOf(12, 21))
                zip.closeEntry()
            }
        }
        return data.toByteArray()
    }

    private fun hash(bytes: ByteArray) = MessageDigest.getInstance("SHA-256").digest(bytes).toHexString()

    @Test
    fun verifyBeforeInstallingAndRemoveOnlyTheModel() {
        val other = folder.newFile("other")
        val model = RecordingModel(folder.root)
        val bytes = archive()
        assertFalse(model.ready())
        assertThrows(IllegalStateException::class.java) {
            model.install(bytes.inputStream(), "wrong") { true }
        }
        assertFalse(model.ready())
        model.install(bytes.inputStream(), hash(bytes)) { true }
        assertTrue(model.ready())
        model.remove()
        assertFalse(model.ready())
        assertTrue(other.isFile)
    }

    @Test
    fun cancelDuringExtractionDeletesPartialFilesAndAllowsRetry() {
        val model = RecordingModel(folder.root)
        val bytes = archive()
        var calls = 0
        assertThrows(CancellationException::class.java) {
            model.install(bytes.inputStream(), hash(bytes)) { ++calls < 5 }
        }
        assertTrue(folder.root.list()!!.isEmpty())
        model.install(bytes.inputStream(), hash(bytes)) { true }
        assertTrue(model.ready())
    }

    @Test
    fun rejectTraversalEvenIfArchiveHashMatches() {
        val model = RecordingModel(folder.root)
        val bytes = archive("../../outside")
        assertThrows(IllegalArgumentException::class.java) {
            model.install(bytes.inputStream(), hash(bytes)) { true }
        }
        assertTrue(folder.root.list()!!.isEmpty())
    }
}
