package com.zihozium.mateunjari

import org.json.JSONObject

/** 웹 페이지가 보낸 메시지 `{id, op, ...}` 를 읽고, 답 `{id, ok, ...}` 를 만들어요. */
sealed class BridgeRequest {
    abstract val id: String

    data class SignIn(override val id: String, val webClientId: String) : BridgeRequest()
    data class SignOut(override val id: String) : BridgeRequest()
    data class Copy(override val id: String, val text: String) : BridgeRequest()
    data class Share(override val id: String, val text: String) : BridgeRequest()
}

sealed class ParseResult {
    data class Ok(val request: BridgeRequest) : ParseResult()

    /** id 를 읽을 수 있으면 id 로 실패를 알려 주고, 없으면 조용히 버려요. */
    data class Invalid(val id: String?) : ParseResult()
}

object BridgeMessage {
    const val MAX_TEXT = 100_000
    const val MAX_RAW = 200_000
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
            else -> ParseResult.Invalid(id)
        }
    }

    fun okReply(id: String, idToken: String? = null): String {
        val o = JSONObject().put("id", id).put("ok", true)
        if (idToken != null) o.put("idToken", idToken)
        return o.toString()
    }

    fun failReply(id: String, code: String): String =
        JSONObject().put("id", id).put("ok", false).put("code", code).toString()
}
