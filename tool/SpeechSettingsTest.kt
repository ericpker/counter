package dev.ericpker.counter

import org.junit.Assert.assertEquals
import org.junit.Test

class SpeechSettingsTest {
    @Test
    fun englishMatchingAndPriorityReflectTheRequestedLocale() {
        val english = listOf("en-US")
        val other = listOf("es-ES", "en-GB")
        assertEquals("installed", englishSupport(listOf("EN_us"), english, english))
        assertEquals("pending", englishSupport(other, listOf("en"), other))
        assertEquals("available", englishSupport(other, other, english))
        assertEquals("unknown", englishSupport(other, other, other))
        assertEquals("unknown", englishSupport(emptyList(), emptyList(), emptyList()))
    }

    @Test
    fun explicitUnitedStatesEnglishWinsOverAGenericEnglishStatus() {
        val generic = listOf("en")
        val us = listOf("EN_us")
        assertEquals("available", englishSupport(generic, emptyList(), us))
        assertEquals("available", englishSupport(emptyList(), generic, us))
        assertEquals("pending", englishSupport(generic, us, emptyList()))
    }
}
