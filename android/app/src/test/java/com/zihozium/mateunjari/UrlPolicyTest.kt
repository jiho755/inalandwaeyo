package com.zihozium.mateunjari

import com.zihozium.mateunjari.UrlPolicy.Decision.EXTERNAL
import com.zihozium.mateunjari.UrlPolicy.Decision.IGNORE
import com.zihozium.mateunjari.UrlPolicy.Decision.STAY
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class UrlPolicyTest {
    private fun d(u: String?) = UrlPolicy.decide(u)

    @Test fun appPagesStay() {
        assertEquals(STAY, d("https://inalandwaeyo.zihozium.com/"))
        assertEquals(STAY, d("https://inalandwaeyo.zihozium.com"))
        assertEquals(STAY, d("https://inalandwaeyo.zihozium.com/index.html"))
        assertEquals(STAY, d("https://inalandwaeyo.zihozium.com/?a=1#x"))
        assertEquals(STAY, d("https://inalandwaeyo.zihozium.com/terms.html"))
        assertEquals(STAY, d("https://INALANDWAEYO.zihozium.com:443/x"))
        assertEquals(STAY, d(UrlPolicy.START_URL))
    }

    @Test fun memberPageGoesOut() {
        assertEquals(EXTERNAL, d("https://inalandwaeyo.zihozium.com/r/"))
        assertEquals(EXTERNAL, d("https://inalandwaeyo.zihozium.com/r/#abc"))
        assertEquals(EXTERNAL, d("https://inalandwaeyo.zihozium.com/r"))
        assertEquals(EXTERNAL, d("https://inalandwaeyo.zihozium.com/./r/"))
        assertEquals(EXTERNAL, d("https://inalandwaeyo.zihozium.com/x/../r/"))
        assertEquals(EXTERNAL, d("https://inalandwaeyo.zihozium.com/%2e/r/"))
    }

    @Test fun otherHostsGoOut() {
        assertEquals(EXTERNAL, d("https://jiho755.github.io/mateunjari/"))
        assertEquals(EXTERNAL, d("https://zihozium.com/"))
        assertEquals(EXTERNAL, d("https://inalandwaeyo.zihozium.com.evil.com/"))
        assertEquals(EXTERNAL, d("https://evil.com/"))
        assertEquals(EXTERNAL, d("https://inalandwaeyo.zihozium.com@evil.com/"))
        assertEquals(EXTERNAL, d("https://user@inalandwaeyo.zihozium.com/"))
        assertEquals(EXTERNAL, d("https://inalandwaeyo.zihozium.com:8443/"))
        assertEquals(EXTERNAL, d("http://inalandwaeyo.zihozium.com/"))
        assertEquals(EXTERNAL, d("https://accounts.google.com/o/oauth2/auth"))
        assertEquals(EXTERNAL, d("mailto:a@b.c"))
        assertEquals(EXTERNAL, d("tel:+8210"))
    }

    @Test fun oddSchemesAreIgnored() {
        assertEquals(IGNORE, d("intent://scan/#Intent;scheme=zxing;end"))
        assertEquals(IGNORE, d("intent:#Intent;action=android.intent.action.VIEW;end"))
        assertEquals(IGNORE, d("javascript:alert(1)"))
        assertEquals(IGNORE, d("file:///etc/passwd"))
        assertEquals(IGNORE, d("content://x/y"))
        assertEquals(IGNORE, d("data:text/html,hi"))
        assertEquals(IGNORE, d("market://details?id=x"))
        assertEquals(IGNORE, d("kakaolink://send"))
        assertEquals(IGNORE, d("about:blank"))
        assertEquals(IGNORE, d("//inalandwaeyo.zihozium.com/"))
        assertEquals(IGNORE, d(""))
        assertEquals(IGNORE, d(null))
        assertEquals(IGNORE, d("not a url"))
        assertEquals(IGNORE, d("https://inalandwaeyo.zihozium.com/ x"))
    }

    @Test fun backslashPathsAreNotTrusted() {
        assertEquals(EXTERNAL, d("https://inalandwaeyo.zihozium.com/%5C..%5Cr/"))
    }

    @Test fun bridgeOriginAndPage() {
        assertTrue(UrlPolicy.isAppOrigin("https://inalandwaeyo.zihozium.com"))
        assertFalse(UrlPolicy.isAppOrigin("https://inalandwaeyo.zihozium.com.evil.com"))
        assertFalse(UrlPolicy.isAppOrigin("http://inalandwaeyo.zihozium.com"))
        assertFalse(UrlPolicy.isAppOrigin("https://jiho755.github.io"))
        assertFalse(UrlPolicy.isAppOrigin(null))
        assertTrue(UrlPolicy.isAppPage("https://inalandwaeyo.zihozium.com/"))
        assertFalse(UrlPolicy.isAppPage("https://inalandwaeyo.zihozium.com/r/"))
        assertFalse(UrlPolicy.isAppPage("https://jiho755.github.io/mateunjari/"))
        assertFalse(UrlPolicy.isAppPage(null))
    }

    @Test fun noticeTabAddsHashOnlyForKnownTab() {
        assertEquals(UrlPolicy.START_URL + "#tab=off", UrlPolicy.startUrl("off"))
        assertEquals(UrlPolicy.START_URL, UrlPolicy.startUrl(null))
        assertEquals(UrlPolicy.START_URL, UrlPolicy.startUrl("x\"><"))
        assertEquals(UrlPolicy.Decision.STAY, UrlPolicy.decide(UrlPolicy.startUrl("off")))
        val poll = "Abcdefghij0123456789"
        assertEquals(UrlPolicy.START_URL + "#tab=plan", UrlPolicy.startUrl("plan"))
        assertEquals(UrlPolicy.START_URL + "#tab=plan&poll=$poll", UrlPolicy.startUrl("plan", poll))
        assertEquals(UrlPolicy.START_URL + "#tab=plan", UrlPolicy.startUrl("plan", "x');alert(1)//"))
        assertEquals(UrlPolicy.START_URL + "#tab=off", UrlPolicy.startUrl("off", poll))
        assertEquals(UrlPolicy.Decision.STAY, UrlPolicy.decide(UrlPolicy.startUrl("plan", poll)))
    }
}
