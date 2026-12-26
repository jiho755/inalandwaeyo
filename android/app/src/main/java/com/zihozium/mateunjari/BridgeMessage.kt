package com.zihozium.mateunjari

import org.json.JSONArray
import org.json.JSONObject

/** 웹 페이지가 보낸 메시지 `{id, op, ...}` 를 읽고, 답 `{id, ok, ...}` 를 만들어요. */
sealed class BridgeRequest {
    abstract val id: String

    data class SignIn(override val id: String, val webClientId: String) : BridgeRequest()
    data class SignOut(override val id: String) : BridgeRequest()
    data class Copy(override val id: String, val text: String) : BridgeRequest()
    data class Share(override val id: String, val text: String) : BridgeRequest()

    /** PNG 이미지를 공유해요. data 는 'data:' 머리말 없는 base64. */
    data class ShareImage(override val id: String, val name: String, val data: String) : BridgeRequest()

    /** 지문·얼굴 확인. action 은 "available"(쓸 수 있는지 묻기) 또는 "auth"(확인 창 띄우기). */
    data class Biometric(override val id: String, val action: String, val title: String, val cancel: String) : BridgeRequest()

    /**
     * 상태 표시줄 글자색과 그 자리의 바탕색을 앱 화면에 맞춰요. mode 는 system, light, dark.
     * bg 는 "#rrggbb". 웹이 바탕색을 모르면 없어요.
     */
    data class Theme(override val id: String, val mode: String, val bg: String? = null) : BridgeRequest()

    /** 답 알림을 받을 이 기기의 토큰. */
    data class PushToken(override val id: String) : BridgeRequest()

    /** 알림 허용 묻기. */
    data class PushPermission(override val id: String) : BridgeRequest()
    data class NotifySettings(override val id: String) : BridgeRequest()

    /** 구독 요금제와 가격. */
    data class BillingInfo(override val id: String) : BridgeRequest()

    /** 구독 구매. plan 은 monthly, yearly. account 는 sha256(uid) 소문자 hex. */
    data class Buy(override val id: String, val plan: String, val account: String) : BridgeRequest()

    /** 지금 가진 구독. */
    data class Purchases(override val id: String) : BridgeRequest()
}

/** trial 은 지금 받을 수 있는 무료 기간(P1M). 없으면 null. */
data class BillingPlan(val plan: String, val price: String, val micros: Long, val currency: String, val trial: String?)

/** state 는 purchased, pending. */
data class BillingPurchase(val token: String, val state: String, val renews: Boolean)

sealed class ParseResult {
    data class Ok(val request: BridgeRequest) : ParseResult()

    /** id 를 읽을 수 있으면 id 로 실패를 알려 주고, 없으면 조용히 버려요. */
    data class Invalid(val id: String?) : ParseResult()
}

object BridgeMessage {
    const val MAX_TEXT = 100_000
    const val MAX_RAW = 200_000
    const val MAX_LABEL = 100
    const val MAX_FILE_NAME = 100
    const val MAX_IMAGE_BYTES = 8 * 1024 * 1024
    /** shareImage 만 이만큼 긴 메시지를 받아요. JSON 이 base64 의 '/' 를 '\/' 로 쓰면 최대 두 배가 돼요. */
    const val MAX_IMAGE_RAW = (MAX_IMAGE_BYTES + 2) / 3 * 4 * 2 + 1_000
    private val idRe = Regex("^[A-Za-z0-9_-]{1,64}$")
    private val colorRe = Regex("^#[0-9a-fA-F]{6}$")
    private val clientIdRe = Regex("^[A-Za-z0-9._-]{1,200}$")
    private val accountRe = Regex("^[0-9a-f]{64}$")

    fun parse(raw: String?): ParseResult {
        if (raw == null || raw.length > MAX_IMAGE_RAW) return ParseResult.Invalid(null)
        val o = try {
            JSONObject(raw)
        } catch (e: Exception) {
            return ParseResult.Invalid(null)
        }
        val id = o.opt("id") as? String
        if (id == null || !idRe.matches(id)) return ParseResult.Invalid(null)
        val op = o.opt("op") as? String
        if (raw.length > MAX_RAW && op != "shareImage") return ParseResult.Invalid(null)
        if (op == null) return ParseResult.Invalid(id)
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
            "shareImage" -> {
                val n = o.opt("name") as? String
                val d = o.opt("data") as? String
                if (n == null || n.isBlank() || n.length > MAX_FILE_NAME || d == null || !isImageData(d)) ParseResult.Invalid(id)
                else ParseResult.Ok(BridgeRequest.ShareImage(id, n, d))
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
                if (m == "system" || m == "light" || m == "dark") {
                    val bg = (o.opt("bg") as? String)?.takeIf { colorRe.matches(it) }
                    ParseResult.Ok(BridgeRequest.Theme(id, m, bg))
                } else ParseResult.Invalid(id)
            }
            "pushToken" -> ParseResult.Ok(BridgeRequest.PushToken(id))
            "pushPermission" -> ParseResult.Ok(BridgeRequest.PushPermission(id))
            "notifySettings" -> ParseResult.Ok(BridgeRequest.NotifySettings(id))
            "billingInfo" -> ParseResult.Ok(BridgeRequest.BillingInfo(id))
            "buy" -> {
                val p = o.opt("plan") as? String
                val a = o.opt("account") as? String
                if ((p == "monthly" || p == "yearly") && a != null && accountRe.matches(a)) {
                    ParseResult.Ok(BridgeRequest.Buy(id, p, a))
                } else ParseResult.Invalid(id)
            }
            "purchases" -> ParseResult.Ok(BridgeRequest.Purchases(id))
            else -> ParseResult.Invalid(id)
        }
    }

    /** 비어 있지 않은 base64 이고, 풀었을 때 [MAX_IMAGE_BYTES] 이하인지 봐요. */
    private fun isImageData(data: String): Boolean {
        val n = data.length
        if (n == 0 || n % 4 != 0) return false
        val pad = if (data.endsWith("==")) 2 else if (data.endsWith("=")) 1 else 0
        if (n / 4 * 3 - pad > MAX_IMAGE_BYTES) return false
        for (i in 0 until n - pad) {
            val c = data[i]
            if (!(c in 'A'..'Z' || c in 'a'..'z' || c in '0'..'9' || c == '+' || c == '/')) return false
        }
        return true
    }

    /** 공유할 파일 이름에 쓸 수 없는 글자를 바꿔요. 한글은 그대로 둬요. */
    fun safeFileName(name: String): String {
        val cleaned = name.replace(Regex("[\\\\/:*?\"<>|\\p{Cntrl}]"), "_").trimStart('.', ' ').trim()
        val base = cleaned.removeSuffix(".png")
        // 파일 이름은 255바이트까지라 한글 기준으로 80자에서 잘라요
        return (base.take(80).ifEmpty { "image" }) + ".png"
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

    fun billingInfoReply(id: String, plans: List<BillingPlan>): String {
        val a = JSONArray()
        for (p in plans) {
            a.put(
                JSONObject().put("plan", p.plan).put("price", p.price).put("micros", p.micros)
                    .put("currency", p.currency).put("trial", p.trial ?: JSONObject.NULL)
            )
        }
        return JSONObject().put("id", id).put("ok", true).put("plans", a).toString()
    }

    fun buyReply(id: String, token: String, state: String): String =
        JSONObject().put("id", id).put("ok", true).put("token", token).put("state", state).toString()

    fun purchasesReply(id: String, purchases: List<BillingPurchase>): String {
        val a = JSONArray()
        for (p in purchases) a.put(JSONObject().put("token", p.token).put("state", p.state).put("renews", p.renews))
        return JSONObject().put("id", id).put("ok", true).put("purchases", a).toString()
    }

    fun failReply(id: String, code: String): String =
        JSONObject().put("id", id).put("ok", false).put("code", code).toString()
}
