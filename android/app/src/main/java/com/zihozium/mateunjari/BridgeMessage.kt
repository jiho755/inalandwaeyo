package com.zihozium.mateunjari

import org.json.JSONObject

/** 웹 페이지가 보낸 메시지 `{id, op, ...}` 를 읽고, 답 `{id, ok, ...}` 를 만들어요. */
sealed class BridgeRequest {
    abstract val id: String

    data class SignIn(override val id: String, val webClientId: String) : BridgeRequest()
    data class SignOut(override val id: String) : BridgeRequest()
    data class Copy(override val id: String, val text: String) : BridgeRequest()
    data class Share(override val id: String, val text: String) : BridgeRequest()

    /** 지문·얼굴 확인. action 은 "available"(쓸 수 있는지 묻기) 또는 "auth"(확인 창 띄우기). */
    data class Biometric(override val id: String, val action: String, val title: String, val cancel: String) : BridgeRequest()

    /** 상태 표시줄 글자색을 앱 화면 모드에 맞춰요. mode 는 system, light, dark. */
    data class Theme(override val id: String, val mode: String) : BridgeRequest()

    /** 답 알림을 받을 이 기기의 토큰. */
    data class PushToken(override val id: String) : BridgeRequest()

    /** 알림 허용 묻기. */
    data class PushPermission(override val id: String) : BridgeRequest()
    data class NotifySettings(override val id: String) : BridgeRequest()
}

sealed class ParseResult {
    data class Ok(val request: BridgeRequest) : ParseResult()

    /** id 를 읽을 수 있으면 id 로 실패를 알려 주고, 없으면 조용히 버려요. */
    data class Invalid(val id: String?) : ParseResult()
}

object BridgeMessage {
    const val MAX_TEXT = 100_000
    const val MAX_RAW = 200_000
    const val MAX_LABEL = 100
    private val idRe = Regex("^[A-Za-z0-9_-]{1,64}$")
    private val clientIdRe = Regex("^[A-Za-z0-9._-]{1,200}$")

    fun parse(raw: String?): ParseResult {
        if (raw == null || raw.length > MAX_RAW) return ParseResult.Invalid(null)
        val o = try {
            JSONObject(raw)
        } catch (e: Exception) {
            return ParseResult.Invalid(null)
        }
        val id = o.opt("id") as? String
        if (id == null || !idRe.matches(id)) return ParseResult.Invalid(null)
        val op = o.opt("op") as? String ?: return ParseResult.Invalid(id)
        return when (op) {
            "signIn" -> {
                val c = o.opt("webClientId") as? String
                if (c != null && clientIdRe.matches(c)) ParseResult.Ok(BridgeRequest.SignIn(id, c)) else ParseResult.Invalid(id)
            }
            "signOut" -> ParseResult.Ok(BridgeRequest.SignOut(id))
            "copy", "share" -> {
                val t = o.opt("text") as? String
                if (t == null || t.isEmpty() || t.length > MAX_TEXT) ParseResult.Invalid(id)
                else ParseResult.Ok(if (op == "copy") BridgeRequest.Copy(id, t) else BridgeRequest.Share(id, t))
            }
            "biometric" -> {
                val a = o.opt("action") as? String
                if (a != "available" && a != "auth") ParseResult.Invalid(id)
                else {
                    val title = (o.opt("title") as? String)?.take(MAX_LABEL).orEmpty()
                    val cancel = (o.opt("cancel") as? String)?.take(MAX_LABEL).orEmpty()
                    ParseResult.Ok(BridgeRequest.Biometric(id, a, title, cancel))
                }
            }
            "theme" -> {
                val m = o.opt("mode") as? String
                if (m == "system" || m == "light" || m == "dark") ParseResult.Ok(BridgeRequest.Theme(id, m)) else ParseResult.Invalid(id)
            }
            "pushToken" -> ParseResult.Ok(BridgeRequest.PushToken(id))
            "pushPermission" -> ParseResult.Ok(BridgeRequest.PushPermission(id))
            "notifySettings" -> ParseResult.Ok(BridgeRequest.NotifySettings(id))
            else -> ParseResult.Invalid(id)
        }
    }

    fun okReply(id: String, idToken: String? = null, available: Boolean? = null): String {
        val o = JSONObject().put("id", id).put("ok", true)
        if (idToken != null) o.put("idToken", idToken)
        if (available != null) o.put("available", available)
        return o.toString()
    }

    /** 토큰이 없으면 `token: null` 과 이유를 담아요. */
    fun tokenReply(id: String, token: String?, reason: String = "unavailable"): String {
        val o = JSONObject().put("id", id).put("ok", true)
        if (token != null) o.put("token", token) else o.put("token", JSONObject.NULL).put("reason", reason)
        return o.toString()
    }

    fun grantedReply(id: String, granted: Boolean): String =
        JSONObject().put("id", id).put("ok", true).put("granted", granted).toString()

    fun failReply(id: String, code: String): String =
        JSONObject().put("id", id).put("ok", false).put("code", code).toString()
}
