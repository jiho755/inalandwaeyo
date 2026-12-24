package com.zihozium.mateunjari

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class BridgeMessageTest {
    private fun ok(raw: String) = (BridgeMessage.parse(raw) as ParseResult.Ok).request

    @Test fun parsesEachOp() {
        assertEquals(BridgeRequest.SignIn("n1", "abc-1.apps.googleusercontent.com"),
            ok("""{"id":"n1","op":"signIn","webClientId":"abc-1.apps.googleusercontent.com"}"""))
        assertEquals(BridgeRequest.SignOut("n2"), ok("""{"id":"n2","op":"signOut"}"""))
        assertEquals(BridgeRequest.Copy("n3", "안녕\n하세요"), ok("""{"id":"n3","op":"copy","text":"안녕\n하세요"}"""))
        assertEquals(BridgeRequest.Share("n4", "글"), ok("""{"id":"n4","op":"share","text":"글"}"""))
        assertEquals(BridgeRequest.Biometric("n5", "available", "", ""), ok("""{"id":"n5","op":"biometric","action":"available"}"""))
        assertEquals(BridgeRequest.Biometric("n6", "auth", "앱 잠금 해제", "비밀번호로 열기"),
            ok("""{"id":"n6","op":"biometric","action":"auth","title":"앱 잠금 해제","cancel":"비밀번호로 열기"}"""))
        assertEquals(BridgeRequest.Theme("n7", "dark"), ok("""{"id":"n7","op":"theme","mode":"dark"}"""))
        assertEquals(BridgeRequest.Theme("n7", "light", "#f6f1eb", "en"), ok("""{"id":"n7","op":"theme","mode":"light","bg":"#f6f1eb","lang":"en"}"""))
        assertEquals(BridgeRequest.Theme("n7", "light"), ok("""{"id":"n7","op":"theme","mode":"light","bg":"red","lang":"fr"}"""))
    }

    @Test fun parsesPushOpsAndReplies() {
        assertEquals(BridgeRequest.PushToken("n8"), ok("""{"id":"n8","op":"pushToken"}"""))
        assertEquals(BridgeRequest.PushPermission("n9"), ok("""{"id":"n9","op":"pushPermission"}"""))
        assertEquals(BridgeRequest.NotifySettings("n10"), ok("""{"id":"n10","op":"notifySettings"}"""))
        assertEquals("abc", JSONObject(BridgeMessage.tokenReply("n8", "abc")).getString("token"))
        val none = JSONObject(BridgeMessage.tokenReply("n8", null, "not-configured"))
        assertTrue(none.getBoolean("ok")); assertTrue(none.isNull("token")); assertEquals("not-configured", none.getString("reason"))
        assertFalse(JSONObject(BridgeMessage.grantedReply("n9", false)).getBoolean("granted"))
    }

    @Test fun extraFieldsAreIgnored() {
        assertEquals(BridgeRequest.SignOut("n2"), ok("""{"id":"n2","op":"signOut","x":1}"""))
        // nonce 는 쓰지 않아요
        assertEquals(BridgeRequest.SignIn("n1", "abc"), ok("""{"id":"n1","op":"signIn","webClientId":"abc","nonce":"zzz"}"""))
    }

    @Test fun rejectsBadMessages() {
        assertEquals(ParseResult.Invalid(null), BridgeMessage.parse(null))
        assertEquals(ParseResult.Invalid(null), BridgeMessage.parse(""))
        assertEquals(ParseResult.Invalid(null), BridgeMessage.parse("not json"))
        assertEquals(ParseResult.Invalid(null), BridgeMessage.parse("[1,2]"))
        assertEquals(ParseResult.Invalid(null), BridgeMessage.parse("""{"op":"signOut"}"""))
        assertEquals(ParseResult.Invalid(null), BridgeMessage.parse("""{"id":5,"op":"signOut"}"""))
        assertEquals(ParseResult.Invalid(null), BridgeMessage.parse("""{"id":"a b","op":"signOut"}"""))
        assertEquals(ParseResult.Invalid("n1"), BridgeMessage.parse("""{"id":"n1"}"""))
        assertEquals(ParseResult.Invalid("n1"), BridgeMessage.parse("""{"id":"n1","op":"format"}"""))
        assertEquals(ParseResult.Invalid("n1"), BridgeMessage.parse("""{"id":"n1","op":7}"""))
        assertEquals(ParseResult.Invalid("n1"), BridgeMessage.parse("""{"id":"n1","op":"signIn"}"""))
        assertEquals(ParseResult.Invalid("n1"), BridgeMessage.parse("""{"id":"n1","op":"signIn","webClientId":""}"""))
        assertEquals(ParseResult.Invalid("n1"), BridgeMessage.parse("""{"id":"n1","op":"signIn","webClientId":"a b"}"""))
        assertEquals(ParseResult.Invalid("n1"), BridgeMessage.parse("""{"id":"n1","op":"copy"}"""))
        assertEquals(ParseResult.Invalid("n1"), BridgeMessage.parse("""{"id":"n1","op":"copy","text":""}"""))
        assertEquals(ParseResult.Invalid("n1"), BridgeMessage.parse("""{"id":"n1","op":"share","text":5}"""))
        assertEquals(ParseResult.Invalid("n1"), BridgeMessage.parse("""{"id":"n1","op":"biometric"}"""))
        assertEquals(ParseResult.Invalid("n1"), BridgeMessage.parse("""{"id":"n1","op":"biometric","action":"enroll"}"""))
        assertEquals(ParseResult.Invalid("n1"), BridgeMessage.parse("""{"id":"n1","op":"theme","mode":"blue"}"""))
        assertEquals(ParseResult.Invalid("n1"), BridgeMessage.parse("""{"id":"n1","op":"theme"}"""))
    }

    @Test fun rejectsHugeInput() {
        val big = "x".repeat(BridgeMessage.MAX_TEXT + 1)
        assertEquals(ParseResult.Invalid("n1"), BridgeMessage.parse("""{"id":"n1","op":"copy","text":"$big"}"""))
        assertEquals(ParseResult.Invalid(null), BridgeMessage.parse("x".repeat(BridgeMessage.MAX_RAW + 1)))
    }

    @Test fun parsesShareImage() {
        assertEquals(BridgeRequest.ShareImage("n11", "운영팀-2027-01-배정표.png", "iVBORw0K"),
            ok("""{"id":"n11","op":"shareImage","name":"운영팀-2027-01-배정표.png","data":"iVBORw0K"}"""))
        // 일반 메시지 한도(MAX_RAW)보다 큰 이미지도 받아요
        val big = "A".repeat(BridgeMessage.MAX_RAW + 4)
        assertEquals(BridgeRequest.ShareImage("n1", "a.png", big), ok("""{"id":"n1","op":"shareImage","name":"a.png","data":"$big"}"""))
    }

    @Test fun rejectsBadShareImage() {
        fun bad(fields: String) = assertEquals(ParseResult.Invalid("n1"), BridgeMessage.parse("""{"id":"n1","op":"shareImage"$fields}"""))
        bad("")
        bad(""","name":"a.png"""")
        bad(""","data":"AAAA"""")
        bad(""","name":"","data":"AAAA"""")
        bad(""","name":"${"a".repeat(BridgeMessage.MAX_FILE_NAME + 1)}","data":"AAAA"""")
        bad(""","name":"a.png","data":""""")
        bad(""","name":"a.png","data":5""")
        bad(""","name":"a.png","data":"AAA"""")
        bad(""","name":"a.png","data":"data:image/png;base64,AAAA"""")
        bad(""","name":"a.png","data":"AA=A"""")
        bad(""","name":"a.png","data":"${"A".repeat((BridgeMessage.MAX_IMAGE_BYTES / 3 + 1) * 4)}"""")
    }

    @Test fun cleansFileNames() {
        assertEquals("운영팀-2027-01-배정표.png", BridgeMessage.safeFileName("운영팀-2027-01-배정표.png"))
        assertEquals("_a_b_c.png", BridgeMessage.safeFileName("../a/b\\c.png"))
        assertEquals("image.png", BridgeMessage.safeFileName(".."))
    }

    @Test fun repliesAreJson() {
        val a = JSONObject(BridgeMessage.okReply("n1", "tok"))
        assertEquals("n1", a.getString("id")); assertTrue(a.getBoolean("ok")); assertEquals("tok", a.getString("idToken"))
        val b = JSONObject(BridgeMessage.okReply("n2"))
        assertTrue(b.getBoolean("ok")); assertFalse(b.has("idToken"))
        val d = JSONObject(BridgeMessage.okReply("n4", available = true))
        assertTrue(d.getBoolean("ok")); assertTrue(d.getBoolean("available"))
        val c = JSONObject(BridgeMessage.failReply("n3", "cancelled"))
        assertFalse(c.getBoolean("ok")); assertEquals("cancelled", c.getString("code")); assertNull(c.opt("idToken"))
    }
}
