package com.zihozium.mateunjari

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PhoneFontTest {
    private val base = "/data/app_fonts/0"

    @Test
    fun samsungLocation() {
        assertEquals("$base/RoseMary", PhoneFont.locPath("$base/RoseMary#로즈마리", base))
        assertEquals("$base/RoseMary", PhoneFont.locPath("RoseMary#Rosemary\n", base))
        for (t in listOf("", "default#default", "$base/default#default", "#x", "/etc/passwd#x", "$base/../x#x", "/data/app_fonts/10/A#A"))
            assertNull(t, PhoneFont.locPath(t, base))
    }

    @Test
    fun onlySingleFontFiles() {
        fun file(head: String) = head.toByteArray(Charsets.ISO_8859_1) + ByteArray(20)
        assertNotNull(PhoneFont.webFont(file("\u0000\u0001\u0000\u0000")))
        assertNotNull(PhoneFont.webFont(file("OTTO")))
        assertNull(PhoneFont.webFont(file("ttcf")))
        assertNull(PhoneFont.webFont(ByteArray(3)))
    }

    @Test
    fun builtInFonts() {
        assertTrue(PhoneFont.builtIn("/system/fonts/Roboto-Regular.ttf"))
        assertFalse(PhoneFont.builtIn("/data/app_fonts/0/RoseMary/DroidSans.ttf"))
        assertFalse(PhoneFont.builtIn(null))
    }
}
