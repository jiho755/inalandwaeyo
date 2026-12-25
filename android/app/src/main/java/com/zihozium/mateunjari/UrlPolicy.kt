package com.zihozium.mateunjari

import java.net.URI

/** 앱 안에서 열 주소인지, 밖(브라우저 등)으로 보낼지, 무시할지 정해요. 안드로이드 클래스 없이 돌아가요. */
object UrlPolicy {
    // 앱 전용 주소(하위 도메인 전체가 이 앱이에요). 예전 주소 jiho755.github.io/mateunjari/ 는 여기로 넘어와요.
    const val ORIGIN = "https://inalandwaeyo.zihozium.com"
    const val HOST = "inalandwaeyo.zihozium.com"
    const val START_URL = "$ORIGIN/"
    private const val APP_PREFIX = "/"
    private const val MEMBER_PREFIX = "/r/"

    enum class Decision { STAY, EXTERNAL, IGNORE }

    /** 알림이 열어 달라고 할 수 있는 탭. 그 밖의 값은 무시해요. */
    fun noticeTab(tab: String?): String? = if (tab == "off" || tab == "plan") tab else null

    /** 알림이 가리키는 링크 번호. 영문·숫자 20~40자가 아니면 무시해요. */
    fun noticePoll(pollId: String?): String? = pollId?.takeIf { it.matches(Regex("[A-Za-z0-9]{20,40}")) }

    /** 알림이 가리키는 팀. 영문·숫자·_- 40자까지가 아니면 무시해요. */
    fun noticeTeam(team: String?): String? = team?.takeIf { it.matches(Regex("[A-Za-z0-9_-]{1,40}")) }

    /** 알림을 눌렀을 때 할 일: 재촉 문구 열기(nudge) 또는 그 날짜 열기(day-2026-12-27). 그 밖의 값은 무시해요. */
    fun noticeAct(act: String?): String? =
        act?.takeIf { it == "nudge" || it.matches(Regex("day-[0-9]{4}-[0-9]{2}-[0-9]{2}")) }

    /** 처음 열 주소. 알림으로 열었으면 웹이 그 탭을 열도록 알려 줘요. 순서는 웹의 NOTICE_RE 와 같아요. */
    fun startUrl(tab: String?, pollId: String? = null, team: String? = null, act: String? = null): String {
        val t = noticeTab(tab) ?: return START_URL
        val a = noticeAct(act)
        val poll = if (t == "plan" || a != null) noticePoll(pollId) else null
        return "$START_URL#tab=$t" + (poll?.let { "&poll=$it" } ?: "") +
            (a?.let { (noticeTeam(team)?.let { x -> "&team=$x" } ?: "") + "&act=$it" } ?: "")
    }

    private val externalSchemes = setOf("http", "https", "mailto", "tel")

    fun decide(url: String?): Decision {
        if (url.isNullOrBlank() || url.length > 4096) return Decision.IGNORE
        val uri = try {
            URI(url.trim())
        } catch (e: Exception) {
            return Decision.IGNORE
        }
        val scheme = uri.scheme?.lowercase() ?: return Decision.IGNORE
        if (scheme !in externalSchemes) return Decision.IGNORE
        if (scheme != "https") return Decision.EXTERNAL
        val host = uri.host?.lowercase()
        val port = uri.port
        if (host != HOST || (port != -1 && port != 443) || uri.rawUserInfo != null) return Decision.EXTERNAL
        val path = resolvePath(if (uri.path.isNullOrEmpty()) "/" else uri.path) ?: return Decision.EXTERNAL
        if (path == "/r" || path.startsWith(MEMBER_PREFIX)) return Decision.EXTERNAL
        return if (path.startsWith(APP_PREFIX)) Decision.STAY else Decision.EXTERNAL
    }

    /** 브리지 요청을 받아도 되는 주소인지 (앱 안에 머무는 주소일 때만). */
    fun isAppPage(url: String?): Boolean = decide(url) == Decision.STAY

    fun isAppOrigin(origin: String?): Boolean = origin == ORIGIN

    /** "." 과 ".." 를 풀어서 팀원 페이지(/r/)로 빠져나가는 주소도 제대로 알아봐요. */
    internal fun resolvePath(path: String?): String? {
        if (path.isNullOrEmpty() || !path.startsWith("/") || path.contains('\\')) return null
        val out = ArrayList<String>()
        val parts = path.split('/')
        for ((i, seg) in parts.withIndex()) {
            if (i == 0) continue
            when (seg) {
                "." -> {}
                ".." -> if (out.isNotEmpty()) out.removeAt(out.size - 1)
                else -> out.add(seg)
            }
        }
        val last = parts.last()
        val trailing = last.isEmpty() || last == "." || last == ".."
        var joined = "/" + out.filter { it.isNotEmpty() }.joinToString("/")
        if (trailing && !joined.endsWith("/")) joined += "/"
        return joined
    }
}
