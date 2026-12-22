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
        assertEquals(STAY, d("https://jiho755.github.io/mateunjari/"))
        assertEquals(STAY, d("https://jiho755.github.io/mateunjari/index.html"))
        assertEquals(STAY, d("https://jiho755.github.io/mateunjari/?a=1#x"))
        assertEquals(STAY, d("https://JIHO755.github.io:443/mateunjari/x"))
        assertEquals(STAY, d(UrlPolicy.START_URL))
    }

    @Test fun memberPageGoesOut() {
        assertEquals(EXTERNAL, d("https://jiho755.github.io/mateunjari/r/"))
        assertEquals(EXTERNAL, d("https://jiho755.github.io/mateunjari/r/#abc"))
        assertEquals(EXTERNAL, d("https://jiho755.github.io/mateunjari/r"))
        assertEquals(EXTERNAL, d("https://jiho755.github.io/mateunjari/./r/"))
        assertEquals(EXTERNAL, d("https://jiho755.github.io/mateunjari/x/../r/"))
        assertEquals(EXTERNAL, d("https://jiho755.github.io/mateunjari/%2e/r/"))
    }

    @Test fun otherPathsAndHostsGoOut() {
        assertEquals(EXTERNAL, d("https://jiho755.github.io/"))
        assertEquals(EXTERNAL, d("https://jiho755.github.io/other/"))
        assertEquals(EXTERNAL, d("https://jiho755.github.io/mateunjari"))
        assertEquals(EXTERNAL, d("https://jiho755.github.io/mateunjari-evil/"))
        assertEquals(EXTERNAL, d("https://jiho755.github.io/mateunjari/../other/"))
        assertEquals(EXTERNAL, d("https://jiho755.github.io/mateunjari/%2e%2e/other/"))
        assertEquals(EXTERNAL, d("https://jiho755.github.io/mateunjari/..%2fother/"))
        assertEquals(EXTERNAL, d("https://jiho755.github.io.evil.com/mateunjari/"))
        assertEquals(EXTERNAL, d("https://evil.com/mateunjari/"))
        assertEquals(EXTERNAL, d("https://jiho755.github.io@evil.com/mateunjari/"))
        assertEquals(EXTERNAL, d("https://user@jiho755.github.io/mateunjari/"))
        assertEquals(EXTERNAL, d("https://jiho755.github.io:8443/mateunjari/"))
        assertEquals(EXTERNAL, d("http://jiho755.github.io/mateunjari/"))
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
        assertEquals(IGNORE, d("//jiho755.github.io/mateunjari/"))
        assertEquals(IGNORE, d(""))
        assertEquals(IGNORE, d(null))
        assertEquals(IGNORE, d("not a url"))
        assertEquals(IGNORE, d("https://jiho755.github.io/mateunjari/ x"))
    }

    @Test fun backslashPathsAreNotTrusted() {
        assertEquals(EXTERNAL, d("https://jiho755.github.io/mateunjari/%5C..%5Cother/"))
    }

    @Test fun bridgeOriginAndPage() {
        assertTrue(UrlPolicy.isAppOrigin("https://jiho755.github.io"))
        assertFalse(UrlPolicy.isAppOrigin("https://jiho755.github.io.evil.com"))
        assertFalse(UrlPolicy.isAppOrigin("http://jiho755.github.io"))
        assertFalse(UrlPolicy.isAppOrigin(null))
        assertTrue(UrlPolicy.isAppPage("https://jiho755.github.io/mateunjari/"))
        assertFalse(UrlPolicy.isAppPage("https://jiho755.github.io/other/"))
        assertFalse(UrlPolicy.isAppPage("https://jiho755.github.io/mateunjari/r/"))
        assertFalse(UrlPolicy.isAppPage(null))
    }

    @Test fun noticeTabAddsHashOnlyForKnownTab() {
        assertEquals(UrlPolicy.START_URL + "#tab=off", UrlPolicy.startUrl("off"))
        assertEquals(UrlPolicy.START_URL, UrlPolicy.startUrl(null))
        assertEquals(UrlPolicy.START_URL, UrlPolicy.startUrl("x\"><"))
        assertEquals(UrlPolicy.Decision.STAY, UrlPolicy.decide(UrlPolicy.startUrl("off")))
    }
}
