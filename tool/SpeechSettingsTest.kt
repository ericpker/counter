package dev.ericpker.counter

import org.junit.Assert.assertEquals
import org.junit.Test

class SpeechSettingsTest {
    @Test
    fun englishMatchingAndPriorityReflectTheRequestedLocale() {
        val english = listOf("en-US")
        val other = listOf("es-ES", "en-GB")
        assertEquals("installed", languageSupport("en-US", listOf("EN_us"), english, english))
        assertEquals("pending", languageSupport("en-US", other, listOf("en"), other))
        assertEquals("available", languageSupport("en-US", other, other, english))
        assertEquals("unknown", languageSupport("en-US", other, other, other))
        assertEquals("unknown", languageSupport("en-US", emptyList(), emptyList(), emptyList()))
    }

    @Test
    fun explicitUnitedStatesEnglishWinsOverAGenericEnglishStatus() {
        val generic = listOf("en")
        val us = listOf("EN_us")
        assertEquals("available", languageSupport("en-US", generic, emptyList(), us))
        assertEquals("available", languageSupport("en-US", emptyList(), generic, us))
        assertEquals("pending", languageSupport("en-US", generic, us, emptyList()))
    }

    @Test
    fun languageOnlyReplyMustBelongToTheRequestedLanguage() {
        val other = listOf("en", "es-ES")
        assertEquals("unknown", languageSupport("es-MX", other, emptyList(), emptyList()))
        assertEquals("installed", languageSupport("es-MX", listOf("es"), emptyList(), emptyList()))
        assertEquals("pending", languageSupport("es-MX", listOf("es"), listOf("ES_mx"), other))
    }
}
